'use strict';
// (1) توحيد عنوان درس المثلثات في الرياضيات مع عنوان الدرس
// (2) عرض حالات «الخيار الصحيح أطول بكثير» لمراجعتها
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, 'content');

const mf = path.join(DIR, 't1-math-1-1.json');
const md = JSON.parse(fs.readFileSync(mf, 'utf8'));
for (const u of md.units) for (const l of u.lessons) {
  const lines = String(l.content).split('\n');
  if (lines[0] && lines[0].startsWith('# ') && lines[0] !== '# ' + l.title && lines[0].includes('المثلثات المتطابقة الضلعين')) {
    console.log('MATH heading:', lines[0], '→', '# ' + l.title);
    lines[0] = '# ' + l.title;
    l.content = lines.join('\n');
  }
}
fs.writeFileSync(mf, JSON.stringify(md, null, 1));

for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  const items = [];
  for (const u of d.units) for (const l of u.lessons) for (const q of (l.quiz && l.quiz.questions) || []) items.push([l.title, q]);
  for (const e of d.exams) for (const q of e.questions) items.push([e.title, q]);
  for (const [where, q] of items) {
    if (q.type !== 'mcq' || !Array.isArray(q.options) || q.options.length !== 4) continue;
    const lens = q.options.map((o) => String(o).length);
    const correct = lens[q.answer];
    const avg = lens.filter((_, i) => i !== q.answer).reduce((a, b) => a + b, 0) / 3;
    if (correct >= 45 && correct > avg * 2.4) {
      console.log(`\n■ ${d.subject.name} › ${where}\n  س: ${q.text}\n  ${q.options.map((o, i) => `${i}) ${o}${i === q.answer ? ' ✓' : ''}`).join('\n  ')}`);
    }
  }
}
