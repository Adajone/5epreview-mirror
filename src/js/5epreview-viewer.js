// 5ePreview statblock viewer integration (renderdemo.js logic, no input UI)
// Use 'self' for global scope (works in browser and webview)
self.addEventListener('DOMContentLoaded', function() {
  console.log('[5ePreview] 5epreview-viewer.js loaded, self is:', self);
  // Signal to the extension that the webview is ready for updates
  if (window.parent && window.parent.postMessage) {
    window.parent.postMessage({ type: '5ePreviewReady' }, '*');
  }
  let injectedJson = null;
  const output = document.getElementById('statblock-output');
  const errorDiv = document.getElementById('error');
  let renderer = null;

  function renderStatblock(json) {
    try {
      errorDiv.textContent = '';
      output.innerHTML = '';
      if (!renderer) renderer = Renderer.get ? Renderer.get() : new Renderer();
      renderer.setFirstSection(true);
      renderer.resetHeaderIndex();
      const renderStack = [];
      renderer.recursiveRender(json, renderStack);
      output.innerHTML = `<table class='ve-w-100 ve-stats'>${renderStack.join('')}</table>`;
    } catch (e) {
      errorDiv.textContent = 'Error rendering statblock: ' + e;
    }
  }

  // Listen for .5e file injection (from the extension webview)
  function handle5ePreviewMessage(event) {
    if (!event.data || event.data.type !== '5ePreviewSetJson') return;
    try {
      injectedJson = JSON.parse(event.data.value);
      renderStatblock(injectedJson);
    } catch (e) {
      errorDiv.textContent = 'Invalid .5e file: ' + e;
    }
  }
  self.addEventListener('message', handle5ePreviewMessage);

  // Show a message if nothing is loaded
  output.innerHTML = '<div style="text-align:center;opacity:0.5;margin-top:4em;">No .5e file loaded.</div>';
})();
