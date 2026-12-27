'use strict';
// يحصي كلمات يُفترض أن تحمل همزة (أ/إ/آ) وترِد بدونها — مع عيّنات
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, 'content');

const MAP = {
  'اسئلة': 'أسئلة', 'اجابة': 'إجابة', 'اجابات': 'إجابات', 'اهمية': 'أهمية', 'اسباب': 'أسباب',
  'اثناء': 'أثناء', 'اذا': 'إذا', 'الا': 'إلا', 'الي': 'إلى', 'اول': 'أول', 'اي': 'أي',
  'ايضا': 'أيضًا', 'اكثر': 'أكثر', 'اقل': 'أقل', 'اكبر': 'أكبر', 'اصغر': 'أصغر', 'اخر': 'آخر',
  'الانترنت': 'الإنترنت', 'ايميل': 'البريد الإلكتروني', 'مسؤلية': 'مسؤولية', 'انشاء': 'إنشاء',
  'اخيرا': 'أخيرًا', 'احيانا': 'أحيانًا', 'ايام': 'أيام', 'اساس': 'أساس', 'امام': 'أمام',
  'امكانية': 'إمكانية', 'اهل': 'أهل', 'انواع': 'أنواع', 'احرف': 'أحرف', 'ارقام': 'أرقام',
  'اعلى': 'أعلى', 'ادنى': 'أدنى', 'اطول': 'أطول', 'اقصر': 'أقصر', 'احسب': 'احسب',
  'اثبت': 'أثبت', 'اختبر': 'اختبر', 'اجب': 'أجب', 'اختر': 'اختر', 'اقرأ': 'اقرأ',
  'استخدم': 'استخدم', 'املأ': 'املأ', 'ارجع': 'ارجع', 'اكتب': 'اكتب', 'انظر': 'انظر',
  'افترض': 'افترض', 'او': 'أو', 'ام': 'أم', 'ان': '', 'انها': 'أنها', 'انه': 'أنه', 'انك': 'أنك',
  'اكثرها': 'أكثرها', 'اولا': 'أولًا', 'ثانيا': 'ثانيًا', 'ثالثا': 'ثالثًا',
  'احدي': 'إحدى', 'احد': 'أحد', 'اثر': 'أثر', 'اثران': 'أثران', 'اسرع': 'أسرع', 'ابطأ': 'أبطأ',
  'اقوي': 'أقوى', 'اقوى': 'أقوى', 'اضعف': 'أضعف', 'اقرب': 'أقرب', 'ابعد': 'أبعد',
  'اتجاه': 'اتجاه', 'اتجاهات': 'اتجاهات', 'ارتفاع': 'ارتفاع', 'ارتفاعات': 'ارتفاعات',
  'اضلاع': 'أضلاع', 'ارجل': 'أرجل', 'اعين': 'أعين', 'اجنحة': 'أجنحة', 'ارقام': 'أرقام',
  'اثر': 'أثر', 'اسباب': 'أسباب', 'احماض': 'أحماض', 'املاح': 'أملاح', 'اكاسيد': 'أكاسيد',
  'انهيار': 'انهيار', 'اتزان': 'اتزان', 'ازاحة': 'إزاحة', 'اساسي': 'أساسي', 'اسم': '',
  'اعلاه': 'أعلاه', 'ادناه': 'أدناه', 'امامنا': 'أمامنا', 'اخطاء': 'أخطاء', 'اخطر': 'أخطر',
  'اذكر': 'اذكر', 'اخص': 'أخص', 'امل': 'أمل', 'امل': 'أمل',
};
const B = '[\\s،؛:()\\[\\]«»"\'.,!?؟\\-–—]';
const keys = Object.keys(MAP).filter((k) => MAP[k] && MAP[k] !== k);
const rx = new RegExp(`(^|${B})(${keys.join('|')})($|${B})`, 'g');

const byWord = {};
const samples = {};
let total = 0;
for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  const scan = (where, s) => {
    if (typeof s !== 'string') return;
    rx.lastIndex = 0;
    let m;
    while ((m = rx.exec(s))) {
      const w = m[2];
      total++;
      byWord[w] = (byWord[w] || 0) + 1;
      const key = `${d.subject.name}|${w}`;
      (samples[key] = samples[key] || []).length < 2 && samples[key].push(`${where}: …${s.slice(Math.max(0, m.index - 30), m.index + 40).replace(/\n/g, ' ⏎ ')}…`);
      rx.lastIndex = m.index + m[0].length - 1;
    }
  };
  for (const u of d.units) for (const l of u.lessons) {
    scan(`${l.title}`, l.content);
    for (const q of (l.quiz && l.quiz.questions) || []) {
      scan(`${l.title} س`, q.text); scan(`${l.title} ش`, q.explanation);
      for (const o of q.options || []) scan(`${l.title} خ`, o);
    }
  }
  for (const e of d.exams) for (const q of e.questions) {
    scan(`${e.title} س`, q.text); scan(`${e.title} ش`, q.explanation);
    for (const o of q.options || []) scan(`${e.title} خ`, o);
  }
}
console.log('=== كلمات بدون همزة (مرشحة للإصلاح) ===');
for (const [w, n] of Object.entries(byWord).sort((a, b) => b[1] - a[1])) console.log(`${w} → ${MAP[w]}: ${n}`);
console.log(`\nالإجمالي: ${total}`);
if (process.env.SHOW) {
  for (const [k, arr] of Object.entries(samples)) {
    if (process.env.SHOW !== '1' && !k.includes(process.env.SHOW)) continue;
    for (const s of arr) console.log(`  ${k}: ${s}`);
  }
}
