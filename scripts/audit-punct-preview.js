'use strict';
// معاينة مواضع «مسافة قبل ترقيم» بدقة (تجاهل النقاط الثلاث في النهاية)
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, 'content');
const rx = /[\u0600-\u06FF0-9] +([،؛؟!])|([^\s.]) +([.:])(?!\.)/g;
let shown = 0;
for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  const scan = (where, s) => {
    if (typeof s !== 'string') return;
    rx.lastIndex = 0;
    let m;
    while ((m = rx.exec(s))) {
      if (shown++ < 30) console.log(`■ ${d.subject.name} › ${where}\n  …${s.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\n/g, ' ⏎ ')}…`);
      rx.lastIndex = m.index + m[0].length - 1;
    }
  };
  for (const u of d.units) for (const l of u.lessons) {
    scan(l.title + ' [م]', l.content);
    for (const q of (l.quiz && l.quiz.questions) || []) { scan(l.title + ' [س]', q.text); scan(l.title + ' [ش]', q.explanation); for (const o of q.options || []) scan(l.title + ' [خ]', o); }
  }
  for (const e of d.exams) for (const q of e.questions) { scan(e.title + ' [س]', q.text); scan(e.title + ' [ش]', q.explanation); for (const o of q.options || []) scan(e.title + ' [خ]', o); }
}
console.log('\nالمجموع المعروض:', shown);
