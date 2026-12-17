// Keyboard shortcut: copy current page as Markdown
chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'copy-markdown') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id == null) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'COPY_NOW' });
  } catch (e) {
    // Content script not injected yet — inject and retry once.
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['vendor/jszip.min.js', 'converter.js', 'ui.js', 'content.js']
      });
      await chrome.tabs.sendMessage(tab.id, { type: 'COPY_NOW' });
    } catch (e2) { /* page not scriptable (chrome:// etc.) */ }
  }
});

// Image fetch proxy for content scripts (bypasses CORS)
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'FETCH_IMAGE') {
    (async () => {
      try {
        const resp = await fetch(message.url);
        if (!resp.ok) { sendResponse(null); return; }
        const contentType = resp.headers.get('content-type') || 'image/png';
        const buf = await resp.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
        sendResponse({ data: btoa(binary), contentType });
      } catch (e) {
        sendResponse(null);
      }
    })();
    return true;
  }
});
