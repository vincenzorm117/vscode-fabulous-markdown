import * as vscode from 'vscode';
import * as path from 'path';
import { createRenderer } from './render';
import { addFileToChat, addLinesToChat, chatAvailable } from './chat';

export const VIEW_TYPE = 'fabulousMarkdown.preview';

type Theme = 'light' | 'dark';

function getNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let nonce = '';
  for (let i = 0; i < 32; i++) {
    nonce += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return nonce;
}

function config() {
  return vscode.workspace.getConfiguration('fabulousMarkdown');
}

export function effectiveTheme(): Theme {
  const setting = config().get<string>('theme', 'auto');
  if (setting === 'light' || setting === 'dark') {
    return setting;
  }
  const kind = vscode.window.activeColorTheme.kind;
  // Dark = 2, HighContrast = 3 (dark). Light = 1, HighContrastLight = 4.
  return kind === vscode.ColorThemeKind.Dark || kind === vscode.ColorThemeKind.HighContrast
    ? 'dark'
    : 'light';
}

export class PreviewPanel {
  private static readonly panels = new Map<string, PreviewPanel>();

  private readonly disposables: vscode.Disposable[] = [];
  private updateTimer: NodeJS.Timeout | undefined;

  static show(
    extensionUri: vscode.Uri,
    document: vscode.TextDocument,
    column: vscode.ViewColumn,
  ): PreviewPanel {
    const key = document.uri.toString();
    const existing = PreviewPanel.panels.get(key);
    if (existing) {
      existing.panel.reveal(column, true);
      return existing;
    }
    const panel = vscode.window.createWebviewPanel(
      VIEW_TYPE,
      PreviewPanel.titleFor(document.uri),
      { viewColumn: column, preserveFocus: true },
      PreviewPanel.panelOptions(extensionUri, document.uri),
    );
    return new PreviewPanel(panel, extensionUri, document.uri);
  }

  static revive(panel: vscode.WebviewPanel, extensionUri: vscode.Uri, uri: vscode.Uri): PreviewPanel {
    panel.webview.options = PreviewPanel.panelOptions(extensionUri, uri);
    return new PreviewPanel(panel, extensionUri, uri);
  }

  static all(): PreviewPanel[] {
    return [...PreviewPanel.panels.values()];
  }

  static forDocument(uri: vscode.Uri): PreviewPanel | undefined {
    return PreviewPanel.panels.get(uri.toString());
  }

  private static titleFor(uri: vscode.Uri): string {
    return `Preview ${path.basename(uri.fsPath)}`;
  }

  private static panelOptions(
    extensionUri: vscode.Uri,
    documentUri: vscode.Uri,
  ): vscode.WebviewPanelOptions & vscode.WebviewOptions {
    const roots = [
      vscode.Uri.joinPath(extensionUri, 'dist'),
      vscode.Uri.joinPath(extensionUri, 'media'),
      ...(vscode.workspace.workspaceFolders ?? []).map((f) => f.uri),
    ];
    if (documentUri.scheme === 'file') {
      roots.push(vscode.Uri.file(path.dirname(documentUri.fsPath)));
    }
    return {
      enableScripts: true,
      enableFindWidget: !config().get<boolean>('inPageSearch', false),
      retainContextWhenHidden: true,
      localResourceRoots: roots,
    };
  }

  private constructor(
    private panel: vscode.WebviewPanel,
    private readonly extensionUri: vscode.Uri,
    private readonly documentUri: vscode.Uri,
  ) {
    PreviewPanel.panels.set(documentUri.toString(), this);
    this.attach();
  }

  private attach(): void {
    this.panel.iconPath = vscode.Uri.joinPath(this.extensionUri, 'media', 'icon.svg');
    this.panel.webview.html = this.shellHtml();
    this.disposables.push(
      this.panel.onDidDispose(() => this.dispose()),
      this.panel.webview.onDidReceiveMessage((msg) => this.onMessage(msg)),
    );
  }

  /** Recreate the webview, e.g. when panel options such as the find widget change. */
  recreate(): void {
    const column = this.panel.viewColumn ?? vscode.ViewColumn.Beside;
    const old = this.panel;
    this.disposables.forEach((d) => d.dispose());
    this.disposables.length = 0;
    this.panel = vscode.window.createWebviewPanel(
      VIEW_TYPE,
      PreviewPanel.titleFor(this.documentUri),
      { viewColumn: column, preserveFocus: true },
      PreviewPanel.panelOptions(this.extensionUri, this.documentUri),
    );
    this.attach();
    old.dispose();
  }

  get uri(): vscode.Uri {
    return this.documentUri;
  }

  private async document(): Promise<vscode.TextDocument> {
    return vscode.workspace.openTextDocument(this.documentUri);
  }

  scheduleUpdate(delay = 200): void {
    if (this.updateTimer) {
      clearTimeout(this.updateTimer);
    }
    this.updateTimer = setTimeout(() => void this.update(), delay);
  }

  async update(): Promise<void> {
    const document = await this.document();
    const webview = this.panel.webview;
    const docDir = path.dirname(this.documentUri.fsPath);
    const md = createRenderer({
      resolveImage: (src) => {
        if (/^(https?:|data:|vscode-resource:|vscode-webview)/i.test(src) || this.documentUri.scheme !== 'file') {
          return src;
        }
        const filePath = path.isAbsolute(src) ? src : path.join(docDir, decodeURI(src));
        return webview.asWebviewUri(vscode.Uri.file(filePath)).toString();
      },
    });
    const html = md.render(document.getText());
    void webview.postMessage({
      type: 'update',
      html,
      theme: effectiveTheme(),
      inPageSearch: config().get<boolean>('inPageSearch', false),
      chatAvailable: await chatAvailable(),
    });
  }

  /** Asks the webview for its current selection; it answers with an addToChat message. */
  requestAddSelectionToChat(): void {
    void this.panel.webview.postMessage({ type: 'requestSelection' });
  }

  get active(): boolean {
    return this.panel.active;
  }

  postTheme(): void {
    void this.panel.webview.postMessage({ type: 'theme', theme: effectiveTheme() });
  }

  scrollToLine(line: number): void {
    if (!config().get<boolean>('scrollSync', true)) {
      return;
    }
    void this.panel.webview.postMessage({ type: 'scrollToLine', line });
  }

  private async onMessage(msg: {
    type: string;
    href?: string;
    startLine?: number;
    endLine?: number;
  }): Promise<void> {
    switch (msg.type) {
      case 'addToChat':
        if (typeof msg.startLine === 'number' && typeof msg.endLine === 'number') {
          await addLinesToChat(this.documentUri, msg.startLine, msg.endLine);
        }
        break;
      case 'addFileToChat':
        await addFileToChat(this.documentUri);
        break;
      case 'ready':
        await this.update();
        break;
      case 'toggleTheme':
        await vscode.commands.executeCommand('fabulousMarkdown.toggleDarkMode');
        break;
      case 'openLink':
        if (msg.href) {
          await this.openLink(msg.href);
        }
        break;
    }
  }

  private async openLink(href: string): Promise<void> {
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) && !href.startsWith('file:')) {
      await vscode.env.openExternal(vscode.Uri.parse(href));
      return;
    }
    const [target, fragment] = href.split('#');
    const base = path.dirname(this.documentUri.fsPath);
    const uri = href.startsWith('file:')
      ? vscode.Uri.parse(target)
      : vscode.Uri.file(path.resolve(base, decodeURI(target)));
    if (/\.(md|markdown|mdx)$/i.test(uri.fsPath)) {
      const doc = await vscode.workspace.openTextDocument(uri);
      const preview = PreviewPanel.show(this.extensionUri, doc, this.panel.viewColumn ?? vscode.ViewColumn.Active);
      if (fragment) {
        setTimeout(() => void preview.panel.webview.postMessage({ type: 'scrollToAnchor', id: fragment }), 300);
      }
      return;
    }
    await vscode.commands.executeCommand('vscode.open', uri);
  }

  private shellHtml(): string {
    const webview = this.panel.webview;
    const nonce = getNonce();
    const asset = (...p: string[]) => webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, ...p));
    const theme = effectiveTheme();
    const csp = [
      `default-src 'none'`,
      `img-src ${webview.cspSource} https: http: data:`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `font-src ${webview.cspSource} data:`,
      `script-src 'nonce-${nonce}'`,
    ].join('; ');

    return `<!DOCTYPE html>
<html lang="en" class="theme-${theme}">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${asset('dist', 'hljs-themes.css')}">
  <link rel="stylesheet" href="${asset('media', 'preview.css')}">
  <title>${PreviewPanel.titleFor(this.documentUri)}</title>
</head>
<body data-uri="${encodeURIComponent(this.documentUri.toString())}">
  <button id="fm-theme-toggle" class="fm-theme-toggle" title="Toggle dark mode" aria-label="Toggle dark mode"></button>
  <div id="fm-search" class="fm-search" hidden>
    <input id="fm-search-input" type="text" placeholder="Find" aria-label="Find in preview">
    <span id="fm-search-count" class="fm-search-count"></span>
    <button id="fm-search-prev" title="Previous match (Shift+Enter)" aria-label="Previous match">&#8593;</button>
    <button id="fm-search-next" title="Next match (Enter)" aria-label="Next match">&#8595;</button>
    <button id="fm-search-close" title="Close (Escape)" aria-label="Close search">&#10005;</button>
  </div>
  <button id="fm-chat-button" class="fm-chat-button" hidden title="Add the Markdown source of the selection to chat">Add to Chat</button>
  <main id="fm-content" class="markdown-body" data-vscode-context='{"preventDefaultContextMenuItems": false}'></main>
  <script nonce="${nonce}" src="${asset('dist', 'mermaid.min.js')}"></script>
  <script nonce="${nonce}" src="${asset('media', 'preview.js')}"></script>
</body>
</html>`;
  }

  private disposed = false;

  dispose(): void {
    if (this.disposed) {
      return;
    }
    this.disposed = true;
    PreviewPanel.panels.delete(this.documentUri.toString());
    if (this.updateTimer) {
      clearTimeout(this.updateTimer);
    }
    this.disposables.forEach((d) => d.dispose());
    this.disposables.length = 0;
    this.panel.dispose();
  }
}
