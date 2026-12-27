'use strict';

/**
 * تدقيق أعمق للمحتوى:
 *  - عنوان الدرس مقابل عنوان المحتوى (# ...)
 *  - كلمات عنوان الدرس موجودة في المحتوى (كشف محتوى في غير مكانه)
 *  - أسئلة «جميع ما سبق / لا شيء مما سبق» (مشكلة في الاختبارات الآلية)
 *  - تحقق رقمي: هل الرقم الصحيح في الشرح يطابق الخيار المحدد؟ (رياضيات/كيمياء/تقنية)
 *  - تشابه عالٍ بين نصوص أسئلة مختلفة
 */

const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, 'content');

const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const normDigits = (s) => String(s).replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
const numTokens = (s) => (normDigits(s).match(/\d+(?:[.,]\d+)?/g) || []).map((x) => x.replace(',', '.'));

const out = {};
const add = (name, type, where, detail) => {
  out[name] = out[name] || [];
  out[name].push({ type, where, detail });
};

const ALL = 'جميع ما سبق|كل ما سبق|كل مما يلي صحيح|جميع ما يلي|لا شيء مما سبق|لا شيء مما يلي|كل الإجابات صحيحة|كل ما ذكر';

for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  const name = d.subject.name;
  const numericSubject = /رياضيات|كيمياء|تقنية/.test(name);
  const english = /الإنجليزية/.test(name);

  for (const u of d.units) for (const l of u.lessons) {
    const c = String(l.content || '');
    const first = (c.trim().split('\n')[0] || '').replace(/^#\s*/, '').trim();
    if (first && first !== l.title) add(name, 'عنوان المحتوى ≠ عنوان الدرس', l.title, `المحتوى يبدأ بـ: ${first}`);
    // كلمات العنوان (غير العامة) موجودة في المحتوى؟
    const stop = /^(و|أو|في|من|على|إلى|عن|بين|مع|الـ|الفصل|الوحدة|الأول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|الحادية|عشرة|عشر|الدرس)$/;
    const kws = l.title.replace(/[—–:()،]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !stop.test(w));
    if (kws.length) {
      const lower = c.toLowerCase();
      const hit = kws.filter((w) => lower.includes(w.replace(/^ال/, '').toLowerCase()));
      if (!hit.length) add(name, 'كلمات العنوان غير موجودة في المحتوى', l.title, kws.slice(0, 4).join(' '));
    }
    if (c.length && !/^#\s/.test(c.trim())) add(name, 'محتوى بلا عنوان #', l.title);
  }

  const questions = [];
  for (const u of d.units) for (const l of u.lessons) for (const q of (l.quiz && l.quiz.questions) || []) questions.push([l.title, q]);
  for (const e of d.exams) for (const q of e.questions) questions.push([e.title, q]);

  for (const [where, q] of questions) {
    const tag = `${where} › ${String(q.text || '').slice(0, 45)}`;
    if (q.type === 'mcq' && Array.isArray(q.options)) {
      const allOpt = q.options.findIndex((o) => new RegExp(ALL).test(String(o)));
      if (allOpt >= 0) add(name, 'خيار «جميع/لا شيء مما سبق»', tag, `الصحيح=${q.answer}/${q.options.length} — ${q.options[allOpt]}`);
      // تحقق رقمي
      if (numericSubject) {
        const expNums = numTokens(q.explanation || '');
        if (expNums.length) {
          const matches = q.options.map((o, i) => {
            const on = numTokens(o);
            return on.length && on.every((n) => expNums.includes(n));
          });
          const idx = matches.map((m, i) => (m ? i : -1)).filter((i) => i >= 0);
          if (idx.length === 1 && idx[0] !== q.answer && numTokens(q.options[idx[0]]).length) {
            add(name, 'تحقق رقمي: الشرح يشير إلى خيار غير المحدد', tag, `الصحيح=${q.options[q.answer]} | الشرح يطابق=${q.options[idx[0]]} | الشرح: ${String(q.explanation).slice(0, 70)}`);
          }
        }
      }
    }
    if (q.type === 'truefalse' && !english) {
      const ex = String(q.explanation || '');
      // تعارض لغوي فاضح: إجابة صحيحة والشرح يبدأ بـ«خطأ» أو «غير صحيح»
      if (q.answer === true && /^(خطأ|غير صحيح|عبارة خاطئة)/.test(ex.trim())) add(name, 'تعارض صح/خطأ مع الشرح', tag, ex.slice(0, 60));
      if (q.answer === false && /^(صحيح|عبارة صحيحة)/.test(ex.trim())) add(name, 'تعارض صح/خطأ مع الشرح', tag, ex.slice(0, 60));
    }
  }

  // تشابه عالٍ بين نصوص أسئلة مختلفة داخل المادة
  const norm = (t) => String(t || '').toLowerCase().replace(/[\p{P}\p{S}]/gu, ' ').split(/\s+/).filter(Boolean);
  const seen = [];
  for (const [where, q] of questions) {
    const w = new Set(norm(q.text));
    if (w.size < 5) continue;
    for (const [w2, where2, t2] of seen.slice(-400)) {
      let inter = 0;
      for (const x of w) if (w2.has(x)) inter++;
      const jac = inter / (w.size + w2.size - inter);
      if (jac > 0.82) add(name, 'تشابه عالٍ بين سؤالين', `${where} ↔ ${where2}`, `${String(q.text).slice(0, 50)} ↔ ${String(t2).slice(0, 50)}`);
    }
    seen.push([w, where, q.text]);
  }
}

let total = 0;
for (const [name, list] of Object.entries(out)) {
  const byType = {};
  for (const it of list) byType[it.type] = (byType[it.type] || 0) + 1;
  console.log(`\n■ ${name}: ${list.length}`);
  for (const [t, n] of Object.entries(byType).sort((a, b) => b[1] - a[1])) console.log(`   - ${t}: ${n}`);
  total += list.length;
}
console.log('\nالإجمالي:', total);

const first = Number(process.env.SHOW || 0);
if (first) {
  for (const [name, list] of Object.entries(out)) {
    for (const it of list.filter((x) => !process.env.ONLY || x.type.includes(process.env.ONLY)).slice(0, first)) {
      console.log(`\n[${it.type}] ${name} › ${it.where}\n   ${it.detail}`);
    }
  }
}
