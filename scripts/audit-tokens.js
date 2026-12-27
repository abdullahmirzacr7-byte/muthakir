'use strict';
// مطابقة كلمات محددة بحدود صحيحة (مسافة/ترقيم/بداية/نهاية) وطباعة السياق
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, 'content');
const TOKENS = (process.env.TOKENS || 'الان,شئ,فى,اللذي,اللتي').split(',').map((t) => t.trim()).filter(Boolean);
const B = '[\\s،؛:()\\[\\]«»"\'.,!?؟\\-–—]';
const rx = new RegExp(`(^|${B})(${TOKENS.join('|')})($|${B})`, 'g');

let total = 0;
for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  const scan = (where, s) => {
    if (typeof s !== 'string') return;
    rx.lastIndex = 0;
    let m;
    while ((m = rx.exec(s))) {
      total++;
      console.log(`\n■ ${d.subject.name} › ${where} :: «${m[2]}»\n  …${s.slice(Math.max(0, m.index + (m[1] ? 1 : 0) - 50), m.index + (m[1] ? 1 : 0) + 50).replace(/\n/g, ' ⏎ ')}…`);
      rx.lastIndex = m.index + m[0].length - 1;
    }
  };
  for (const u of d.units) for (const l of u.lessons) {
    scan(`${l.title} [محتوى]`, l.content);
    for (const q of (l.quiz && l.quiz.questions) || []) {
      scan(`${l.title} [س]`, q.text); scan(`${l.title} [ش]`, q.explanation);
      for (const o of q.options || []) scan(`${l.title} [خ]`, o);
      scan(`${l.title} [إ]`, q.answer);
    }
  }
  for (const e of d.exams) for (const q of e.questions) {
    scan(`${e.title} [س]`, q.text); scan(`${e.title} [ش]`, q.explanation);
    for (const o of q.options || []) scan(`${e.title} [خ]`, o);
    scan(`${e.title} [إ]`, q.answer);
  }
}
console.log(`\nالإجمالي: ${total}`);
