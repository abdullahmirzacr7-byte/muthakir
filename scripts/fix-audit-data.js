#!/usr/bin/env node
'use strict';

/**
 * fix-audit-data.js — تصحيح بيانات التدقيق محليًا (تقرير DATABASE_LOGIC_AUDIT §7 و §4.2)
 *
 *  1) توحيد قيم subjects.stage المنحرفة مع أسماء src/catalog.json
 *     (مثال موثق في التدقيق: 'أول ثانوي' → 'الأول الثانوي').
 *  2) حذف الاختبار اليتيم id=5 — بلا subject_id وبلا lesson_id وبلا أي محاولات طلاب.
 *
 * الاستخدام:
 *   node scripts/fix-audit-data.js            ← وضع المعاينة (لا كتابة، يعرض التغييرات المخططة)
 *   node scripts/fix-audit-data.js --apply    ← تنفيذ التغييرات فعليًا
 *
 * تنبيه: هذا السكربت لقاعدة SQLite المحلية فقط (data/muthakir.db).
 * يرفض العمل إذا كان DATABASE_URL مضبوطًا (حماية من لمس قاعدة الإنتاج) — لا تشغّله على أي قاعدة أخرى.
 */

const path = require('node:path');

if (process.env.DATABASE_URL) {
  console.error('✖ DATABASE_URL مضبوط — هذا السكربت لقاعدة SQLite المحلية فقط. ألغِ المتغير وأعد المحاولة.');
  process.exit(1);
}

const APPLY = process.argv.includes('--apply');
const { DatabaseSync } = require('node:sqlite');
const DB_PATH = path.join(__dirname, '..', 'data', 'muthakir.db');
const CATALOG = require('../src/catalog.json');

const db = new DatabaseSync(DB_PATH);

/** صيغ مقبولة لاسم الصف: الاسم نفسه + نسخ بلا «ال» على أي كلمة («أول ثانوي» ← «الأول الثانوي») */
function variantsOf(name) {
  const n = String(name).replace(/\s+/g, ' ').trim();
  const set = new Set([n]);
  set.add(n.split(' ').map((w) => (w.startsWith('ال') && w.length > 3 ? w.slice(2) : w)).join(' '));
  return set;
}

// خريطة: كل صيغة مقبولة → الاسم الرسمي في الكتالوج
const canonical = new Map();
for (const st of CATALOG.stages || []) {
  for (const v of variantsOf(st.name)) canonical.set(v, st.name);
}

function fixStages() {
  const rows = db.prepare('SELECT stage, COUNT(*) AS n FROM subjects GROUP BY stage').all();
  let changed = 0;
  for (const r of rows) {
    const cur = String(r.stage || '').replace(/\s+/g, ' ').trim();
    const target = canonical.get(cur);
    if (!target) {
      console.log(`  • stage="${r.stage}" (${r.n} مادة) — لا مطابقة في الكتالوج، تُركت كما هي (راجعها يدويًا).`);
      continue;
    }
    if (target !== r.stage) {
      console.log(`  • تصحيح: "${r.stage}" → "${target}" (${r.n} مادة)`);
      changed += Number(r.n);
      if (APPLY) db.prepare('UPDATE subjects SET stage = ? WHERE stage = ?').run(target, r.stage);
    }
  }
  if (!changed) console.log('  • لا توجد قيم stage منحرفة.');
  return changed;
}

function deleteOrphanQuiz() {
  const ORPHAN_ID = 5;
  const quiz = db
    .prepare('SELECT id, title, subject_id, lesson_id FROM quizzes WHERE id = ? AND subject_id IS NULL AND lesson_id IS NULL')
    .get(ORPHAN_ID);
  if (!quiz) {
    console.log('  • الاختبار id=5 غير موجود أو ليس يتيمًا (له مادة أو درس) — لا حذف.');
    return 0;
  }
  const attempts = db.prepare('SELECT COUNT(*) AS n FROM quiz_attempts WHERE quiz_id = ?').get(ORPHAN_ID).n;
  if (attempts > 0) {
    console.log(`  ✖ الاختبار id=5 عليه ${attempts} محاولة — لن يُحذف تلقائيًا. راجعه يدويًا.`);
    return 0;
  }
  const questions = db.prepare('SELECT COUNT(*) AS n FROM questions WHERE quiz_id = ?').get(ORPHAN_ID).n;
  console.log(`  • حذف الاختبار اليتيم id=5 «${quiz.title}» (${questions} سؤال، بلا محاولات)`);
  if (APPLY) {
    db.prepare('DELETE FROM questions WHERE quiz_id = ?').run(ORPHAN_ID);
    db.prepare('DELETE FROM quizzes WHERE id = ?').run(ORPHAN_ID);
  }
  return 1;
}

console.log(`قاعدة البيانات: ${DB_PATH}`);
console.log(APPLY ? 'الوضع: تنفيذ فعلي (--apply)\n' : 'الوضع: معاينة فقط (أضف --apply للتنفيذ)\n');

console.log('1) توحيد قيم stage في subjects:');
fixStages();

console.log('\n2) الاختبار اليتيم (id=5):');
deleteOrphanQuiz();

if (!APPLY) {
  console.log('\n(معاينة فقط — لم تُكتب أي بيانات. شغّل بـ --apply للتنفيذ.)');
} else {
  console.log('\n✔ تم تنفيذ التصحيحات.');
}
db.close();
