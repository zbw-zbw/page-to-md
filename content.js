(function () {
  'use strict';
  if (window.__pageExportContentLoaded) return;
  window.__pageExportContentLoaded = true;

  const { Converter, findContent, getTitle, hasExportableContent } = window.PageExport;
  const { init: initUI, destroy: destroyUI, showToast, hideToast, showPreview } = window.PageExportUI;
  const POS_KEY = '__page_export_fab_pos';

  function chromeGet(defaults) {
    return new Promise(r => {
      try { chrome.storage.local.get(defaults, r); }
      catch (e) { r(defaults); }
    });
  }
  function chromeSend(msg) {
    return new Promise(r => {
      try {
        chrome.runtime.sendMessage(msg, resp => {
          if (chrome.runtime.lastError) r(null);
          else r(resp);
        });
      } catch (e) { r(null); }
    });
  }

  function tryInit() {
    if (window !== window.top) return;
    if (!hasExportableContent()) return;
    chromeGet({ autoShow: true }).then(data => {
      if (data.autoShow) initUI({ onCopy: handleCopy, onExport: handleExport, onDownload: handleDownload, onPreview: handlePreview });
    });
  }

  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (window !== window.top) return;
      if (msg.type === 'SETTING_CHANGED') {
        if (msg.autoShow && hasExportableContent()) initUI({ onCopy: handleCopy, onExport: handleExport, onDownload: handleDownload, onPreview: handlePreview });
        else destroyUI();
      }
      if (msg.type === 'RESET_POSITION') {
        localStorage.removeItem(POS_KEY);
        destroyUI();
        if (hasExportableContent()) initUI({ onCopy: handleCopy, onExport: handleExport, onDownload: handleDownload, onPreview: handlePreview });
      }
      if (msg.type === 'SHOW_FAB') {
        initUI({ onCopy: handleCopy, onExport: handleExport, onDownload: handleDownload, onPreview: handlePreview });
      }
      if (msg.type === 'COPY_NOW') {
        handleCopy();
      }
    });
  } catch (e) {}

  let lastUrl = location.href;
  new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      destroyUI();
      clearTimeout(window.__pageExportTimer);
      window.__pageExportTimer = setTimeout(tryInit, 1500);
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

  setTimeout(tryInit, 800);

  function findContentDeep() {
    let root = findContent();
    if (root) return root;
    const sels = [
      '.ne-viewer-body','.lake-engine-view','.lake-content-editor-core',
      '.yuque-doc-content','.typo','.doc-reader-content','.article-content',
      '[data-testid="doc-content"]','.lark-doc-body','.doc-content',
      '.dk-content','.editor-content','[class*="doc-reader"]',
      '[class*="doc-content"]','[class*="article-content"]',
      '.post-content','.entry-content','.markdown-body','.prose',
      '[itemprop="articleBody"]','.story-body','.content-body',
      'article','main'
    ];
    try {
      for (const iframe of document.querySelectorAll('iframe')) {
        try {
          const doc = iframe.contentDocument;
          if (!doc) continue;
          for (const s of sels) {
            const el = doc.querySelector(s);
            if (el && el.textContent.trim().length > 30) return el;
          }
          let best = null, bestLen = 0;
          doc.querySelectorAll('div,article,section,main').forEach(c => {
            if ((c.className||'').toString().match(/\b(header|footer|nav|sidebar|menu|toolbar)\b/i)) return;
            const len = c.textContent.trim().length;
            if (len > bestLen && c.querySelectorAll('p,h1,h2,h3,h4,table,img,pre').length >= 2) { bestLen = len; best = c; }
          });
          if (best) return best;
          if (doc.body && doc.body.textContent.trim().length > 100) return doc.body;
        } catch (e) {}
      }
    } catch (e) {}
    return null;
  }

  const delay = ms => new Promise(r => setTimeout(r, ms));

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.cssText = 'position:fixed;opacity:0';
      document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); ta.remove();
    }
  }

  function downloadBlob(filename, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function buildMd(title, markdown) {
    const firstLine = markdown.trim().split('\n')[0] || '';
    if (firstLine.match(/^#{1,2}\s/) && firstLine.replace(/^#+\s*/, '').trim() === title) {
      return markdown.trim();
    }
    return `# ${title}\n\n${markdown}`;
  }

  async function handleCopy() {
    try {
      showToast('正在解析页面内容...', 'info');
      let root = findContentDeep();
      if (!root) { await delay(1500); root = findContentDeep(); }
      if (!root) { showToast('未找到可导出的内容', 'error'); hideToast(3000); return; }

      const title = getTitle();
      const converter = new Converter();
      const { markdown } = converter.convert(root, { collectImages: false });
      const md = buildMd(title, markdown);

      await copyText(md);

      const size = (new Blob([md]).size / 1024).toFixed(0);
      showToast(`已复制! ${size}KB`, 'success');
      hideToast(3000);
    } catch (err) {
      console.error('[PageExport]', err);
      showToast('复制失败: ' + err.message, 'error');
      hideToast(5000);
    }
  }

  async function handleDownload() {
    try {
      showToast('正在解析页面内容...', 'info');
      let root = findContentDeep();
      if (!root) { await delay(1500); root = findContentDeep(); }
      if (!root) { showToast('未找到可导出的内容', 'error'); hideToast(3000); return; }

      const title = getTitle();
      const safeTitle = title.replace(/[\\/:*?"<>|]/g, '_').substring(0, 100);
      const converter = new Converter();
      const { markdown } = converter.convert(root, { collectImages: false });
      const md = buildMd(title, markdown);

      downloadBlob(`${safeTitle}.md`, new Blob([md], { type: 'text/markdown' }));
      showToast(`已下载 ${safeTitle}.md`, 'success');
      hideToast(3000);
    } catch (err) {
      console.error('[PageExport]', err);
      showToast('下载失败: ' + err.message, 'error');
      hideToast(5000);
    }
  }

  async function handlePreview() {
    try {
      showToast('正在生成预览...', 'info');
      let root = findContentDeep();
      if (!root) { await delay(1500); root = findContentDeep(); }
      if (!root) { showToast('未找到可导出的内容', 'error'); hideToast(3000); return; }

      const title = getTitle();
      const safeTitle = title.replace(/[\\/:*?"<>|]/g, '_').substring(0, 100);
      const converter = new Converter();
      const { markdown } = converter.convert(root, { collectImages: false });
      const md = buildMd(title, markdown);

      hideToast(0);
      showPreview({
        title,
        markdown: md,
        onCopy: async (text) => {
          await copyText(text);
          const size = (new Blob([text]).size / 1024).toFixed(0);
          showToast(`已复制! ${size}KB`, 'success');
          hideToast(3000);
        },
        onDownload: (text) => {
          downloadBlob(`${safeTitle}.md`, new Blob([text], { type: 'text/markdown' }));
          showToast(`已下载 ${safeTitle}.md`, 'success');
          hideToast(3000);
        }
      });
    } catch (err) {
      console.error('[PageExport]', err);
      showToast('预览失败: ' + err.message, 'error');
      hideToast(5000);
    }
  }

  async function handleExport() {
    try {
      showToast('正在解析页面内容...', 'info');
      let root = findContentDeep();
      if (!root) { await delay(1500); root = findContentDeep(); }
      if (!root) { showToast('未找到可导出的内容', 'error'); hideToast(3000); return; }

      const settings = await chromeGet({ downloadImages: true });
      const title = getTitle();
      const safeTitle = title.replace(/[\\/:*?"<>|]/g, '_').substring(0, 100);
      const converter = new Converter();
      const { markdown, images } = converter.convert(root, { collectImages: settings.downloadImages });
      const md = buildMd(title, markdown);

      let results = [];
      if (images.length) {
        showToast(`下载图片 0/${images.length}...`, 'info');
        results = await downloadImages(images, (done, total) => {
          showToast(`下载图片 ${done}/${total}...`, 'info');
        });
      }

      showToast('正在打包 zip...', 'info');
      const zip = new JSZip();
      zip.file(`${safeTitle}.md`, md);

      let ok = 0;
      const successImages = results.filter(r => r && r.blob);
      if (successImages.length) {
        const imgFolder = zip.folder('images');
        for (const { filename, blob } of successImages) {
          imgFolder.file(filename, blob);
          ok++;
        }
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(`${safeTitle}.zip`, zipBlob);

      const fail = images.length - ok;
      const msg = ok ? `导出完成! ${ok} 张图片${fail ? `，${fail} 张失败` : ''}` : '导出完成!';
      showToast(msg, 'success');
      hideToast(4000);
    } catch (err) {
      console.error('[PageExport]', err);
      showToast('导出失败: ' + err.message, 'error');
      hideToast(5000);
    }
  }

  async function downloadImages(images, onProgress, concurrency = 4) {
    const results = new Array(images.length);
    let idx = 0, done = 0;

    async function worker() {
      while (idx < images.length) {
        const i = idx++;
        const { src, filename } = images[i];
        let blob = null;
        try {
          blob = await fetchImage(src);
          if (!blob) {
            const resp = await chromeSend({ type: 'FETCH_IMAGE', url: src });
            if (resp && resp.data) {
              const bin = atob(resp.data);
              const bytes = new Uint8Array(bin.length);
              for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
              blob = new Blob([bytes], { type: resp.contentType || 'image/png' });
            }
          }
        } catch (e) {
          console.warn('[PageExport] Image failed:', src, e);
        }
        results[i] = { filename, blob };
        done++;
        if (onProgress) onProgress(done, images.length);
      }
    }

    if (images.length) {
      await Promise.all(Array.from({ length: Math.min(concurrency, images.length) }, worker));
    }
    return results;
  }

  async function fetchImage(src) {
    try {
      const r = await fetch(src, { credentials: 'include', mode: 'cors' });
      if (!r.ok) return null;
      const blob = await r.blob();
      return blob.size > 100 ? blob : null;
    } catch (e) { return null; }
  }
})();
