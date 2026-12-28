'use strict';
/*
 * يجمّع ملفات دروس صغيرة (مجلد spool) إلى unitN.json / monthlyN.json / final.json
 *   node scripts/studio/assemble.js <workdir>
 *
 * البنية المتوقعة في مجلد عمل الوكيل:
 *   spool/u1/_unit.json      { "title": "...", "description": "..." }
 *   spool/u1/d01.json …      { "title","content","quiz":{...} }  (درج الواحد درس)  ← تُرتَّب أبجديًا
 *   spool/u1/_review.json    { "title","category":"review",... }  (اختياري)
 *   spool/monthly1.json      { "exam": {…} }
 *   spool/final.json         { "exam": {…} }
 */
const fs = require('fs');
const path = require('path');
const dir = process.argv[2];
if (!dir) { console.error('الاستخدام: node scripts/studio/assemble.js <workdir>'); process.exit(1); }
const spool = path.join(dir, 'spool');
if (!fs.existsSync(spool)) { console.error('لا يوجد مجلد spool في: ' + dir); process.exit(1); }

const readJ = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const errs = [];
let units = 0, lessons = 0, exams = 0;

const uDirs = fs.readdirSync(spool).filter((x) => /^u\d+$/.test(x)).sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
for (const ud of uDirs) {
  const n = Number(ud.slice(1));
  const p = path.join(spool, ud);
  const metaFile = path.join(p, '_unit.json');
  if (!fs.existsSync(metaFile)) { errs.push(`spool/${ud}: لا يوجد _unit.json`); continue; }
  const meta = readJ(metaFile);
  const dfiles = fs.readdirSync(p).filter((f) => /^d\d+\.json$/.test(f)).sort();
  if (!dfiles.length) { errs.push(`spool/${ud}: لا توجد دروس d01.json…`); continue; }
  const ls = [];
  for (const f of dfiles) {
    try { ls.push(readJ(path.join(p, f))); } catch (e) { errs.push(`spool/${ud}/${f}: JSON غير صالح (${e.message})`); }
  }
  const unit = { title: meta.title || '', description: meta.description || '', lessons: ls };
  const out = { unit };
  const revFile = path.join(p, '_review.json');
  if (fs.existsSync(revFile)) {
    try { out.review = readJ(revFile); } catch (e) { errs.push(`spool/${ud}/_review.json: JSON غير صالح`); }
  } else errs.push(`spool/${ud}: لا يوجد _review.json`);
  if (errs.length && errs.some((e) => e.includes(`spool/${ud}/`) || e.includes(`spool/${ud}:`))) {
    // نكمل التجميع لكن نبلّغ
  }
  fs.writeFileSync(path.join(dir, `unit${n}.json`), JSON.stringify(out, null, 1));
  units++; lessons += ls.length;
}

for (const f of fs.readdirSync(spool)) {
  if (/^monthly\d+\.json$/.test(f)) { fs.copyFileSync(path.join(spool, f), path.join(dir, f)); exams++; }
  if (f === 'final.json') { fs.copyFileSync(path.join(spool, f), path.join(dir, f)); exams++; }
}

console.log(JSON.stringify({ units, lessons, examFiles: exams, errors: errs }, null, 1));
if (errs.length) process.exit(1);
