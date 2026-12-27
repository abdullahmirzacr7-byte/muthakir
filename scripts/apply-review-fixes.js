'use strict';

/**
 * يطبّق إصلاحات المراجعة (ملفات scratch/review/<key>.json) على ملفات المحتوى.
 *   node scripts/apply-review-fixes.js [--dry] [--max-per-file 200]
 * كل إصلاح: { where, find, replace, why }. يُطبَّق على نصوص الـ JSON بعد parse؛
 * إن لم يوجد النص يُذكر كـ «لم يوجد» (بدون فشل)، وإن تكرر يُطبَّق على الكل ويُسجَّل العدد.
 */

const fs = require('node:fs');
const path = require('node:path');

const CONTENT = path.join(__dirname, 'content');
const REVIEW = path.join(process.env.LOCALAPPDATA || '', 'hermes', 'cache', 'scratch', 'review');
const DRY = process.argv.includes('--dry');

const MAP = {
  math: 't1-math-1-1.json',
  chem: 't1-chem-1.json',
  bio: 't1-bio-1.json',
  eng: 't1-eng-1.json',
  lgtyy: 't1-lgtyy-1.json',
  nagd: 't1-nagd-1.json',
  quran: 't1-quran-1.json',
  taq: 't1-taq-1.json',
};

if (!fs.existsSync(REVIEW)) {
  console.log('لا يوجد مجلد مراجعات:', REVIEW);
  process.exit(0);
}

let grandApplied = 0, grandMissed = 0;
const allNotes = {};

for (const [key, file] of Object.entries(MAP)) {
  const rp = path.join(REVIEW, `${key}.json`);
  if (!fs.existsSync(rp)) { console.log(`- ${key}: لا ملف مراجعة`); continue; }
  const review = JSON.parse(fs.readFileSync(rp, 'utf8'));
  const fixes = Array.isArray(review.fixes) ? review.fixes : [];
  const notes = Array.isArray(review.notes) ? review.notes : [];
  if (notes.length) allNotes[key] = notes;

  const fp = path.join(CONTENT, file);
  const data = JSON.parse(fs.readFileSync(fp, 'utf8'));

  // جمع كل النصوص
  const strings = [];
  const walk = (o) => {
    if (typeof o === 'string') { strings.push(o); return; }
    if (Array.isArray(o)) { o.forEach(walk); return; }
    if (o && typeof o === 'object') Object.keys(o).forEach((k) => walk(o[k]));
  };
  walk(data);

  let applied = 0, missed = 0;
  const misses = [];
  const appliedLog = [];
  for (const fx of fixes) {
    const find = String(fx.find ?? '');
    const repl = String(fx.replace ?? '');
    if (!find || find === repl) continue;
    let hits = 0;
    for (let i = 0; i < strings.length; i++) {
      if (strings[i].includes(find)) { hits++; strings[i] = strings[i].split(find).join(repl); }
    }
    if (hits === 0) { missed++; misses.push(String(fx.where || '') + ' :: ' + find.slice(0, 70)); }
    else { applied++; appliedLog.push({ where: fx.where, find: find.slice(0, 80), replace: repl.slice(0, 80), why: fx.why, hits }); }
  }

  // إعادة كتابة النصوص في الكائن
  let idx = 0;
  const rebuild = (o) => {
    if (typeof o === 'string') return strings[idx++];
    if (Array.isArray(o)) return o.map(rebuild);
    if (o && typeof o === 'object') { const out = {}; for (const k of Object.keys(o)) out[k] = rebuild(o[k]); return out; }
    return o;
  };
  const outData = rebuild(data);

  if (applied && !DRY) fs.writeFileSync(fp, JSON.stringify(outData, null, 1));
  grandApplied += applied; grandMissed += missed;
  console.log(`\n■ ${key} (${file}): طُبّق ${applied} · لم يوجد ${missed}` + (DRY ? ' [معاينة]' : ''));
  for (const m of misses.slice(0, 10)) console.log('   ✗ ' + m);
  if (process.env.SHOW_FIXES) for (const a of appliedLog) console.log(`   ✓ ${a.why || ''}: «${a.find}» → «${a.replace}» (${a.hits})`);
}

console.log(`\nالإجمالي: طُبّق ${grandApplied} · لم يوجد ${grandMissed}`);
const noteCount = Object.values(allNotes).reduce((a, b) => a + b.length, 0);
if (noteCount) {
  console.log(`\nملاحظات المراجعين (${noteCount}):`);
  for (const [k, arr] of Object.entries(allNotes)) for (const n of arr) console.log(`   - [${k}] ${String(n).slice(0, 300)}`);
}
if (DRY && grandApplied) {
  fs.mkdirSync(path.join(__dirname, '..', 'backups'), { recursive: true });
}
