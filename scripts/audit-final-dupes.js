'use strict';
// يعرض أسئلة الاختبار النهائي المكررة حرفيًا مع أسئلة الدروس/الشهري
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, 'content');
const key = (t) => String(t || '').toLowerCase().replace(/[\p{P}\p{S}]/gu, ' ').replace(/\s+/g, ' ').trim();

for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  const other = new Map();
  for (const u of d.units) for (const l of u.lessons) for (const q of (l.quiz && l.quiz.questions) || []) other.set(key(q.text), `درس: ${l.title}`);
  for (const e of d.exams.filter((x) => x.category !== 'final')) for (const q of e.questions) other.set(key(q.text), `${e.category}: ${e.title}`);
  const fin = d.exams.find((e) => e.category === 'final');
  if (!fin) continue;
  fin.questions.forEach((q, i) => {
    const k = key(q.text);
    if (!other.has(k)) return;
    console.log(`\n■ ${d.subject.name} — نهائي س${i + 1} (مكرر من ${other.get(k)})`);
    console.log('  ' + q.type + ' | ' + q.text);
    if (q.options) console.log('  خيارات: ' + q.options.map((o, j) => `${j}) ${o}${j === q.answer ? ' ✓' : ''}`).join(' | '));
    else console.log('  إجابة: ' + JSON.stringify(q.answer));
    console.log('  شرح: ' + q.explanation);
  });
}
