'use strict';
// يطبع سياق أنماط محددة للتحقق قبل الإصلاح
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, 'content');
const pats = (process.env.PAT || 'فى|شئ|اللتي|اللذي|الان|كلمة كلمة').split('|');
const rx = new RegExp(pats.join('|'), 'g');

function dumpAll(where, s) {
  const t = String(s || '');
  rx.lastIndex = 0;
  let m;
  while ((m = rx.exec(t))) {
    console.log(`\n■ ${where}\n  …${t.slice(Math.max(0, m.index - 55), m.index + 55).replace(/\n/g, ' ⏎ ')}…`);
  }
}

for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  for (const u of d.units) for (const l of u.lessons) {
    dumpAll(`${d.subject.name} › ${l.title} [محتوى]`, l.content);
    for (const q of (l.quiz && l.quiz.questions) || []) {
      dumpAll(`${d.subject.name} › ${l.title} [س]`, q.text);
      dumpAll(`${d.subject.name} › ${l.title} [ش]`, q.explanation);
      for (const o of q.options || []) dumpAll(`${d.subject.name} › ${l.title} [خ]`, o);
      dumpAll(`${d.subject.name} › ${l.title} [إ]`, q.answer);
    }
  }
  for (const e of d.exams) for (const q of e.questions) {
    dumpAll(`${d.subject.name} › ${e.title} [س]`, q.text);
    dumpAll(`${d.subject.name} › ${e.title} [ش]`, q.explanation);
    for (const o of q.options || []) dumpAll(`${d.subject.name} › ${e.title} [خ]`, o);
    dumpAll(`${d.subject.name} › ${e.title} [إ]`, q.answer);
  }
}
