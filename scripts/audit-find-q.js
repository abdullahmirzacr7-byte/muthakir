'use strict';
// يعرض أسئلة محددة (بحث بنص) مع كل خياراتها وإجاباتها وشروحها
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, 'content');
const needle = process.env.Q || '';
for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  const show = (where, q) => {
    console.log(`\n■ ${d.subject.name} › ${where}\n  س: ${q.text}\n  نوع: ${q.type} | إجابة: ${JSON.stringify(q.answer)}`);
    if (q.options) console.log('  خيارات: ' + q.options.map((o, i) => `${i}) ${o}${i === q.answer ? ' ✓' : ''}`).join(' | '));
    console.log('  شرح: ' + q.explanation);
  };
  for (const u of d.units) for (const l of u.lessons) for (const q of (l.quiz && l.quiz.questions) || []) if (needle && String(q.text).includes(needle)) show(l.title, q);
  for (const e of d.exams) for (const q of e.questions) if (needle && String(q.text).includes(needle)) show(e.title, q);
}
