const vscode = require('vscode');
const path = require('path');
const fs = require('fs');
const child_process = require('child_process');

/**
 * @param {vscode.ExtensionContext} context
 */

let staticServerProcess = null;
let STATIC_PORT = 55326; // default port, will be overridden by random high port in activate()

function getRandomHighPort() {
  // Use ports in the dynamic/private range (49152–65535)
  return Math.floor(Math.random() * (65535 - 49152 + 1)) + 49152;
}

function activate(context) {
  // Pick a random high port for this session
  STATIC_PORT = getRandomHighPort();
  // Start the static server as a child process
  const serverScript = path.join(context.extensionPath, 'serve-5etools.js');
  staticServerProcess = child_process.fork(serverScript, [], {
    env: { ...process.env, PORT: STATIC_PORT },
    stdio: 'ignore',
    detached: true,
  });
  context.subscriptions.push({
    dispose: () => {
      if (staticServerProcess) {
        try { process.kill(staticServerProcess.pid); } catch (e) {}
        staticServerProcess = null;
      }
    }
  });
  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(
      '5epreview.statblockPreview',
      new StatblockPreviewProvider(context),
      { webviewOptions: { retainContextWhenHidden: true } }
    )
  );
}

class StatblockPreviewProvider {
    // Recursively collect all JSON files under a directory
    _collectJsonFiles(dir) {
      const results = [];
      const list = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of list) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          results.push(...this._collectJsonFiles(fullPath));
        } else if (entry.isFile()) {
        // } else if (entry.isFile() && entry.name.endsWith('.json')) {
          results.push(fullPath);
        }
      }
      return results;
    }
  /**
   * @param {vscode.ExtensionContext} context
   */
  constructor(context) {
    this.context = context;
  }

  /**
   * Required by CustomEditorProvider API
   * @param {vscode.Uri} uri
   * @param {object} openContext
   * @param {vscode.CancellationToken} token
   * @returns {object}
   */
  openCustomDocument(uri, openContext, token) {
    return { uri, dispose: () => {} };
  }

  /**
   * @param {vscode.CustomDocument} document
   * @param {vscode.WebviewPanel} webviewPanel
   * @param {vscode.CancellationToken} token
   */
  async resolveCustomEditor(document, webviewPanel, token) {
    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.file(path.join(this.context.extensionPath, 'lib', '5etools'))
      ]
    };

    let fileContent = await fs.promises.readFile(document.uri.fsPath, 'utf8');

    webviewPanel.webview.html = this.getWebviewContent(webviewPanel.webview);
    // Send the initial .5e file content as soon as the webview is created
    setTimeout(() => {
      webviewPanel.webview.postMessage({ type: '5ePreviewSetJson', value: fileContent });
    }, 100);

    // Handshake: wait for webview to signal it's ready before sending updates
    let webviewReady = false;
    let latestContent = fileContent;
    // Always relay updates to the webview, regardless of handshake state
    const sendUpdate = (content) => {
      webviewPanel.webview.postMessage({ type: '5ePreviewSetJson', value: content });
    };
    // Listen for ready message from webview
    webviewPanel.webview.onDidReceiveMessage((msg) => {
      if (msg && msg.type === '5ePreviewReady') {
        webviewReady = true;
        sendUpdate(latestContent);
      }
    });
    // Send initial content if webview is already ready (shouldn't happen, but for safety)
    setTimeout(() => sendUpdate(latestContent), 1000);

    // Watch for file changes on disk (fallback)
    const watcher = fs.watch(document.uri.fsPath, async (eventType) => {
      if (eventType === 'change') {
        try {
          const newContent = await fs.promises.readFile(document.uri.fsPath, 'utf8');
          latestContent = newContent;
          sendUpdate(newContent);
        } catch (e) {
          // ignore
        }
      }
    });
    webviewPanel.onDidDispose(() => watcher.close());

    // Also listen for VS Code text document changes for live preview
    const textDocListener = vscode.workspace.onDidChangeTextDocument(async (event) => {
      if (event.document.uri.fsPath === document.uri.fsPath) {
        const newContent = event.document.getText();
        latestContent = newContent;
        sendUpdate(newContent);
      }
    });
    webviewPanel.onDidDispose(() => textDocListener.dispose());
  }

  getWebviewContent(webview) {
    const staticPort = STATIC_PORT;
    const staticBase = `http://localhost:${staticPort}`;
    return `<!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'self' http://localhost:${staticPort} http://127.0.0.1:${staticPort} data: blob:; style-src 'unsafe-inline' http://localhost:${staticPort} http://127.0.0.1:${staticPort}; script-src 'unsafe-inline' 'unsafe-eval' http://localhost:${staticPort} http://127.0.0.1:${staticPort};">
        <title>5ePreview</title>
      </head>
      <body style="margin:0;padding:0;overflow:hidden;">
        <iframe id="5etools-frame" src="${staticBase}/src/5epreview.html" style="width:100vw;height:100vh;border:none;"></iframe>
        <script>
          let latestContent = null;
          // Listen for handshake from the iframe
          window.addEventListener('message', function(event) {
            if (event.data && event.data.type === '5ePreviewReady') {
              if (latestContent != null) {
                const frame = document.getElementById('5etools-frame');
                frame.contentWindow.postMessage({ type: '5ePreviewSetJson', value: latestContent }, '*');
              }
            }
          });
          // Listen for VS Code extension to send .5e file content
          window.addEventListener('message', function(event) {
            if (event.data && event.data.type === '5ePreviewSetJson') {
              latestContent = event.data.value;
              const frame = document.getElementById('5etools-frame');
              frame.contentWindow.postMessage({ type: '5ePreviewSetJson', value: latestContent }, '*');
            }
          });
          // Also send latestContent to iframe as soon as it loads
          document.getElementById('5etools-frame').addEventListener('load', function() {
            if (latestContent != null) {
              this.contentWindow.postMessage({ type: '5ePreviewSetJson', value: latestContent }, '*');
            }
          });
        </script>
      </body>
      </html>`;
  }
}


function deactivate() {
  if (staticServerProcess) {
    try { process.kill(staticServerProcess.pid); } catch (e) {}
    staticServerProcess = null;
  }
}

module.exports = {
  activate,
  deactivate
};
