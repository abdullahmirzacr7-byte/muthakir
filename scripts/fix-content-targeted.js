'use strict';
// إصلاحات موجهة لعناوين الدروس (توحيد التنسيق)
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, 'content');
let n = 0;

// 1) الإنجليزية: إزالة بادئة «الوحدة الحادية عشرة: / الثانية عشرة: » من عناوين الدروس
{
  const fp = path.join(DIR, 't1-eng-1.json');
  const d = JSON.parse(fs.readFileSync(fp, 'utf8'));
  for (const u of d.units) for (const l of u.lessons) {
    const nt = l.title.replace(/^الوحدة (الحادية عشرة|الثانية عشرة):\s*/u, '');
    if (nt !== l.title) { console.log(`EN: «${l.title}» → «${nt}»`); l.title = nt; n++; }
  }
  fs.writeFileSync(fp, JSON.stringify(d, null, 1));
}

// 2) القرآن: إزالة أرقام الدروس (1-1 ...) من عناوين دروس الوحدة الأولى لتوافق بقية الوحدات
{
  const fp = path.join(DIR, 't1-quran-1.json');
  const d = JSON.parse(fs.readFileSync(fp, 'utf8'));
  for (const l of d.units[0].lessons) {
    const nt = l.title.replace(/^\d+-\d+\s+/, '');
    if (nt !== l.title) { console.log(`QN: «${l.title}» → «${nt}»`); l.title = nt; n++; }
  }
  fs.writeFileSync(fp, JSON.stringify(d, null, 1));
}

// 3) توحيد فواصل بدائل الإجابة القصيرة (إضافة مسافة بعد الفاصلة العربية بين الكلمات)
for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
  const fp = path.join(DIR, f);
  const d = JSON.parse(fs.readFileSync(fp, 'utf8'));
  let changed = 0;
  const fixQ = (q) => {
    if (q.type !== 'short' || typeof q.answer !== 'string') return;
    const out = q.answer.split('|').map((alt) => alt.replace(/([\u0621-\u064A])([،؛])(?=[\u0621-\u064A])/g, '$1$2 '));
    const joined = out.join('|');
    if (joined !== q.answer) { q.answer = joined; changed++; }
  };
  for (const u of d.units) for (const l of u.lessons) for (const q of (l.quiz && l.quiz.questions) || []) fixQ(q);
  for (const e of d.exams) for (const q of e.questions) fixQ(q);
  if (changed) { fs.writeFileSync(fp, JSON.stringify(d, null, 1)); console.log(`${d.subject.name}: بدائل ${changed}`); n += changed; }
}
console.log('إجمالي التعديلات:', n);
