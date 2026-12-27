'use strict';
// طباعة دروس محددة للمراجعة البشرية
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, 'content');
const picks = (process.env.PICK || 't1-nagd-1.json:0:1').split(',');
for (const p of picks) {
  const [file, unitIdx, lessonIdx] = p.split(':');
  const d = JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8'));
  const l = d.units[Number(unitIdx)].lessons[Number(lessonIdx)];
  console.log(`\n══════ ${d.subject.name} › ${l.title} (${l.content.length} حرف) ══════\n${l.content}`);
  console.log('\n--- أسئلة الدرس ---');
  for (const q of l.quiz.questions) {
    console.log(`- [${q.type}] ${q.text}`);
    if (q.options) console.log('   ' + q.options.map((o, i) => `${'أبجد'[i] || i}) ${o}${i === q.answer ? '✓' : ''}`).join(' | '));
    else console.log('   إجابة: ' + q.answer);
    console.log('   شرح: ' + q.explanation);
  }
}
