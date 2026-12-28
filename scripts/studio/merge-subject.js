'use strict';
/*
 * دمج عام لمحتوى مُذاكِر: node scripts/studio/merge-subject.js <config.json>
 * config: { "out": "<canonical path>", "dir": "<scratch dir>", "subject": {...},
 *           "units": ["unit1.json", ...], "monthly": ["monthly1.json", ...], "final": "final.json" }
 * كل ملف وحدة: {unit:{title,description,lessons[]}, review:{...}} — وملف الاختبار: {exam:{...}}
 * يفرض قاعدة المعاينة المجانية (الدرس الأول فقط) ويشغّل بوابة التحقق قبل الكتابة.
 */
const fs = require('fs');
const path = require('path');
const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const dir = cfg.dir && cfg.dir !== '.' ? path.resolve(path.dirname(process.argv[2]), cfg.dir) : path.dirname(process.argv[2]);
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));

const MAX_LEN = 3600, MIN_LEN = 350;
const units = cfg.units.map((f) => read(f));
const monthly = (cfg.monthly || []).map((f) => read(f).exam);
const finalExam = cfg.final ? read(cfg.final).exam : null;

const out = {
  subject: cfg.subject,
  units: units.map((u) => u.unit),
  exams: [...monthly, ...units.map((u) => u.review), ...(finalExam ? [finalExam] : [])],
};
out.units.forEach((u) => u.lessons.forEach((l) => { if (l.isFree) l.isFree = false; }));
out.units[0].lessons[0].isFree = true;

const errs = [];
const warns = [];
const seen = new Map();
let totalQ = 0;
function checkQ(list, label) {
  list.forEach((q, i) => {
    const tag = `${label}#${i + 1}`;
    totalQ++;
    if (!q.text || String(q.text).trim().length < 5) errs.push(`${tag}: نص قصير`);
    if (!['mcq', 'truefalse', 'short'].includes(q.type)) errs.push(`${tag}: نوع غير صالح ${q.type}`);
    if (!q.explanation || q.explanation.length < 5) errs.push(`${tag}: بلا شرح`);
    if (q.points !== 1) errs.push(`${tag}: points يجب أن تكون 1`);
    if (q.type === 'mcq') {
      if (!Array.isArray(q.options) || q.options.length !== 4) errs.push(`${tag}: خيارات (${(q.options || []).length})`);
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= (q.options || []).length) errs.push(`${tag}: فهرس ${q.answer}`);
      if (new Set(q.options).size !== q.options.length) errs.push(`${tag}: خيارات مكررة`);
    }
    if (q.type === 'truefalse' && typeof q.answer !== 'boolean') errs.push(`${tag}: answer ليس bool`);
    if (q.type === 'short' && (!q.answer || typeof q.answer !== 'string' || !q.answer.trim())) errs.push(`${tag}: إجابة قصيرة فارغة`);
    if (/\\\(|\$\$|\\frac/.test(String(q.text) + JSON.stringify(q.options || []))) errs.push(`${tag}: LaTeX`);
    const key = String(q.text).replace(/\s+/g, ' ').trim();
    if (!seen.has(key)) seen.set(key, []);
    seen.get(key).push(tag);
  });
}
const counts = {};
out.units.forEach((u) => {
  if (!u.lessons || !u.lessons.length) errs.push(`وحدة بلا دروس: ${u.title}`);
  let uq = 0;
  u.lessons.forEach((l) => {
    if (!l.content || l.content.length < MIN_LEN) errs.push(`ملخص قصير: ${l.title} (${(l.content || '').length})`);
    if (l.content.length > MAX_LEN) errs.push(`ملخص طويل: ${l.title} (${l.content.length})`);
    if (/\\\(|\$\$|\\frac/.test(l.content)) errs.push(`LaTeX في: ${l.title}`);
    if (l.content && !/^#\s/.test(l.content.trim())) errs.push(`العنوان (#) مفقود في: ${l.title}`);
    if (l.content && !/##\s*مخطط الدرس/.test(l.content)) warns.push(`بلا مخطط: ${l.title}`);
    else if (l.content && !/```diagram[\s\S]*?```/.test(l.content)) errs.push(`كتلة diagram ناقصة: ${l.title}`);
    if (l.content && !/##\s*أمثلة مشروحة/.test(l.content)) warns.push(`بلا أمثلة مشروحة: ${l.title}`);
    const qs = (l.quiz && l.quiz.questions) || [];
    if (qs.length !== 4) errs.push(`أسئلة درس ${l.title} = ${qs.length}`);
    uq += qs.length;
    checkQ(qs, `درس:${l.title}`);
  });
  counts[u.title] = { lessons: u.lessons.length, questions: uq };
});
out.exams.forEach((e) => {
  if (!e.category) errs.push(`بلا تصنيف: ${e.title}`);
  if (e.category === 'monthly' && e.questions.length !== 20) errs.push(`شهري ${e.title}: ${e.questions.length}`);
  if (e.category === 'final' && e.questions.length !== 40) errs.push(`نهائي ${e.title}: ${e.questions.length}`);
  if (e.category === 'review' && e.questions.length < 10) errs.push(`مراجعة ${e.title}: ${e.questions.length}`);
  checkQ(e.questions, `اختبار:${e.title}`);
});
const dups = [...seen.entries()].filter(([, v]) => v.length > 1);
if (dups.length) console.log('تحذير — أسئلة بنص مكرر:\n' + dups.map(([k, v]) => `  ${v.join(', ')} «${k.slice(0, 60)}»`).join('\n'));
if (warns.length) console.log('تنبيهات (' + warns.length + '):\n' + warns.slice(0, 20).map((w) => '  - ' + w).join('\n'));

if (errs.length) {
  console.log('أخطاء:', errs.length);
  errs.slice(0, 60).forEach((e) => console.log(' -', e));
  process.exit(1);
}
fs.writeFileSync(cfg.out, JSON.stringify(out, null, 1));
console.log('OK —', cfg.subject.name, '| units', out.units.length, '| lessons', out.units.reduce((a, u) => a + u.lessons.length, 0), '| exams', out.exams.length, '| questions', totalQ);
console.log(JSON.stringify(counts, null, 1));
console.log(out.exams.map((e) => `${e.category}: ${e.title} (${e.questions.length})`).join('\n'));
