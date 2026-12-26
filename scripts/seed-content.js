#!/usr/bin/env node
'use strict';

/**
 * استيراد محتوى تعليمي (JSON) إلى قاعدة البيانات عبر الطرفية.
 *   node scripts/seed-content.js scripts/content/t1-math-1-1.json [--keep]
 * (نفس المنطق متاح من لوحة المدير: POST /api/admin/content/import)
 */

const fs = require('node:fs');
require('../src/config').loadEnv();
const db = require('../src/db');
const { importContent } = require('../src/content-import');

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const KEEP = args.includes('--keep');

(async () => {
  if (!file) {
    console.error('الاستخدام: node scripts/seed-content.js <content.json> [--keep]');
    process.exit(1);
  }
  const content = JSON.parse(fs.readFileSync(file, 'utf8'));
  await db.initDb();
  try {
    const r = await importContent(content, { keep: KEEP });
    console.log(`✔ ${r.subject} (id=${r.subjectId}) — وحدات ${r.units} · دروس ${r.lessons} · اختبارات ${r.quizzes} · أسئلة ${r.questions}`);
    if (r.errors.length) {
      console.log(`⚠ أسئلة مرفوضة (${r.errors.length}):`);
      for (const e of r.errors.slice(0, 15)) console.log('  -', e);
    }
  } finally {
    await db.close();
  }
})().catch((err) => {
  console.error('✖ فشل الاستيراد:', err.message);
  process.exit(1);
});
