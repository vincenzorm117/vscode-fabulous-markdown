# Fabulous Markdown

A Markdown preview for VS Code, Cursor and other VS Code-based editors that renders:

- **Formatted Markdown**: GitHub-style headings, tables, task lists, blockquotes, images and links
- **Mermaid diagrams**: flowcharts, sequence diagrams, pie charts, and the other Mermaid diagram types, drawn from ` ```mermaid ` fences
- **Syntax-highlighted code**: colored code blocks for about 190 languages (highlight.js)
- **Dark mode**: follows your editor theme, or force it with the ☀/☾ button or a setting
- **Search**: press Cmd/Ctrl+F in the preview to find text, including text in code and diagrams

## Usage

Open a `.md` file, then do one of these:

- Click the preview icon in the editor title bar
- Press `Cmd+Shift+Alt+V` (macOS) or `Ctrl+Shift+Alt+V` (Windows/Linux)
- Run **Fabulous Markdown: Open Preview** or **Open Preview to the Side** from the Command Palette
- Right-click a Markdown file in the Explorer and choose **Open Preview**

The preview updates as you type and scrolls with the editor. Links to other Markdown files open in the preview; web links open in your browser.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `fabulousMarkdown.theme` | `auto` | `auto` follows the editor theme; `light` or `dark` forces one |
| `fabulousMarkdown.inPageSearch` | `false` | Use the preview's own search bar instead of the editor's find widget (for editors where the built-in widget doesn't appear) |
| `fabulousMarkdown.scrollSync` | `true` | Scroll the preview along with the editor |

**Fabulous Markdown: Toggle Dark Mode** switches between the light and dark themes.

## Install from source

Requires Node 26 (see `.nvmrc`).

```bash
nvm use
npm install
npm run package                      # produces vscode-fabulous-markdown-<version>.vsix
code --install-extension vscode-fabulous-markdown-*.vsix
cursor --install-extension vscode-fabulous-markdown-*.vsix
```

Any VS Code-compatible editor can install the `.vsix` file (in VS Code: **Extensions: Install from VSIX…**).

## Development

```bash
npm run watch      # rebuild on change
npm test           # renderer tests
npm run typecheck
```

Press **F5** in VS Code to launch an Extension Development Host with `examples/demo.md` open.
