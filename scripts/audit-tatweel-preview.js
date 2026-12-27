'use strict';
// معاينة مواضع التطويل (ـ) قبل تنظيفها
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, 'content');
let shown = 0;
for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  const scan = (where, s) => {
    if (typeof s !== 'string' || !s.includes('\u0640')) return;
    const i = s.indexOf('\u0640');
    if (shown++ < 18) console.log(`■ ${d.subject.name} › ${where}\n  …${s.slice(Math.max(0, i - 45), i + 45).replace(/\n/g, ' ⏎ ')}…`);
  };
  for (const u of d.units) for (const l of u.lessons) {
    scan(l.title, l.content);
    for (const q of (l.quiz && l.quiz.questions) || []) { scan('س', q.text); scan('ش', q.explanation); for (const o of q.options || []) scan('خ', o); }
  }
  for (const e of d.exams) for (const q of e.questions) { scan('س', q.text); scan('ش', q.explanation); for (const o of q.options || []) scan('خ', o); }
}
