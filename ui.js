(function () {
  'use strict';
  if (window.PageExportUI) return;

  const ID = '__page-export-fab';
  const TOAST_ID = '__page-export-toast-host';
  const POS_KEY = '__page_export_fab_pos';
  const FAB_SIZE = 46;
  const EDGE = 8; // min distance to viewport edges

  // Toast styles are shared: the main FAB shadow and the standalone
  // fallback host (feedback when the FAB was never initialized,
  // e.g. keyboard shortcut on a page without exportable content).
  const TOAST_CSS = `
      .toast {
        position: fixed; right: 20px; top: 20px; z-index: 2147483646;
        display: none; align-items: center; gap: 9px;
        padding: 10px 14px 10px 11px; border-radius: 12px;
        background: #FFFFFF; border: 1px solid #E6F4EC;
        box-shadow: 0 8px 24px rgba(6, 78, 59, 0.14), 0 2px 6px rgba(6, 78, 59, 0.06);
        font-size: 13px; color: #064E3B; line-height: 1.45; max-width: 360px;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto,
                     'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;
        opacity: 0; transition: opacity 0.25s ease;
      }
      .toast.show { display: flex; }
      .toast-ico {
        width: 20px; height: 20px; border-radius: 50%; flex-shrink: 0;
        display: flex; align-items: center; justify-content: center;
      }
      .toast-ico svg { width: 11px; height: 11px; display: block; }
      .toast.success .toast-ico { background: #ECFDF5; }
      .toast.success .toast-ico svg { stroke: #059669; }
      .toast.error .toast-ico { background: #FEF2F2; }
      .toast.error .toast-ico svg { stroke: #DC2626; }
      .toast.warn .toast-ico { background: #FFFBEB; }
      .toast.warn .toast-ico svg { stroke: #D97706; }
      .toast.info .toast-ico { background: #EFF6FF; }
      .toast.info .toast-ico svg { stroke: #2563EB; }
  `;

  let host, shadow, fabEl, panelEl, toastEl, ac;
  let pvWrap, pvTitle, pvMeta, pvEditor;
  let pvOnCopy = null, pvOnDownload = null;
  let toastTimer = null, toastHideTimer = null;

  // ---------- helpers ----------
  function clampLeft(x) {
    return Math.max(EDGE, Math.min(window.innerWidth - FAB_SIZE - EDGE, x));
  }
  function clampTop(y) {
    return Math.max(EDGE, Math.min(window.innerHeight - FAB_SIZE - EDGE, y));
  }
  function moveHostTo(x, y) {
    host.style.left = clampLeft(x) + 'px';
    host.style.top = clampTop(y) + 'px';
  }
  function savePos() {
    try {
      localStorage.setItem(POS_KEY, JSON.stringify({
        left: parseInt(host.style.left, 10),
        top: parseInt(host.style.top, 10)
      }));
    } catch (e) {}
  }
  // Decide which side of the FAB the panel opens on, so it never overflows.
  function placePanel() {
    const r = host.getBoundingClientRect();
    const onRight = r.left + r.width / 2 > window.innerWidth / 2;
    const onBottom = r.top + r.height / 2 > window.innerHeight / 2;
    panelEl.style.left = onRight ? 'auto' : '0';
    panelEl.style.right = onRight ? '0' : 'auto';
    panelEl.style.top = onBottom ? 'auto' : (FAB_SIZE + 10) + 'px';
    panelEl.style.bottom = onBottom ? (FAB_SIZE + 10) + 'px' : 'auto';
  }
  function setPanelOpen(open) {
    if (open) placePanel();
    panelEl.classList.toggle('open', open);
    fabEl.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  // ---------- init ----------
  function init({ onCopy, onExport, onDownload, onPreview }) {
    if (document.getElementById(ID)) return;
    const leftover = document.getElementById(TOAST_ID);
    if (leftover) leftover.remove();

    host = document.createElement('div');
    host.id = ID;
    Object.assign(host.style, {
      position: 'fixed', zIndex: '2147483646',
      bottom: '32px', right: '24px',
      width: FAB_SIZE + 'px', height: FAB_SIZE + 'px'
    });

    const saved = localStorage.getItem(POS_KEY);
    if (saved) {
      try {
        const pos = JSON.parse(saved);
        host.style.bottom = 'auto';
        host.style.right = 'auto';
        host.style.left = clampLeft(pos.left) + 'px';
        host.style.top = clampTop(pos.top) + 'px';
      } catch (e) {}
    }

    shadow = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = `
      :host {
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto,
                     'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;
        font-size: 14px; line-height: 1.5; color: #064E3B;
        letter-spacing: normal; text-align: left;
      }
      * { box-sizing: border-box; margin: 0; padding: 0; }

      /* ---- Fresh & natural palette (Organic Biophilic) ----
         primary #059669 · mint #34D399 · deep #047857
         bg tint #ECFDF5 · ink #064E3B · border #A7F3D0 · gold #D97706 */

      .fab {
        width: ${FAB_SIZE}px; height: ${FAB_SIZE}px;
        border-radius: 14px; border: none; cursor: grab;
        display: flex; align-items: center; justify-content: center;
        background: linear-gradient(135deg, #34D399 0%, #059669 100%);
        box-shadow: 0 4px 14px rgba(5, 150, 105, 0.35),
                    inset 0 1px 0 rgba(255, 255, 255, 0.35);
        opacity: 0.9;
        transition: box-shadow 0.2s ease, opacity 0.2s ease, filter 0.2s ease;
        user-select: none; -webkit-user-select: none;
        touch-action: none;
      }
      .fab:hover {
        opacity: 1; filter: brightness(1.05);
        box-shadow: 0 8px 22px rgba(5, 150, 105, 0.45),
                    inset 0 1px 0 rgba(255, 255, 255, 0.4);
      }
      .fab:active { cursor: grabbing; }
      .fab:focus-visible { outline: 2px solid #059669; outline-offset: 3px; }
      .fab svg { width: 22px; height: 22px; pointer-events: none; display: block; }
      .dragging .fab {
        cursor: grabbing; opacity: 1;
        box-shadow: 0 10px 28px rgba(5, 150, 105, 0.5),
                    inset 0 1px 0 rgba(255, 255, 255, 0.4);
      }

      .panel {
        position: absolute;
        background: #FFFFFF;
        border: 1px solid #D1FAE5;
        border-radius: 16px;
        box-shadow: 0 12px 32px rgba(6, 78, 59, 0.16), 0 2px 6px rgba(6, 78, 59, 0.06);
        padding: 6px; width: 200px;
        opacity: 0; transform: translateY(6px) scale(0.96);
        transition: opacity 0.18s ease, transform 0.18s cubic-bezier(0.34, 1.4, 0.64, 1);
        pointer-events: none;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto,
                     'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;
      }
      .panel.open { opacity: 1; transform: translateY(0) scale(1); pointer-events: auto; }

      .panel-head {
        display: flex; align-items: center; gap: 6px;
        padding: 7px 10px 6px;
        font-size: 11px; font-weight: 600; letter-spacing: 0.4px;
        color: #6B9E8F;
      }
      .panel-head svg { width: 12px; height: 12px; flex-shrink: 0; }

      .panel-btn {
        display: flex; align-items: center; gap: 10px;
        width: 100%; padding: 7px 8px; border: none;
        border-radius: 10px; cursor: pointer;
        font-size: 13px; font-weight: 500;
        background: transparent; color: #064E3B;
        transition: background 0.15s ease;
        text-align: left;
        font-family: inherit;
      }
      .panel-btn:hover { background: #F0FDF4; }
      .panel-btn:active { background: #ECFDF5; }
      .panel-btn:focus-visible { outline: 2px solid #059669; outline-offset: -2px; }
      .panel-btn:disabled { opacity: 0.55; cursor: not-allowed; }

      .chip {
        width: 30px; height: 30px; border-radius: 9px; flex-shrink: 0;
        display: flex; align-items: center; justify-content: center;
      }
      .chip svg { width: 15px; height: 15px; display: block; }
      .copy-btn .chip { background: #ECFDF5; }
      .copy-btn .chip svg { stroke: #059669; }
      .md-btn .chip { background: #D1FAE5; }
      .md-btn .chip svg { stroke: #047857; }
      .export-btn .chip { background: #FEF3C7; }
      .export-btn .chip svg { stroke: #D97706; }
      .preview-btn .chip { background: #F1F5F9; }
      .preview-btn .chip svg { stroke: #475569; }

      .divider { height: 1px; background: #ECFDF5; margin: 4px 10px; }

      ${TOAST_CSS}

      /* ---- preview overlay (预览 → 编辑 → 确认) ---- */
      .pv-wrap { display: none; }
      .pv-wrap.open { display: block; }
      .pv-backdrop {
        position: fixed; inset: 0;
        background: rgba(6, 78, 59, 0.28);
        opacity: 0; transition: opacity 0.18s ease;
      }
      .pv-wrap.open .pv-backdrop { opacity: 1; }
      .pv-sheet {
        position: fixed; left: 50%; top: 50%;
        transform: translate(-50%, -48%) scale(0.97);
        width: min(600px, calc(100vw - 48px));
        max-height: calc(100vh - 96px);
        display: flex; flex-direction: column;
        background: #FFFFFF; border: 1px solid #D1FAE5;
        border-radius: 16px;
        box-shadow: 0 24px 64px rgba(6, 78, 59, 0.24), 0 4px 12px rgba(6, 78, 59, 0.08);
        opacity: 0;
        transition: opacity 0.18s ease, transform 0.18s cubic-bezier(0.34, 1.4, 0.64, 1);
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto,
                     'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;
      }
      .pv-wrap.open .pv-sheet { opacity: 1; transform: translate(-50%, -50%) scale(1); }

      .pv-head { display: flex; align-items: center; gap: 8px; padding: 14px 12px 6px 16px; }
      .pv-head > svg { width: 15px; height: 15px; flex-shrink: 0; }
      .pv-title {
        flex: 1; font-size: 13px; font-weight: 600; color: #064E3B;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .pv-close {
        width: 26px; height: 26px; border: none; border-radius: 8px;
        background: transparent; cursor: pointer; flex-shrink: 0;
        display: flex; align-items: center; justify-content: center;
        transition: background 0.15s ease;
      }
      .pv-close:hover { background: #ECFDF5; }
      .pv-close:focus-visible { outline: 2px solid #059669; outline-offset: 1px; }
      .pv-close svg { width: 13px; height: 13px; display: block; }

      .pv-meta { padding: 0 16px 8px; font-size: 11px; color: #6B9E8F; }

      .pv-editor {
        flex: 1; margin: 0 12px 10px; min-height: 220px;
        border: 1px solid #D1FAE5; border-radius: 10px;
        background: #F7FCF9; padding: 12px;
        font-family: ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas,
                     'Liberation Mono', monospace;
        font-size: 12px; line-height: 1.65; color: #064E3B;
        resize: none; outline: none;
        transition: border-color 0.15s ease, box-shadow 0.15s ease;
      }
      .pv-editor:focus { border-color: #34D399; box-shadow: 0 0 0 3px rgba(5, 150, 105, 0.12); }

      .pv-foot { display: flex; justify-content: flex-end; gap: 8px; padding: 0 14px 14px; }
      .pv-btn {
        border: none; border-radius: 10px; padding: 8px 16px;
        font-size: 13px; font-weight: 500; cursor: pointer;
        font-family: inherit;
        transition: filter 0.15s ease, background 0.15s ease;
      }
      .pv-btn:focus-visible { outline: 2px solid #059669; outline-offset: 2px; }
      .pv-btn.ghost { background: #ECFDF5; color: #047857; }
      .pv-btn.ghost:hover { background: #D1FAE5; }
      .pv-btn.primary {
        background: linear-gradient(135deg, #34D399 0%, #059669 100%);
        color: #FFFFFF;
        box-shadow: 0 3px 10px rgba(5, 150, 105, 0.3);
      }
      .pv-btn.primary:hover { filter: brightness(1.05); }

      @keyframes pm-spin { to { transform: rotate(360deg); } }
      .spinner {
        display: inline-block; width: 12px; height: 12px;
        border: 2px solid #A7F3D0; border-top-color: #059669;
        border-radius: 50%; animation: pm-spin 0.6s linear infinite;
        vertical-align: -2px; margin-right: 5px;
      }

      @media (prefers-reduced-motion: reduce) {
        .fab, .panel, .panel-btn, .toast, .chip,
        .pv-backdrop, .pv-sheet, .pv-close, .pv-editor, .pv-btn { transition: none; }
      }
    `;
    shadow.appendChild(style);

    fabEl = document.createElement('button');
    fabEl.className = 'fab';
    fabEl.title = '导出 Markdown（可拖拽移动）';
    fabEl.setAttribute('aria-label', '导出 Markdown');
    fabEl.setAttribute('aria-haspopup', 'menu');
    fabEl.setAttribute('aria-expanded', 'false');
    fabEl.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2"
           stroke-linecap="round" stroke-linejoin="round">
        <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/>
        <path d="M14 2v4a2 2 0 0 0 2 2h4"/>
        <path d="M12 18v-6"/>
        <path d="m9 15 3 3 3-3"/>
      </svg>`;
    shadow.appendChild(fabEl);

    panelEl = document.createElement('div');
    panelEl.className = 'panel';
    panelEl.setAttribute('role', 'menu');
    panelEl.innerHTML = `
      <div class="panel-head">
        <svg viewBox="0 0 24 24" fill="none" stroke="#6B9E8F" stroke-width="2.2"
             stroke-linecap="round" stroke-linejoin="round">
          <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/>
          <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>
        </svg>
        <span>导出 Markdown</span>
      </div>
      <button class="panel-btn preview-btn" role="menuitem" data-action="preview">
        <span class="chip">
          <svg viewBox="0 0 24 24" fill="none" stroke-width="2.2"
               stroke-linecap="round" stroke-linejoin="round">
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/>
            <circle cx="12" cy="12" r="3"/>
          </svg>
        </span>
        <span class="label">预览编辑</span>
      </button>
      <div class="divider"></div>
      <button class="panel-btn copy-btn" role="menuitem" data-action="copy">
        <span class="chip">
          <svg viewBox="0 0 24 24" fill="none" stroke-width="2.2"
               stroke-linecap="round" stroke-linejoin="round">
            <rect width="14" height="14" x="8" y="8" rx="2" ry="2"/>
            <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>
          </svg>
        </span>
        <span class="label">复制 Markdown</span>
      </button>
      <button class="panel-btn md-btn" role="menuitem" data-action="download">
        <span class="chip">
          <svg viewBox="0 0 24 24" fill="none" stroke-width="2.2"
               stroke-linecap="round" stroke-linejoin="round">
            <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/>
            <path d="M14 2v4a2 2 0 0 0 2 2h4"/>
            <path d="M12 18v-6"/>
            <path d="m9 15 3 3 3-3"/>
          </svg>
        </span>
        <span class="label">下载 .md</span>
      </button>
      <div class="divider"></div>
      <button class="panel-btn export-btn" role="menuitem" data-action="export">
        <span class="chip">
          <svg viewBox="0 0 24 24" fill="none" stroke-width="2.2"
               stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <path d="m7 10 5 5 5-5"/>
            <path d="M12 15V3"/>
          </svg>
        </span>
        <span class="label">导出 Zip</span>
      </button>
    `;
    shadow.appendChild(panelEl);

    toastEl = document.createElement('div');
    toastEl.className = 'toast';
    toastEl.setAttribute('role', 'status');
    toastEl.innerHTML = `<span class="toast-ico"></span><span class="toast-text"></span>`;
    shadow.appendChild(toastEl);

    // ---------- preview overlay ----------
    pvWrap = document.createElement('div');
    pvWrap.className = 'pv-wrap';
    pvWrap.innerHTML = `
      <div class="pv-backdrop"></div>
      <div class="pv-sheet" role="dialog" aria-modal="true" aria-label="Markdown 预览编辑">
        <div class="pv-head">
          <svg viewBox="0 0 24 24" fill="none" stroke="#059669" stroke-width="2.2"
               stroke-linecap="round" stroke-linejoin="round">
            <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/>
            <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>
          </svg>
          <span class="pv-title"></span>
          <button class="pv-close" type="button" aria-label="关闭预览">
            <svg viewBox="0 0 24 24" fill="none" stroke="#6B9E8F" stroke-width="2.4"
                 stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </div>
        <div class="pv-meta"></div>
        <textarea class="pv-editor" spellcheck="false" aria-label="Markdown 内容（可编辑）"></textarea>
        <div class="pv-foot">
          <button class="pv-btn ghost" type="button" data-pv="download">下载 .md</button>
          <button class="pv-btn primary" type="button" data-pv="copy">复制 Markdown</button>
        </div>
      </div>
    `;
    shadow.appendChild(pvWrap);
    pvTitle = pvWrap.querySelector('.pv-title');
    pvMeta = pvWrap.querySelector('.pv-meta');
    pvEditor = pvWrap.querySelector('.pv-editor');
    pvEditor.addEventListener('input', updatePvMeta);
    pvWrap.querySelector('.pv-backdrop').addEventListener('click', closePreview);
    pvWrap.querySelector('.pv-close').addEventListener('click', closePreview);
    pvWrap.querySelector('[data-pv="copy"]').addEventListener('click', async () => {
      if (!pvOnCopy) return;
      await pvOnCopy(pvEditor.value);
      closePreview();
    });
    pvWrap.querySelector('[data-pv="download"]').addEventListener('click', async () => {
      if (!pvOnDownload) return;
      await pvOnDownload(pvEditor.value);
      closePreview();
    });

    // ---------- drag (Pointer Events + capture) ----------
    // Pointer capture keeps events flowing even when the pointer moves over
    // iframes or leaves the window, which is what broke the old mouse-based
    // implementation (stuck listeners made the FAB follow the cursor).
    const drag = { active: false, moved: false, id: null, startX: 0, startY: 0, baseLeft: 0, baseTop: 0 };
    let suppressClick = false;

    fabEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = host.getBoundingClientRect();
      drag.active = true;
      drag.moved = false;
      drag.id = e.pointerId;
      drag.startX = e.clientX;
      drag.startY = e.clientY;
      drag.baseLeft = rect.left;
      drag.baseTop = rect.top;
      try { fabEl.setPointerCapture(e.pointerId); } catch (err) {}
    });

    fabEl.addEventListener('pointermove', (e) => {
      if (!drag.active || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (!drag.moved) {
        if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
        drag.moved = true;
        host.classList.add('dragging');
        host.style.right = 'auto';
        host.style.bottom = 'auto';
        setPanelOpen(false);
      }
      e.stopPropagation();
      moveHostTo(drag.baseLeft + dx, drag.baseTop + dy);
    });

    function endDrag(e) {
      if (!drag.active || (e.pointerId != null && e.pointerId !== drag.id)) return;
      const wasDrag = drag.moved;
      drag.active = false;
      drag.moved = false;
      drag.id = null;
      host.classList.remove('dragging');
      if (wasDrag) {
        savePos();
        suppressClick = true; // consumed by the click handler below
      }
    }
    fabEl.addEventListener('pointerup', endDrag);
    fabEl.addEventListener('pointercancel', endDrag);
    fabEl.addEventListener('lostpointercapture', endDrag);

    fabEl.addEventListener('click', (e) => {
      if (suppressClick) { suppressClick = false; return; }
      e.stopPropagation();
      setPanelOpen(!panelEl.classList.contains('open'));
    });

    // ---------- panel actions ----------
    panelEl.addEventListener('click', async (e) => {
      const btn = e.target.closest('.panel-btn');
      if (!btn || btn.disabled) return;
      const action = btn.dataset.action;
      const label = btn.querySelector('.label');
      const origText = label.textContent;
      btn.disabled = true;
      label.innerHTML = '<span class="spinner"></span>处理中...';
      setPanelOpen(false);
      try {
        if (action === 'preview' && onPreview) await onPreview();
        else if (action === 'copy') await onCopy();
        else if (action === 'download') await (onDownload || onCopy)();
        else if (action === 'export') await onExport();
      } finally {
        btn.disabled = false;
        label.textContent = origText;
      }
    });

    // ---------- global listeners (cleaned up in destroy) ----------
    ac = new AbortController();
    const opts = { signal: ac.signal };
    document.addEventListener('click', (e) => {
      if (!host.contains(e.target)) setPanelOpen(false);
    }, opts);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (pvWrap && pvWrap.classList.contains('open')) closePreview();
        else setPanelOpen(false);
      }
    }, opts);
    window.addEventListener('resize', () => {
      if (host.style.left) {
        moveHostTo(parseInt(host.style.left, 10), parseInt(host.style.top, 10));
      }
    }, opts);

    document.body.appendChild(host);
  }

  function destroy() {
    if (ac) { ac.abort(); ac = null; }
    const el = document.getElementById(ID);
    if (el) el.remove();
    const solo = document.getElementById(TOAST_ID);
    if (solo) solo.remove();
    host = shadow = fabEl = panelEl = toastEl = null;
    pvWrap = pvTitle = pvMeta = pvEditor = null;
    pvOnCopy = pvOnDownload = null;
  }

  // ---------- toast ----------
  const TOAST_ICONS = {
    success: '<svg viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m4 12.5 5 5L20 6.5"/></svg>',
    error: '<svg viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    warn: '<svg viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round"><path d="M12 5v9"/><path d="M12 18.5v.5"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke-width="3" stroke-linecap="round"><path d="M12 10v9"/><path d="M12 5v.5"/></svg>'
  };

  function ensureToast() {
    if (toastEl) return;
    const solo = document.createElement('div');
    solo.id = TOAST_ID;
    solo.style.cssText = 'position:fixed;width:0;height:0;pointer-events:none;';
    const sh = solo.attachShadow({ mode: 'open' });
    const st = document.createElement('style');
    st.textContent = TOAST_CSS;
    sh.appendChild(st);
    toastEl = document.createElement('div');
    toastEl.className = 'toast';
    toastEl.setAttribute('role', 'status');
    toastEl.innerHTML = `<span class="toast-ico"></span><span class="toast-text"></span>`;
    sh.appendChild(toastEl);
    document.body.appendChild(solo);
  }

  function showToast(text, type) {
    ensureToast();
    const t = TOAST_ICONS[type] ? type : 'info';
    clearTimeout(toastTimer);
    clearTimeout(toastHideTimer);
    const already = toastEl.classList.contains('show');
    toastEl.className = `toast show ${t}`;
    toastEl.querySelector('.toast-ico').innerHTML = TOAST_ICONS[t];
    toastEl.querySelector('.toast-text').textContent = text;
    if (!already) {
      // force reflow so the fade-in transition plays
      void toastEl.offsetWidth;
    }
    toastEl.style.opacity = '1';
  }

  function hideToast(delay) {
    if (!toastEl) return;
    clearTimeout(toastTimer);
    clearTimeout(toastHideTimer);
    toastTimer = setTimeout(() => {
      if (!toastEl) return;
      toastEl.style.opacity = '0';
      toastHideTimer = setTimeout(() => {
        if (toastEl) toastEl.classList.remove('show');
      }, 260);
    }, delay || 0);
  }

  // ---------- preview ----------
  function updatePvMeta() {
    if (!pvEditor || !pvMeta) return;
    const text = pvEditor.value;
    const kb = (new Blob([text]).size / 1024).toFixed(1);
    pvMeta.textContent = `${text.length} 字 · ${kb} KB · 可直接编辑，复制/下载以编辑后内容为准`;
  }

  function showPreview({ title, markdown, onCopy, onDownload }) {
    if (!pvWrap) return;
    pvOnCopy = onCopy || null;
    pvOnDownload = onDownload || null;
    pvTitle.textContent = title || '未命名文档';
    pvTitle.title = title || '';
    pvEditor.value = markdown || '';
    updatePvMeta();
    if (panelEl) setPanelOpen(false);
    pvWrap.classList.add('open');
    pvEditor.focus();
    pvEditor.setSelectionRange(0, 0);
  }

  function closePreview() {
    if (!pvWrap) return;
    pvWrap.classList.remove('open');
    pvOnCopy = pvOnDownload = null;
  }

  window.PageExportUI = { init, destroy, showToast, hideToast, showPreview, closePreview };
})();
