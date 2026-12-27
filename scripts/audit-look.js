'use strict';
const fs = require('node:fs');
const eng = JSON.parse(fs.readFileSync(__dirname + '/content/t1-eng-1.json', 'utf8'));
for (const u of eng.units.filter((x) => /الحادية|الثانية عشرة/.test(x.title))) {
  console.log('UNIT:', u.title, '| desc:', u.description);
  for (const l of u.lessons) console.log('  -', l.title, '| quiz:', l.quiz && l.quiz.title);
}
const q = JSON.parse(fs.readFileSync(__dirname + '/content/t1-quran-1.json', 'utf8'));
console.log('\nQURAN U1:');
for (const l of q.units[0].lessons) console.log('  -', l.title, '| quiz:', l.quiz && l.quiz.title);
console.log('reviews uwla:', q.exams.filter((e) => e.category === 'review').slice(0, 2).map((e) => e.title));
// مسافة قبل ترقيم في القرآن: أمثلة دقيقة
for (const u of q.units) for (const l of u.lessons) {
  const m = String(l.content).match(/.[ً-ٰٟ]* [،؛؟!.:]/);
  if (m) { const i = l.content.indexOf(m[0]); console.log('sp:', l.title, '::', l.content.slice(Math.max(0, i - 40), i + 40).replace(/\n/g, ' ')); break; }
}
