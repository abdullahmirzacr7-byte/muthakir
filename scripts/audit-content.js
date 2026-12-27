'use strict';

/**
 * تدقيق آلي لمحتوى المواد: النصوص، الحروف، الخيارات، الإجابات، الشروح، التكرار.
 *   node scripts/audit-content.js            # تقرير مختصر
 *   node scripts/audit-content.js --full     # كل الملاحظات
 *   node scripts/audit-content.js --fix      # إصلاحات آمنة (مسافات/تطويل) ثم حفظ الملفات
 */

const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, 'content');
const FULL = process.argv.includes('--full');
const FIX = process.argv.includes('--fix');

const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).sort();

const ALLOWED_EXTRA = new Set(' \t\n\r.,;:!?؟،؛…-–—()[]{}«»"\'/\\|+=%*#_@&<>~^°±×÷≈≠≤≥√∞∑∫←→↑↓•·٠١٢٣٤٥٦٧٨٩0123456789'.split(''));
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LATIN = /[A-Za-z]/;

const issues = [];
const add = (type, where, detail, text) => issues.push({ type, where, detail, text: String(text || '').slice(0, 160) });

function checkText(text, where, opts = {}) {
  const s = String(text ?? '');
  if (!s.trim()) return;
  if (/[ \t]{2,}/.test(s)) add('مسافات مزدوجة', where, '', s);
  if (/[\u0621-\u064A]\u0640+[\u0621-\u064A]/.test(s)) add('تطويل داخل الكلمة', where, '', s);
  if (/\uFFFD|□/.test(s)) add('رمز تالف', where, '', s);
  if (/ [،؛؟!.:]/.test(s)) add('مسافة قبل ترقيم', where, '', s);
  if (/[،؛؟!]\./.test(s)) add('ترقيم مزدوج', where, '', s);
  if (/\S[،؛]\S/.test(s)) add('بلا مسافة بعد فاصلة', where, '', s);
  const dm = s.match(/(?:^|[\s\n])([^\s*#|]+)[ \t]+\1(?=[\s\n.,،؛:!؟]|$)/);
  if (dm) add('كلمة مكررة', where, `«${dm[1]}»`, s);
  if (/\sال\s/.test(s)) add('«ال» منفصلة', where, '', s);
  if (/[\u0660-\u0669]/.test(s) && /[0-9]/.test(s)) add('أرقام عربية وهندية مختلطة', where, '', s);
  const open = (s.match(/\(/g) || []).length, close = (s.match(/\)/g) || []).length;
  if (open !== close) add('أقواس غير متوازنة', where, `${open}/${close}`, s);
  if (open === 0 && close === 0) {
    const bo = (s.match(/\[/g) || []).length, bc = (s.match(/\]/g) || []).length;
    if (bo !== bc) add('أقواس مربعة غير متوازنة', where, `${bo}/${bc}`, s);
  }
  // حروف غريبة
  for (const ch of s) {
    if (ARABIC.test(ch) || LATIN.test(ch) || ALLOWED_EXTRA.has(ch) || /[\p{P}\p{S}\p{N}]/u.test(ch)) continue;
    add('حرف غريب', where, `U+${ch.codePointAt(0).toString(16).toUpperCase()}`, s);
    break;
  }
  // لاتيني وسط كلمة عربية (مثل: الLife) — نتجاهل الترقيم العربي في نهايات الكلمات اللاتينية
  const mixed = s.match(/[\u0621-\u064A][A-Za-z]{2,}|[A-Za-z]{2,}[\u0621-\u064A]/);
  if (mixed && !opts.english) add('اختلاط لاتيني بحرف عربي', where, mixed[0], s);
}

function safeFix(text) {
  return String(text ?? '')
    .replace(/\u0640/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([،؛؟!.:])/g, '$1')
    .replace(/([،؛])(?=\S)/g, '$1 ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n');
}

function words(t) {
  return String(t || '').toLowerCase().replace(/[\p{P}\p{S}]/gu, ' ').split(/\s+/).filter((w) => w.length >= 2);
}

function checkQuestion(q, where, opts) {
  const tag = `${where} — ${String(q.text || '').slice(0, 50)}`;
  if (!['mcq', 'truefalse', 'short'].includes(q.type)) add('نوع سؤال غير صالح', tag, q.type);
  checkText(q.text, tag + ' [نص]', opts);
  if (!q.explanation || String(q.explanation).trim().length < 5) add('بلا شرح', tag);
  else checkText(q.explanation, tag + ' [شرح]', opts);
  if (q.points !== undefined && q.points !== 1) add('نقاط غير 1', tag, String(q.points));

  if (q.type === 'mcq') {
    const opts4 = Array.isArray(q.options) ? q.options : [];
    if (opts4.length !== 4) add('خيارات ليست 4', tag, String(opts4.length));
    opts4.forEach((o, i) => checkText(o, `${tag} [خيار ${i + 1}]`, opts));
    const norm = opts4.map((o) => String(o).trim().toLowerCase());
    if (new Set(norm).size !== norm.length) add('خيارات مكررة', tag);
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= opts4.length) add('فهرس إجابة غير صالح', tag, String(q.answer));
    else {
      // هل يذكر الشرح الخيار الصحيح؟ وهل يشير إلى خيار آخر بقوة؟
      const exp = words(q.explanation);
      const common = (opt) => {
        const ws = words(opt);
        return ws.length ? ws.filter((w) => exp.includes(w)).length / ws.length : 0;
      };
      const scores = opts4.map(common);
      const correctScore = scores[q.answer];
      const best = scores.indexOf(Math.max(...scores));
      if (correctScore === 0 && scores.some((x) => x >= 0.5)) add('احتمال إجابة خاطئة (الشرح يطابق خيارًا آخر)', tag, `الصحيح=${opts4[q.answer]} | الأقرب=${opts4[best]}`);
    }
  }
  if (q.type === 'truefalse') {
    if (typeof q.answer !== 'boolean') add('صح/خطأ بلا boolean', tag, String(q.answer));
  }
  if (q.type === 'short') {
    const alts = String(q.answer || '').split('|').map((x) => x.trim()).filter(Boolean);
    if (!alts.length) add('إجابة قصيرة فارغة', tag);
    if (new Set(alts.map((x) => x.toLowerCase())).size !== alts.length) add('بدائل مكررة', tag, q.answer);
    alts.forEach((a) => checkText(a, tag + ' [بديل]', opts));
  }
}

const report = {};
let totalIssues = 0;
let fixedCount = 0;

for (const file of files) {
  const filePath = path.join(DIR, file);
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const subjectName = data.subject.name;
  const english = /English|الإنجليزية|الانجليزية/.test(subjectName);
  const opts = { english };
  const start = issues.length;

  if (FIX) {
    for (const u of data.units) for (const l of u.lessons) {
      const n = safeFix(l.content);
      if (n !== l.content) { l.content = n; fixedCount++; }
      for (const q of (l.quiz && l.quiz.questions) || []) {
        for (const k of ['text', 'explanation']) if (typeof q[k] === 'string') { const v = safeFix(q[k]); if (v !== q[k]) { q[k] = v; fixedCount++; } }
        if (Array.isArray(q.options)) q.options = q.options.map((o) => { const v = safeFix(o); if (v !== o) fixedCount++; return v; });
      }
    }
    for (const e of data.exams) for (const q of e.questions) {
      for (const k of ['text', 'explanation']) if (typeof q[k] === 'string') { const v = safeFix(q[k]); if (v !== q[k]) { q[k] = v; fixedCount++; } }
      if (Array.isArray(q.options)) q.options = q.options.map((o) => { const v = safeFix(o); if (v !== o) fixedCount++; return v; });
    }
  }

  checkText(data.subject.description || '', `${subjectName} [وصف المادة]`, opts);
  const lessonTitles = new Map();
  const allQuestions = new Map();
  let lessonQ = 0, examQ = 0;

  for (const u of data.units) {
    if (!u.title) add('وحدة بلا عنوان', subjectName);
    checkText(u.title, `${subjectName} [وحدة]`, opts);
    checkText(u.description || '', `${subjectName} [وصف وحدة]`, opts);
    for (const l of u.lessons) {
      const ltag = `${subjectName} › ${l.title}`;
      if (lessonTitles.has(l.title)) add('عنوان درس مكرر', ltag);
      lessonTitles.set(l.title, 1);
      checkText(l.title, ltag + ' [عنوان]', opts);
      const c = String(l.content || '');
      if (c.length < 300) add('ملخص قصير جدًا', ltag, String(c.length));
      if (c.length > 2000) add('ملخص طويل جدًا', ltag, String(c.length));
      checkText(c, ltag + ' [محتوى]', opts);
      if (!/^#\s/.test(c.trim())) add('لا يبدأ بعنوان #', ltag);
      const lines = c.split('\n');
      const pipes = lines.filter((x) => /^\s*\|.*\|\s*$/.test(x)).length;
      if (pipes === 1) add('جدول بسطر واحد', ltag);
      const qs = (l.quiz && l.quiz.questions) || [];
      if (qs.length !== 4) add('عدد أسئلة الدرس ≠ 4', ltag, String(qs.length));
      lessonQ += qs.length;
      qs.forEach((q, i) => {
        checkQuestion(q, `${ltag} › س${i + 1}`, opts);
        allQuestions.set(String(q.text).trim(), (allQuestions.get(String(q.text).trim()) || 0) + 1);
      });
    }
  }

  for (const e of data.exams) {
    const etag = `${subjectName} › ${e.title || 'اختبار'}`;
    checkText(e.title, etag + ' [عنوان]', opts);
    const cat = e.category;
    const need = cat === 'monthly' ? 20 : cat === 'final' ? 40 : cat === 'review' ? null : null;
    if (need && e.questions.length !== need) add(`عدد أسئلة ${cat} غير متوقع`, etag, String(e.questions.length));
    if (cat === 'review' && (e.questions.length < 10 || e.questions.length > 15)) add('عدد أسئلة المراجعة', etag, String(e.questions.length));
    e.questions.forEach((q, i) => checkQuestion(q, `${etag} › س${i + 1}`, opts));
    examQ += e.questions.length;
  }

  // تكرار نص السؤال داخل الملف
  const dupGroups = [...allQuestions.entries()].filter(([, n]) => n > 1);
  if (dupGroups.length) add('أسئلة مكررة النص', subjectName, `${dupGroups.length} — مثل: ${dupGroups[0][0].slice(0, 60)}`);

  const mine = issues.slice(start);
  const byType = {};
  for (const it of mine) byType[it.type] = (byType[it.type] || 0) + 1;
  report[subjectName] = {
    lessons: data.units.reduce((a, u) => a + u.lessons.length, 0),
    units: data.units.length,
    exams: data.exams.length,
    questions: lessonQ + examQ,
    issues: mine.length,
    byType,
    dupQuestions: dupGroups.length,
  };
  totalIssues += mine.length;

  if (FIX && fixedCount) fs.writeFileSync(filePath, JSON.stringify(data, null, 1));
}

console.log('\n=== تدقيق المحتوى ===');
for (const [name, r] of Object.entries(report)) {
  console.log(`\n■ ${name}: ${r.units} وحدة · ${r.lessons} درس · ${r.exams} اختبار · ${r.questions} سؤال — ملاحظات: ${r.issues}${r.dupQuestions ? ` (تكرار أسئلة: ${r.dupQuestions})` : ''}`);
  for (const [t, n] of Object.entries(r.byType).sort((a, b) => b[1] - a[1])) console.log(`   - ${t}: ${n}`);
}
console.log(`\nالإجمالي: ${totalIssues} ملاحظة` + (FIX ? ` | أُصلح ${fixedCount} نص` : ''));

if (FULL || process.argv.includes('--samples')) {
  const limit = FULL ? 10000 : 4;
  const seen = {};
  console.log('\n--- عيّنات ---');
  for (const it of issues) {
    seen[it.type] = (seen[it.type] || 0) + 1;
    if (seen[it.type] > limit) continue;
    console.log(`[${it.type}] ${it.where}${it.detail ? ' :: ' + it.detail : ''}${it.text ? '\n    «' + it.text + '»' : ''}`);
  }
}
