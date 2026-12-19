import * as vscode from 'vscode';

/**
 * Bridges the preview to the AI chat of Cursor-based editors (Cursor, Grok Build, …).
 *
 * These editors expose internal commands that the built-in Cmd+L flow uses:
 *  - composer.addsymbolstocomposer: adds explicit code selections to the chat
 *  - composer.addfilestocomposer: adds whole files to the chat
 * Plain VS Code doesn't have them; there we fall back to selecting the lines in the editor.
 */
const ADD_SELECTIONS = 'composer.addsymbolstocomposer';
const ADD_FILES = 'composer.addfilestocomposer';

let available: boolean | undefined;

export async function chatAvailable(): Promise<boolean> {
  if (available === undefined) {
    const commands = await vscode.commands.getCommands(true);
    available = commands.includes(ADD_SELECTIONS);
    void vscode.commands.executeCommand('setContext', 'fabulousMarkdown.chatAvailable', available);
  }
  return available;
}

/** Adds source lines [startLine, endLine) (0-based, end exclusive) of a document to the chat. */
export async function addLinesToChat(uri: vscode.Uri, startLine: number, endLine: number): Promise<void> {
  const document = await vscode.workspace.openTextDocument(uri);
  let first = Math.max(0, Math.min(startLine, document.lineCount - 1));
  let last = Math.max(first, Math.min(endLine, document.lineCount) - 1);
  // Trim blank lines at either end.
  while (first < last && document.lineAt(first).isEmptyOrWhitespace) first++;
  while (last > first && document.lineAt(last).isEmptyOrWhitespace) last--;

  const range = new vscode.Range(first, 0, last, document.lineAt(last).text.length);
  const rawText = document.getText(range);

  if (!(await chatAvailable())) {
    // Fallback: select the lines in the editor so the user can use the editor's own chat action.
    const editor = await vscode.window.showTextDocument(document, {
      viewColumn: vscode.ViewColumn.One,
      selection: range,
    });
    editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    void vscode.window.showInformationMessage(
      'Fabulous Markdown: selected the matching Markdown in the editor. Use your chat\'s "add selection" action to send it.',
    );
    return;
  }

  await vscode.commands.executeCommand(ADD_SELECTIONS, {
    codeSelections: [
      {
        uri,
        // 1-based, in the editor's selection format.
        range: {
          selectionStartLineNumber: first + 1,
          selectionStartColumn: 1,
          positionLineNumber: last + 1,
          positionColumn: document.lineAt(last).text.length + 1,
        },
        text: '```markdown\n' + rawText + '\n```',
        rawText,
      },
    ],
  });
}

export async function addFileToChat(uri: vscode.Uri): Promise<void> {
  if (!(await chatAvailable())) {
    void vscode.window.showInformationMessage('Fabulous Markdown: this editor has no AI chat to add the file to.');
    return;
  }
  await vscode.commands.executeCommand(ADD_FILES, uri, { useExactResource: true });
}
