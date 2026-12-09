import { randomBytes } from 'node:crypto'
import * as vscode from 'vscode'

/** The folder of the bundles of the pages, which is all that a page can load */
export function webviewRoot(extensionUri: vscode.Uri): vscode.Uri {
  return vscode.Uri.joinPath(extensionUri, 'dist', 'webview')
}

/**
 * The document of a page of the extension: its styles and its script, which
 * is the only script that the page is allowed to run.
 */
export function webviewHtml(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  page: { script: string; css: string },
): string {
  const nonce = randomBytes(16).toString('base64')
  const script = webview.asWebviewUri(vscode.Uri.joinPath(webviewRoot(extensionUri), page.script))
  const csp = [
    "default-src 'none'",
    'img-src https: data:',
    'media-src https:',
    "style-src 'unsafe-inline'",
    `script-src 'nonce-${nonce}'`,
  ].join('; ')

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>${page.css}</style>
</head>
<body>
<script nonce="${nonce}" src="${script.toString()}"></script>
</body>
</html>`
}
