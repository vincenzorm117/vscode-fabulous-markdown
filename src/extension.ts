import * as vscode from 'vscode';
import { PreviewPanel, VIEW_TYPE, effectiveTheme } from './previewPanel';
import { addFileToChat, chatAvailable } from './chat';

function isMarkdown(document: vscode.TextDocument): boolean {
  return document.languageId === 'markdown';
}

async function resolveDocument(uri?: vscode.Uri): Promise<vscode.TextDocument | undefined> {
  if (uri instanceof vscode.Uri) {
    return vscode.workspace.openTextDocument(uri);
  }
  const editor = vscode.window.activeTextEditor;
  if (editor && isMarkdown(editor.document)) {
    return editor.document;
  }
  void vscode.window.showInformationMessage('Fabulous Markdown: open a Markdown file to preview it.');
  return undefined;
}

export function activate(context: vscode.ExtensionContext): void {
  const { extensionUri } = context;
  void chatAvailable(); // sets the fabulousMarkdown.chatAvailable context key

  const activePreview = () => PreviewPanel.all().find((p) => p.active);

  const open = (column: vscode.ViewColumn) => async (uri?: vscode.Uri) => {
    const document = await resolveDocument(uri);
    if (document) {
      PreviewPanel.show(extensionUri, document, column);
    }
  };

  context.subscriptions.push(
    vscode.commands.registerCommand('fabulousMarkdown.openPreview', open(vscode.ViewColumn.Active)),
    vscode.commands.registerCommand('fabulousMarkdown.openPreviewToSide', open(vscode.ViewColumn.Beside)),

    vscode.commands.registerCommand('fabulousMarkdown.toggleDarkMode', async () => {
      const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
      await vscode.workspace
        .getConfiguration('fabulousMarkdown')
        .update('theme', next, vscode.ConfigurationTarget.Global);
    }),

    vscode.commands.registerCommand('fabulousMarkdown.addSelectionToChat', () => {
      activePreview()?.requestAddSelectionToChat();
    }),

    vscode.commands.registerCommand('fabulousMarkdown.addFileToChat', async (uri?: vscode.Uri) => {
      const target =
        uri instanceof vscode.Uri
          ? uri
          : activePreview()?.uri ?? vscode.window.activeTextEditor?.document.uri;
      if (target) {
        await addFileToChat(target);
      }
    }),

    vscode.workspace.onDidChangeTextDocument((event) => {
      PreviewPanel.forDocument(event.document.uri)?.scheduleUpdate();
    }),

    vscode.window.onDidChangeTextEditorVisibleRanges((event) => {
      const preview = PreviewPanel.forDocument(event.textEditor.document.uri);
      const first = event.visibleRanges[0];
      if (preview && first) {
        preview.scrollToLine(first.start.line);
      }
    }),

    vscode.window.onDidChangeActiveColorTheme(() => {
      PreviewPanel.all().forEach((p) => p.postTheme());
    }),

    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('fabulousMarkdown.inPageSearch')) {
        // The find widget is a panel option, so the webview has to be recreated.
        PreviewPanel.all().forEach((p) => p.recreate());
      } else if (event.affectsConfiguration('fabulousMarkdown.theme')) {
        PreviewPanel.all().forEach((p) => p.postTheme());
      }
    }),

    vscode.window.registerWebviewPanelSerializer(VIEW_TYPE, {
      async deserializeWebviewPanel(panel: vscode.WebviewPanel, state: { uri?: string } | undefined) {
        if (!state?.uri) {
          panel.dispose();
          return;
        }
        PreviewPanel.revive(panel, extensionUri, vscode.Uri.parse(state.uri));
      },
    }),
  );
}

export function deactivate(): void {
  PreviewPanel.all().forEach((p) => p.dispose());
}
