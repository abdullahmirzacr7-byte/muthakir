/* =========================================================
   مُذاكِر — عارض الدرس المرئي (blocks → cards + diagrams)
   يحوّل محتوى الدرس (ماركداون مبسّط) إلى بطاقات ومخططات:
   - خريطة الدرس (من عناوين الأقسام)
   - بطاقات: فكرة أساسية / قانون / مثال محلول / تنبيه / قائمة
   - بطاقات مصطلحات من الأسطر «- **مصطلح**: شرح»
   - مخطط تدفّق تلقائي من الأسطر التي فيها «→»
   - جداول ماركداون، صور «![وصف](رابط)»
   - كتل ```diagram (JSON) و```svg
   ========================================================= */
(function (root) {
  'use strict';

  const esc = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function inline(s) {
    return esc(s)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`(.+?)`/g, '<code>$1</code>')
      .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  }

  /* ---------------- tokenizer ---------------- */

  function tokenize(text) {
    const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];

      if (/^\s*```/.test(line)) {
        const lang = line.trim().replace(/^```/, '').trim().toLowerCase();
        const buf = [];
        i++;
        while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
          buf.push(lines[i]);
          i++;
        }
        i++;
        out.push({ kind: 'fence', lang, body: buf.join('\n') });
        continue;
      }

      if (/^\s*\|.*\|\s*$/.test(line)) {
        const rows = [];
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
          rows.push(lines[i]);
          i++;
        }
        out.push({ kind: 'table', rows });
        continue;
      }

      const img = line.match(/^\s*!\[([^\]]*)\]\(([^)\s]+)\)\s*$/);
      if (img) {
        out.push({ kind: 'image', alt: img[1], src: img[2] });
        i++;
        continue;
      }

      if (/^###\s+/.test(line)) {
        out.push({ kind: 'h3', text: line.replace(/^###\s+/, '') });
        i++;
        continue;
      }
      if (/^##\s+/.test(line)) {
        out.push({ kind: 'h2', text: line.replace(/^##\s+/, '') });
        i++;
        continue;
      }
      if (/^#\s+/.test(line)) {
        out.push({ kind: 'h1', text: line.replace(/^#\s+/, '') });
        i++;
        continue;
      }

      if (/^\s*\d+[.)]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
          i++;
        }
        out.push({ kind: 'ol', items });
        continue;
      }

      if (/^\s*[-*•]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
          items.push(lines[i].replace(/^\s*[-*•]\s+/, ''));
          i++;
        }
        out.push({ kind: 'ul', items });
        continue;
      }

      if (/^\s*>\s?/.test(line)) {
        const buf = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          buf.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        out.push({ kind: 'quote', text: buf.join(' ') });
        continue;
      }

      if (!line.trim()) {
        i++;
        continue;
      }

      out.push({ kind: 'p', text: line.trim() });
      i++;
    }
    return out;
  }

  /* ---------------- helpers ---------------- */

  function splitRow(r) {
    return r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  }

  function renderTable(rows) {
    const isSep = (r) => /^\s*\|?[\s:|-]+\|?\s*$/.test(r) && r.includes('-');
    const body = rows.filter((r) => !isSep(r));
    if (!body.length) return '';
    const head = splitRow(body[0]);
    const rest = body.slice(1);
    return (
      '<div class="table-wrap md-table lc-table"><table><thead><tr>' +
      head.map((c) => `<th>${inline(c)}</th>`).join('') +
      '</tr></thead><tbody>' +
      rest.map((r) => '<tr>' + splitRow(r).map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') +
      '</tbody></table></div>'
    );
  }

  const SECTIONS = {
    idea: { icon: '💡', label: 'فكرة' },
    rule: { icon: '📌', label: 'قاعدة' },
    example: { icon: '🧮', label: 'مثال' },
    warn: { icon: '⚠️', label: 'تنبيه' },
    list: { icon: '🧩', label: 'عناصر' },
    map: { icon: '🗺️', label: 'خريطة' },
    data: { icon: '📊', label: 'بيانات' },
  };

  function sectionKind(title) {
    const t = String(title || '').replace(/\*\*/g, '');
    if (/تنبيه|تحذير|أخطاء|خطأ شائع|انتبه|احذر/.test(t)) return 'warn';
    if (/مثال|أمثلة|تطبيق|تدريب|مسألة|تمارين/.test(t)) return 'example';
    if (/فكرة|أساس/.test(t)) return 'idea';
    if (/قانون|قاعدة|تعريف|تعاريف|معادلة|صيغة|قوانين/.test(t)) return 'rule';
    if (/خطوات|مراحل|طرق|أنواع|أقسام|خصائص|شروط|عناصر|مكونات|مجالات|فوائد|أهمية|مميزات|أمثلة|أبرز|صور|أركان|أسباب|نتائج|وسائل/.test(t)) return 'list';
    if (/جدول|بيانات|إحصاء|أرقام/.test(t)) return 'data';
    return 'plain';
  }

  function cleanSvg(s) {
    return String(s || '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
      .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/javascript:/gi, '')
      .replace(/<iframe[\s\S]*?<\/iframe>/gi, '');
  }

  /* ---------------- diagrams ---------------- */

  function renderDiagram(d) {
    if (!d || typeof d !== 'object') return '';
    const title = d.title ? `<figcaption class="dg-title">${inline(d.title)}</figcaption>` : '';
    const note = d.note ? `<p class="dg-note">${inline(d.note)}</p>` : '';
    const type = String(d.type || 'flow').toLowerCase();
    let body = '';

    if (type === 'flow' || type === 'cycle') {
      const items = (d.items || []).map((x) => (typeof x === 'string' ? x : x && (x.text || x.label || '')));
      if (!items.length) return '';
      const cycle = type === 'cycle';
      body =
        `<div class="dg-flow${cycle ? ' is-cycle' : ''}">` +
        items
          .map(
            (it, i) =>
              `${i && !cycle ? '<span class="dg-arrow" aria-hidden="true">←</span>' : ''}` +
              `<span class="dg-node"><b class="dg-n">${i + 1}</b>${inline(it)}</span>`
          )
          .join('') +
        (cycle ? '<span class="dg-loop">↺ يعود إلى البداية</span>' : '') +
        '</div>';
    } else if (type === 'steps') {
      const items = (d.items || []).map((x) => (typeof x === 'string' ? x : x && (x.text || x.title || '')));
      body =
        '<ol class="dg-steps">' +
        items.map((it) => `<li><span class="dg-sn"></span><span>${inline(it)}</span></li>`).join('') +
        '</ol>';
    } else if (type === 'compare') {
      const col = (c) => {
        if (!c) return '';
        const pts = (c.points || c.items || []).map((p) => `<li>${inline(p)}</li>`).join('');
        return `<div class="dg-col"><h5>${inline(c.title || '')}</h5><ul>${pts}</ul></div>`;
      };
      body = `<div class="dg-compare">${col(d.left)}${col(d.right)}</div>`;
    } else if (type === 'timeline') {
      const items = d.items || [];
      body =
        '<ol class="dg-timeline">' +
        items
          .map((it) => `<li><span class="dg-time">${inline(it.time || it.label || '')}</span><span class="dg-tx">${inline(it.text || '')}</span></li>`)
          .join('') +
        '</ol>';
    } else if (type === 'cards') {
      const items = d.items || [];
      body =
        '<div class="dg-cards">' +
        items
          .map(
            (it) =>
              `<div class="dg-card"><span class="dg-ci">${esc(it.icon || '•')}</span><b>${inline(it.title || '')}</b><span>${inline(it.text || '')}</span></div>`
          )
          .join('') +
        '</div>';
    } else {
      return '';
    }

    return `<figure class="lc-diagram dg-${esc(type)}">${title}${body}${note}</figure>`;
  }

  /* ---------------- nodes ---------------- */

  function flowFromText(text) {
    if (!/\s→\s/.test(text) && !/→/.test(text)) return '';
    const parts = text
      .split(/\s*→\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length < 3) return '';
    if (parts.length > 8) return '';
    if (parts.some((p) => p.length > 42)) return '';
    return renderDiagram({ type: 'flow', items: parts });
  }

  function isFormulaLine(text) {
    const t = String(text || '');
    if (!t.includes('=')) return false;
    if (t.length > 150) return false;
    // no long Arabic prose: at most 2 words of 3+ arabic letters in a row
    const words = t.split(/\s+/).filter((w) => /^[\u0600-\u06FF]{3,}$/.test(w));
    return words.length <= 4;
  }

  function formulaLine(text) {
    const clean = text.replace(/\*\*/g, '');
    const idx = clean.lastIndexOf('=');
    const left = clean.slice(0, idx).trim();
    const right = clean.slice(idx + 1).trim();
    if (!left || !right) return `<p class="lc-p">${inline(text)}</p>`;
    return `<div class="lc-formula" dir="auto"><span class="f-l">${inline(left)}</span><span class="f-eq">=</span><span class="f-res">${inline(right)}</span></div>`;
  }

  function termsFromList(items) {
    const rows = [];
    for (const raw of items) {
      const m = raw.match(/^\*\*([^*]+?)\*\*\s*[:：]\s*(.+)$/) || raw.match(/^\*\*([^*]+?)\*\*\s*[—–-]\s*(.+)$/);
      if (!m) return null;
      rows.push({ t: m[1].trim(), d: m[2].trim() });
    }
    return rows.length ? rows : null;
  }

  function renderNode(node, secKind) {
    switch (node.kind) {
      case 'h3':
        return `<h4 class="lc-sub">${inline(node.text)}</h4>`;
      case 'p': {
        const flow = flowFromText(node.text);
        if (flow) return flow;
        if (secKind === 'example') {
          const inner = isFormulaLine(node.text) ? formulaLine(node.text) : `<p class="lc-p">${inline(node.text)}</p>`;
          return `<div class="lc-step"><span class="lc-sn" aria-hidden="true"></span><div class="lc-sb">${inner}</div></div>`;
        }
        return `<p class="lc-p">${inline(node.text)}</p>`;
      }
      case 'ul': {
        const terms = termsFromList(node.items);
        if (terms && terms.length >= 2) {
          return `<div class="lc-terms">${terms
            .map((x) => `<div class="lc-term"><b>${inline(x.t)}</b><span>${inline(x.d)}</span></div>`)
            .join('')}</div>`;
        }
        if (secKind === 'list' && node.items.length >= 2 && node.items.length <= 8 && node.items.every((it) => it.length <= 130)) {
          return `<ol class="lc-num">${node.items
            .map((it) => {
              const m = it.match(/^\*\*([^*]+?)\*\*\s*[:：]\s*(.+)$/);
              return `<li><span class="lc-nn" aria-hidden="true"></span><div>${m ? `<b>${inline(m[1])}</b><span>${inline(m[2])}</span>` : `<span>${inline(it)}</span>`}</div></li>`;
            })
            .join('')}</ol>`;
        }
        return `<ul class="lc-ul">${node.items.map((it) => `<li>${inline(it)}</li>`).join('')}</ul>`;
      }
      case 'ol':
        return `<ol class="lc-ol">${node.items.map((it) => `<li>${inline(it)}</li>`).join('')}</ol>`;
      case 'table':
        return renderTable(node.rows);
      case 'quote':
        return `<blockquote class="lc-quote">${inline(node.text)}</blockquote>`;
      case 'image':
        return `<figure class="lc-fig"><img src="${esc(node.src)}" alt="${esc(node.alt)}" loading="lazy" />${
          node.alt ? `<figcaption>${esc(node.alt)}</figcaption>` : ''
        }</figure>`;
      case 'fence': {
        if (node.lang === 'diagram' || node.lang === 'dia') {
          try {
            const d = JSON.parse(node.body);
            const html = renderDiagram(d);
            if (html) return html;
          } catch (e) {
            /* fall through to code */
          }
        }
        if (node.lang === 'svg') {
          return `<figure class="lc-diagram lc-svg">${cleanSvg(node.body)}</figure>`;
        }
        return `<pre class="lc-pre"><code>${esc(node.body)}</code></pre>`;
      }
      default:
        return '';
    }
  }

  /* ---------------- render ---------------- */

  function render(text, opts) {
    opts = opts || {};
    const nodes = tokenize(text);
    let title = opts.title || '';
    const secs = [];
    let cur = { title: '', kind: 'plain', nodes: [] };

    for (const n of nodes) {
      if (n.kind === 'h2') {
        if (cur.title || cur.nodes.length) secs.push(cur);
        cur = { title: n.text, kind: sectionKind(n.text), nodes: [] };
      } else if (n.kind === 'h1') {
        if (!title) title = n.text;
      } else {
        cur.nodes.push(n);
      }
    }
    if (cur.title || cur.nodes.length) secs.push(cur);

    const named = secs.filter((s) => s.title);
    const chips = named.map((s) => {
      const ic = (SECTIONS[s.kind] && SECTIONS[s.kind].icon) || '🔹';
      return `<span class="lc-map-chip k-${s.kind}"><span class="c-ic" aria-hidden="true">${ic}</span>${inline(
        String(s.title).replace(/^\d+\s*[-.)]\s*/, '')
      )}</span>`;
    });

    const map =
      chips.length >= 2
        ? `<nav class="lc-map" aria-label="خريطة الدرس"><span class="lc-map-t">🧭 خريطة الدرس</span><div class="lc-map-items">${chips.join(
            '<span class="lc-map-arrow" aria-hidden="true">←</span>'
          )}</div></nav>`
        : '';

    const html = secs
      .map((s) => {
        const inner = s.nodes.map((n) => renderNode(n, s.kind)).join('');
        if (!inner.trim()) return '';
        if (!s.title) return `<div class="lc-intro">${inner}</div>`;
        const ic = (SECTIONS[s.kind] && SECTIONS[s.kind].icon) || '🔹';
        const cls = s.kind === 'plain' ? 'lc-sec' : `lc-sec lc-${s.kind}`;
        return `<section class="${cls}"><h3 class="lc-h"><span class="lc-ic" aria-hidden="true">${ic}</span>${inline(
          s.title
        )}</h3><div class="lc-body">${inner}</div></section>`;
      })
      .join('');

    if (!html.trim()) return '<p class="muted">لا يوجد نص لهذا الدرس بعد.</p>';
    return `<div class="lc">${map}${html}</div>`;
  }

  const api = { render, renderDiagram, tokenize, sectionKind, inline, esc };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LessonContent = api;
})(typeof window !== 'undefined' ? window : globalThis);
