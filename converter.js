(function () {
  'use strict';
  if (window.PageExport) return;

  function cleanText(s) {
    return s.replace(/[\u200B-\u200F\u2028\u2029\u2060-\u206F\uFEFF\u00AD\uFE00-\uFE0F]/g, '');
  }

  function guessExt(url) {
    const m = url.match(/\.(png|jpg|jpeg|gif|webp|svg|bmp|ico)/i);
    return m ? '.' + m[1].toLowerCase() : '.png';
  }

  class Converter {
    convert(root, options = {}) {
      this._collect = !!options.collectImages;
      this._images = [];
      this._imgIdx = 0;
      this._seen = new Map();
      this._richHeadings = !!root.querySelectorAll &&
        root.querySelectorAll('h1,h2,h3,h4,h5,h6,[data-type="heading"],[role="heading"],[class*="ne-heading"],[class*="heading-"]').length >= 2;
      let md = this._walk(root).trim().replace(/\n{3,}/g, '\n\n');
      md = this._postProcess(md);
      return { markdown: md, images: this._images };
    }

    _walk(el) {
      let out = '';
      for (const n of el.childNodes) out += this._node(n);
      return out;
    }

    _node(n) {
      if (n.nodeType === Node.TEXT_NODE) return cleanText(n.textContent).replace(/\n\s*/g, ' ');
      if (n.nodeType !== Node.ELEMENT_NODE) return '';
      const tag = n.tagName.toLowerCase();
      const cls = (n.className || '').toString();
      if (['script','style','noscript','meta','link'].includes(tag)) return '';
      if (n.style && n.style.display === 'none') return '';
      if (cls.match(/\b(ne-toc|toc-|catalog|outline|sidebar|anchor|toolbar|header-bar|edit-btn)\b/i)) return '';

      const hm = tag.match(/^h([1-6])$/);
      if (hm) { const t = this._inline(n).trim(); return t ? `\n\n${'#'.repeat(+hm[1])} ${t}\n\n` : ''; }
      const nm = cls.match(/\bne-h([1-6])\b/);
      if (nm) { const t = this._inline(n).trim(); return t ? `\n\n${'#'.repeat(+nm[1])} ${t}\n\n` : ''; }
      if (n.getAttribute('data-type') === 'heading' || n.getAttribute('role') === 'heading') {
        const lvl = parseInt(n.getAttribute('aria-level') || n.getAttribute('data-level') || '2');
        const t = this._inline(n).trim(); return t ? `\n\n${'#'.repeat(lvl)} ${t}\n\n` : '';
      }
      if (cls.match(/\bne-heading\b/)) {
        const lvl = parseInt(n.getAttribute('data-level') || n.getAttribute('data-heading-level') || (cls.match(/\bne-heading-(\d)\b/) || [])[1] || '2');
        const t = this._inline(n).trim(); return t ? `\n\n${'#'.repeat(Math.min(lvl, 6))} ${t}\n\n` : '';
      }
      const hlm = cls.match(/\bheading-?([1-6])\b/);
      if (hlm) { const t = this._inline(n).trim(); return t ? `\n\n${'#'.repeat(+hlm[1])} ${t}\n\n` : ''; }

      if (tag === 'p' || cls.includes('ne-p')) { const t = this._inline(n); return t.trim() ? `\n\n${t.trim()}\n\n` : '\n'; }
      if (tag === 'pre' || (tag !== 'span' && tag !== 'code' && cls.match(/\bne-code\b|ne-codeblock\b|code-block\b/))) return this._code(n);
      if (tag === 'blockquote' || cls.match(/\bne-quote\b/)) { const t = this._walk(n).trim(); return t ? '\n\n' + t.split('\n').map(l => '> ' + l).join('\n') + '\n\n' : ''; }
      if (cls.match(/\b(ne-alert|ne-callout|ne-warning|ne-tip)\b/)) { const t = this._walk(n).trim(); return t ? '\n\n> ' + t.split('\n').join('\n> ') + '\n\n' : ''; }
      if (tag === 'table' || cls.match(/\bne-table\b/)) return '\n\n' + this._table(tag === 'table' ? n : (n.querySelector('table') || n)) + '\n\n';
      if (tag === 'ul' || (tag === 'div' && cls.match(/\bne-ul\b/))) return '\n\n' + this._list(n, false) + '\n\n';
      if (tag === 'ol' || (tag === 'div' && cls.match(/\bne-ol\b/))) return '\n\n' + this._list(n, true) + '\n\n';
      if (tag === 'hr') return '\n\n---\n\n';
      if (tag === 'br') return '\n';
      if (cls.match(/\b(ne-card|lake-card|card-wrap)\b/)) return this._card(n);
      if (tag === 'figure') { const img = n.querySelector('img'); if (img) return '\n\n' + this._img(img) + '\n\n'; }

      if (tag === 'strong' || tag === 'b') { const t = this._inline(n).trim(); return t ? `**${t}**` : ''; }
      if (tag === 'em' || tag === 'i') { const t = this._inline(n).trim(); return t ? `*${t}*` : ''; }
      if (tag === 's' || tag === 'del') { const t = this._inline(n).trim(); return t ? `~~${t}~~` : ''; }
      if (tag === 'u') { const t = this._inline(n).trim(); return t ? `<u>${t}</u>` : ''; }
      if (tag === 'mark') { const t = this._inline(n).trim(); return t ? `==${t}==` : ''; }
      if (cls.match(/\b(ne-tag|lake-tag)\b/) || (n.getAttribute('data-card-name') || '') === 'tag') { const t = n.textContent.trim(); return t ? `\`${t}\`` : ''; }
      if (tag === 'code' && !this._inPre(n)) { const t = n.textContent; return t ? `\`${t}\`` : ''; }
      if (tag === 'a') {
        if (n.querySelector('img')) return this._walk(n);
        let href = n.href || n.getAttribute('href') || '';
        if (href.startsWith('javascript:')) return this._inline(n).trim();
        const t = this._inline(n).trim();
        return (t || href) ? `[${t || href}](${href})` : '';
      }
      if (tag === 'img') return this._img(n);
      if (tag === 'input' && n.type === 'checkbox') return n.checked ? '[x] ' : '[ ] ';

      return this._walk(n);
    }

    _inline(el) {
      let out = '';
      for (const n of el.childNodes) {
        if (n.nodeType === Node.TEXT_NODE) out += n.textContent;
        else if (n.nodeType === Node.ELEMENT_NODE) out += this._node(n);
      }
      return out;
    }

    _inPre(n) { let p = n.parentElement; while (p) { if (p.tagName === 'PRE') return true; p = p.parentElement; } return false; }

    _abs(u) {
      try { return new URL(u, document.baseURI).href; } catch (e) { return u; }
    }

    // Pick the best (highest-res) source: lazy-load attrs as base candidates,
    // srcset / <picture> descriptors win when they declare a larger size.
    _bestSrc(el) {
      const attrs = ['data-origin-src', 'data-original-src', 'data-src', 'src'];
      let base = '';
      for (const a of attrs) {
        const v = el.getAttribute(a);
        if (v && !v.startsWith('data:')) { base = v; break; }
      }
      if (!base) base = el.getAttribute('src') || el.getAttribute('data-src') || '';
      let best = base, bestScore = 0;
      const consider = (u, desc) => {
        if (!u || u.startsWith('data:')) return;
        const m = (desc || '').match(/([\d.]+)\s*([wx])/i);
        const score = m ? parseFloat(m[1]) * (m[2] === 'x' ? 1000 : 1) : 1;
        if (score > bestScore) { bestScore = score; best = u; }
      };
      const parseSrcset = ss => (ss || '').split(',').forEach(part => {
        const t = part.trim();
        if (!t) return;
        const sp = t.split(/\s+/);
        consider(sp[0], sp[1]);
      });
      parseSrcset(el.getAttribute('srcset') || el.getAttribute('data-srcset'));
      const pic = el.closest && el.closest('picture');
      if (pic) pic.querySelectorAll('source').forEach(s => parseSrcset(s.getAttribute('srcset')));
      return best ? this._abs(best) : (el.src || '');
    }

    _img(el) {
      const src = this._bestSrc(el);
      if (!src || src.startsWith('data:image/svg')) return '';
      const w = el.getAttribute('width'); if (w && parseInt(w) < 5) return '';
      const alt = el.getAttribute('alt') || '';
      if (this._collect) {
        let ref = this._seen.get(src);
        if (!ref) {
          const idx = this._imgIdx++;
          const filename = `image_${String(idx).padStart(3, '0')}${guessExt(src)}`;
          ref = `./images/${filename}`;
          this._seen.set(src, ref);
          this._images.push({ src, alt, filename });
        }
        return `![${alt}](${ref})`;
      }
      return `![${alt}](${src})`;
    }

    _code(el) {
      let lang = '';
      const le = el.querySelector('[class*="language-"],[data-language]');
      if (le) { const m = le.className.toString().match(/language-(\w+)/); lang = m ? m[1] : (le.getAttribute('data-language') || ''); }
      if (!lang) { const s = el.querySelector('.ne-code-header span:first-child,.ne-code-lang,[class*="code-lang"]'); if (s) lang = s.textContent.trim().toLowerCase(); }
      if (!lang) lang = el.getAttribute('data-language') || '';
      const lines = [];
      const lineEls = el.querySelectorAll('.ne-code-line,.code-line,[data-line]');
      if (lineEls.length) {
        const seen = new Set();
        lineEls.forEach(l => {
          const p = l.closest('.ne-code-line,.code-line,[data-line]') || l;
          if (seen.has(p)) return;
          seen.add(p);
          const clone = p.cloneNode(true);
          clone.querySelectorAll('[class*="gutter"],[class*="line-num"],[class*="lineNum"],[class*="line-number"]').forEach(g => g.remove());
          lines.push(clone.textContent);
        });
      }
      if (!lines.length) {
        const codeEl = el.querySelector('code') || el.querySelector('.ne-code-content') || el;
        const clone = codeEl.cloneNode(true);
        clone.querySelectorAll('[class*="gutter"],[class*="line-num"],[class*="lineNum"],[class*="line-number"],[class*="code-header"]').forEach(g => g.remove());
        const text = clone.innerText != null ? clone.innerText : clone.textContent;
        if (text) lines.push(text);
      }
      return `\n\n\`\`\`${lang}\n${lines.join('\n').replace(/\n$/, '')}\n\`\`\`\n\n`;
    }

    _table(el) {
      if (el.tagName.toLowerCase() !== 'table') { const t = el.querySelector('table'); if (t) el = t; else return this._walk(el).trim(); }
      const rows = [];
      for (const tr of el.querySelectorAll('tr')) {
        const cells = [];
        for (const td of tr.querySelectorAll('td,th')) {
          let t = this._inline(td).trim().replace(/\|/g, '\\|').replace(/\n+/g, ' <br> ');
          t = t.replace(/(<br>\s*){2,}/g, '<br> ').replace(/^\s*<br>\s*/, '').replace(/\s*<br>\s*$/, '');
          cells.push(t || ' ');
        }
        if (cells.length) rows.push(cells);
      }
      if (!rows.length) return '';
      const cols = Math.max(...rows.map(r => r.length));
      rows.forEach(r => { while (r.length < cols) r.push(' '); });
      let md = '| ' + rows[0].join(' | ') + ' |\n| ' + rows[0].map(() => '---').join(' | ') + ' |\n';
      for (let i = 1; i < rows.length; i++) md += '| ' + rows[i].join(' | ') + ' |\n';
      return md;
    }

    _list(el, ordered, depth = 0) {
      const items = [], indent = '  '.repeat(depth);
      let counter = 1;
      let children = Array.from(el.children).filter(c => c.tagName.toLowerCase() === 'li' || (c.className || '').toString().match(/\bne-li\b/));
      if (!children.length) {
        children = Array.from(el.querySelectorAll('li, [class*="ne-li"]')).filter(li => {
          let p = li.parentElement;
          while (p && p !== el) { if (p.tagName.toLowerCase() === 'ul' || p.tagName.toLowerCase() === 'ol' || (p.className || '').toString().match(/\bne-[uo]l\b/)) return false; p = p.parentElement; }
          return p === el;
        });
      }
      for (const child of children) {
        let prefix = ordered ? `${counter++}. ` : '- ';
        const cb = child.querySelector(':scope > input[type="checkbox"],:scope > * > input[type="checkbox"]');
        if (cb) prefix = cb.checked ? '- [x] ' : '- [ ] ';
        let text = '', subLists = [];
        for (const node of child.childNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            const t = node.tagName.toLowerCase();
            if (t === 'ul' || t === 'ol' || node.className.toString().match(/\bne-[uo]l\b/)) {
              subLists.push(this._list(node, t === 'ol' || node.className.toString().includes('ne-ol'), depth + 1));
              continue;
            }
          }
          text += this._node(node);
        }
        items.push(indent + prefix + text.trim());
        subLists.forEach(sl => items.push(sl));
      }
      return items.join('\n');
    }

    _card(el) {
      const cardName = (el.getAttribute('data-card-name') || '').toLowerCase();
      if (cardName === 'codeblock' || cardName === 'code') { const ce = el.querySelector('.ne-code, pre, code'); if (ce) return this._code(ce); }
      if (cardName === 'tag' || cardName === 'label') { const t = el.textContent.trim(); return t ? ` \`${t}\` ` : ''; }
      const codeEl = el.querySelector('.ne-code, pre');
      if (codeEl) return this._code(codeEl);
      const img = el.querySelector('img');
      if (img) { const s = img.getAttribute('src') || img.getAttribute('data-src') || ''; if (s && !s.startsWith('data:image/svg')) return '\n\n' + this._img(img) + '\n\n'; }
      const a = el.querySelector('a[href]');
      if (a) { const href = a.getAttribute('href') || ''; if (href && href !== '#' && !href.startsWith('javascript:')) return `\n\n[${el.textContent.trim().substring(0, 200) || a.href}](${a.href})\n\n`; }
      return '\n\n' + this._walk(el).trim() + '\n\n';
    }

    _postProcess(md) {
      const lines = md.split('\n'), result = [];
      let inCode = false;
      for (let line of lines) {
        if (line.trim().startsWith('```')) { inCode = !inCode; result.push(line); continue; }
        if (inCode) { result.push(line); continue; }
        if (line.trim().startsWith('|')) {
          line = line.replace(/●\s*/g, '- ').replace(/○\s*/g, '  - ').replace(/■\s*/g, '    - ');
          line = line.replace(/◆\s*/g, '- ').replace(/▪\s*/g, '    - ').replace(/•\s*/g, '- ').replace(/◦\s*/g, '  - ').replace(/‣\s*/g, '- ');
          line = line.replace(/(<br>\s*){2,}/g, '<br> ');
          result.push(line); continue;
        }
        line = line.replace(/^(\s*)●\s*/, '$1- ').replace(/^(\s*)○\s*/, '$1  - ').replace(/^(\s*)■\s*/, '$1    - ');
        line = line.replace(/^(\s*)◆\s*/, '$1- ').replace(/^(\s*)▪\s*/, '$1    - ').replace(/^(\s*)·\s*/, '$1- ').replace(/^(\s*)•\s*/, '$1- ').replace(/^(\s*)◦\s*/, '$1  - ').replace(/^(\s*)‣\s*/, '$1- ');
        const t = line.trim();
        if (!this._richHeadings && t && !line.startsWith('#') && !line.startsWith('-') && !line.startsWith('!') && !line.startsWith('[') && !line.startsWith('_')) {
          if (/^\d+\.\d+\.\d+/.test(t) && t.length < 80) line = `#### ${t}`;
          else if (/^\d+\.\d+/.test(t) && t.length < 80) line = `### ${t}`;
          else if (/^\d+[、.\s]*[一-鿿].+/.test(t) && t.length < 50 && !/^\d{2,}/.test(t)) line = `## ${t}`;
        }
        result.push(line);
      }
      return result.join('\n');
    }
  }

  function findContent() {
    const sels = [
      '.ne-viewer-body', '.lake-engine-view', '.lake-content-editor-core',
      '.yuque-doc-content', '.typo', '.doc-reader-content', '.article-content',
      '[data-testid="doc-content"]',
      '.lark-doc-body', '.doc-content', '.dk-content', '.editor-content',
      '[class*="doc-reader"]', '[class*="doc-content"]', '[class*="article-content"]',
      '.post-content', '.entry-content', '.markdown-body', '.prose',
      '[itemprop="articleBody"]', '.story-body', '.content-body',
      'article', 'main'
    ];
    for (const s of sels) { const el = document.querySelector(s); if (el && el.textContent.trim().length > 30) return el; }
    let best = null, bestLen = 0;
    document.querySelectorAll('div,article,section,main').forEach(c => {
      if ((c.className||'').toString().match(/\b(header|footer|nav|sidebar|menu|toolbar)\b/i)) return;
      const len = c.textContent.trim().length;
      if (len > bestLen && c.querySelectorAll('p,h1,h2,h3,h4,table,img,pre').length >= 2) { bestLen = len; best = c; }
    });
    return best;
  }

  function hasExportableContent() {
    const root = findContent();
    if (!root) return false;
    const text = root.textContent.trim();
    if (text.length < 100) return false;
    const elements = root.querySelectorAll('p,h1,h2,h3,h4,h5,h6,table,pre,ul,ol,blockquote,img');
    return elements.length >= 2;
  }

  function getTitle() {
    function clean(s) { return cleanText(s).trim(); }
    for (const s of ['.ne-title', '.ne-title-input', '.yuque-doc-title', '.doc-title', '[data-testid="doc-title"]']) {
      const el = document.querySelector(s);
      if (el) { const v = clean(el.value || el.textContent || ''); if (v) return v; }
    }
    const content = findContent();
    if (content) {
      const heading = content.querySelector('h1, h2, [class*="ne-h1"], [class*="ne-h2"], [class*="ne-heading"]');
      if (heading) { const t = clean(heading.textContent); if (t) return t; }
    }
    const h1 = document.querySelector('h1');
    if (h1) { const t = clean(h1.textContent); if (t) return t; }
    const dt = clean(document.title.replace(/\s*[\-·|–—]\s*.{0,30}$/, ''));
    return dt || 'document';
  }

  window.PageExport = { Converter, findContent, getTitle, hasExportableContent };
})();
