'use strict';

/**
 * تنظيف آمن لمحتوى المواد (حروف/مسافات/قوائم البدائل):
 *   node scripts/cleanup-content.js [--dry]
 * - يزيل التطويل داخل الكلمة فقط (يبقي «بـ» و«الـ» الملتصقة كما هي)
 * - مسافات مزدوجة، مسافة قبل الترقيم، مسافة بعد الفاصلة العربية
 * - «و» الملتصقة بصيغة لاتينية → «و »
 * - إزالة تكرار بدائل الإجابة القصيرة
 * - لا يلمس نص القرآن (مادة القرآن الكريم وتفسيره) إلا للمسافات المزدوجة
 */

const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, 'content');
const DRY = process.argv.includes('--dry');

function cleanText(s, opts = {}) {
  let t = String(s ?? '');
  const before = t;
  if (!opts.quran) {
    // تطويل داخل الكلمة: حرف عربي ـ حرف عربي
    t = t.replace(/([\u0621-\u064A])\u0640+(?=[\u0621-\u064A])/g, '$1');
    t = t.replace(/(^|\s)و([A-Za-z])/g, '$1و $2');
  }
  t = t.replace(/[ \t]{2,}/g, ' ');
  t = t.replace(/([\u0600-\u06FF0-9]) +([،؛؟!])/g, '$1$2');
  t = t.replace(/([\u0621-\u064A0-9])([،؛])(?=[\u0621-\u064A0-9])/g, '$1$2 ');
  t = t.replace(/ +$/gm, '');
  t = t.replace(/\n{3,}/g, '\n\n');
  return { t, changed: t !== before };
}

function dedupeShort(ans) {
  const parts = String(ans || '').split('|').map((x) => x.trim()).filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const p of parts) {
    const k = p.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(p);
  }
  return out.join('|');
}

const report = {};
for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
  const fp = path.join(DIR, f);
  const d = JSON.parse(fs.readFileSync(fp, 'utf8'));
  const quran = /القرآن/.test(d.subject.name);
  let changes = 0;
  const apply = (o, k, opts) => {
    if (typeof o[k] !== 'string') return;
    const { t, changed } = cleanText(o[k], opts);
    if (changed) { o[k] = t; changes++; }
  };
  const doQ = (q, opts) => {
    apply(q, 'text', opts);
    apply(q, 'explanation', opts);
    if (Array.isArray(q.options)) q.options = q.options.map((o) => { const { t, changed } = cleanText(o, opts); if (changed) changes++; return t; });
    if (q.type === 'short' && typeof q.answer === 'string') {
      const nd = dedupeShort(q.answer);
      if (nd !== q.answer) { q.answer = nd; changes++; }
    }
  };
  apply(d.subject, 'description', { quran });
  for (const u of d.units) {
    apply(u, 'title', { quran }); apply(u, 'description', { quran });
    for (const l of u.lessons) {
      apply(l, 'title', { quran });
      apply(l, 'content', { quran });
      for (const q of (l.quiz && l.quiz.questions) || []) doQ(q, { quran });
    }
  }
  for (const e of d.exams) {
    apply(e, 'title', { quran });
    for (const q of e.questions) doQ(q, { quran });
  }
  report[d.subject.name] = changes;
  if (changes && !DRY) fs.writeFileSync(fp, JSON.stringify(d, null, 1));
}
console.log(DRY ? 'معاينة (بدون كتابة):' : 'تم التنظيف:');
for (const [k, v] of Object.entries(report)) console.log(` - ${k}: ${v} تغيير`);
console.log('الإجمالي:', Object.values(report).reduce((a, b) => a + b, 0));
