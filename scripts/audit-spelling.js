'use strict';
// فحص إملائي موجّه: أنماط أخطاء شائعة + كلمات مكررة حقيقية + ملاحظات أخرى
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, 'content');

const TYPOS = [
  [/انشاء\s*الله/g, 'إن شاء الله'],
  [/إنشاء\s+الله/g, 'إن شاء الله'],
  [/لاكن/g, 'لكن'],
  [/هاذا/g, 'هذا'],
  [/هاذه/g, 'هذه'],
  [/اللذي|اللذين|اللتي/g, 'الذي/الذين/التي'],
  [/(?:^|\s)الي(?=\s)/g, ' إلى '],
  [/شئ(?=\s|$|\.)/g, 'شيء'],
  [/مسئول/g, 'مسؤول'],
  [/مسؤل/g, 'مسؤول'],
  [/رئس(?=\s)/g, 'رئيس'],
  [/الان(?=\s|$|\.)/g, 'الآن'],
  [/بأذن\s+الله/g, 'بإذن الله'],
  [/أن\s+شاء\s+الله/g, 'إن شاء الله'],
  [/تجرية/g, 'تجربة'],
  [/معلوملت/g, 'معلومات'],
  [/الطالب\s+ان(?=\s)/g, 'الطالب أن'],
  [/فى(?=\s)/g, 'في'],
  [/على\s+الرغم\s+من\s+أنه/g, 'على الرغم من أنه'],
  [/%(?=\S)/g, '% '],
];
const stats = {};
const samples = {};
const note = (k, where, txt) => { stats[k] = (stats[k] || 0) + 1; (samples[k] = samples[k] || []).length < 6 && samples[k].push(`${where}: ${txt}`); };

for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  const name = d.subject.name;
  const texts = [];
  for (const u of d.units) for (const l of u.lessons) {
    texts.push([`${name} › ${l.title} [محتوى]`, l.content]);
    for (const q of (l.quiz && l.quiz.questions) || []) {
      texts.push([`${name} › ${l.title} [سؤال]`, q.text]);
      texts.push([`${name} › ${l.title} [شرح]`, q.explanation]);
      if (Array.isArray(q.options)) for (const o of q.options) texts.push([`${name} › ${l.title} [خيار]`, o]);
    }
  }
  for (const e of d.exams) for (const q of e.questions) {
    texts.push([`${name} › ${e.title} [سؤال]`, q.text]);
    texts.push([`${name} › ${e.title} [شرح]`, q.explanation]);
    if (Array.isArray(q.options)) for (const o of q.options) texts.push([`${name} › ${e.title} [خيار]`, o]);
  }
  for (const [where, s] of texts) {
    const t = String(s || '');
    if (!t) continue;
    for (const [re, label] of TYPOS) {
      const m = t.match(re);
      if (m) note(`نمط: ${label}`, where, m[0].trim().slice(0, 30));
    }
    const dm = t.match(/(?:^|[\s\n])([\u0621-\u064A]{2,})[ \t]+(\1)(?=[\s\n.,،؛:!؟]|$)/);
    if (dm) note('كلمة عربية مكررة', where, dm[0].trim());
  }
}

console.log('=== فحص إملائي ===');
for (const [k, n] of Object.entries(stats)) {
  console.log(`${k}: ${n}`);
  for (const s of samples[k]) console.log('   -', s);
}
if (!Object.keys(stats).length) console.log('لا ملاحظات');
