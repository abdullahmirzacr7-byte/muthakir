'use strict';
// يطبع الأسئلة التي رفع عنها التدقيق «احتمال إجابة خاطئة» مع نصها الكامل
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, 'content');
const words = (t) => String(t || '').toLowerCase().replace(/[\p{P}\p{S}]/gu, ' ').split(/\s+/).filter((w) => w.length >= 2);

for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  const questions = [];
  for (const u of d.units) for (const l of u.lessons) for (const q of (l.quiz && l.quiz.questions) || []) questions.push([l.title, q]);
  for (const e of d.exams) for (const q of e.questions) questions.push([e.title, q]);
  for (const [where, q] of questions) {
    if (q.type !== 'mcq' || !Array.isArray(q.options)) continue;
    const exp = words(q.explanation);
    const common = (opt) => { const ws = words(opt); return ws.length ? ws.filter((w) => exp.includes(w)).length / ws.length : 0; };
    const scores = q.options.map(common);
    const correctScore = scores[q.answer];
    const best = scores.indexOf(Math.max(...scores));
    if (correctScore === 0 && scores.some((x) => x >= 0.5)) {
      console.log(`\n■ ${d.subject.name} › ${where}`);
      console.log('  س:', q.text);
      console.log('  الخيارات:', q.options.map((o, i) => `${i}) ${o}${i === q.answer ? ' ✓' : ''}`).join(' | '));
      console.log('  الشرح:', q.explanation);
    }
  }
}
