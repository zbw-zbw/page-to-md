const toggleAutoShow = document.getElementById('toggleAutoShow');
const toggleImages = document.getElementById('toggleImages');
const btnExportNow = document.getElementById('btnExportNow');
const btnResetPos = document.getElementById('btnResetPos');

function setToggle(el, on) {
  el.classList.toggle('on', on);
  el.setAttribute('aria-checked', on ? 'true' : 'false');
}

chrome.storage.local.get({ autoShow: true, downloadImages: true }, (data) => {
  setToggle(toggleAutoShow, data.autoShow);
  setToggle(toggleImages, data.downloadImages);
});

function bindToggle(el, apply) {
  const fire = () => apply(!el.classList.contains('on'));
  el.addEventListener('click', fire);
  el.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); fire(); }
  });
}

bindToggle(toggleAutoShow, (on) => {
  setToggle(toggleAutoShow, on);
  chrome.storage.local.set({ autoShow: on });
  chrome.tabs.query({}, tabs => {
    tabs.forEach(tab => {
      chrome.tabs.sendMessage(tab.id, { type: 'SETTING_CHANGED', autoShow: on }).catch(() => {});
    });
  });
});

bindToggle(toggleImages, (on) => {
  setToggle(toggleImages, on);
  chrome.storage.local.set({ downloadImages: on });
});

btnExportNow.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return window.close();
  // Try message first (scripts already loaded), then inject as fallback
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'SHOW_FAB' });
  } catch (e) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['vendor/jszip.min.js', 'converter.js', 'ui.js', 'content.js']
      });
      // first SHOW_FAB was lost (no listener yet) — resend after injection
      await chrome.tabs.sendMessage(tab.id, { type: 'SHOW_FAB' });
    } catch (e2) {}
  }
  window.close();
});

btnResetPos.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) {
    chrome.tabs.sendMessage(tab.id, { type: 'RESET_POSITION' }).catch(() => {});
  }
  window.close();
});
