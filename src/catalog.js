'use strict';

/**
 * كتالوج المناهج السعودية: المراحل (12) والمواد المقترحة لكل مرحلة.
 * يُبنى تلقائيًا من فهرس كتبي عبر scripts/build-catalog.js (src/catalog.json).
 * إذا لم يوجد الملف نرجع قائمة مراحل أساسية بلا مواد.
 */

const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(__dirname, 'catalog.json');

let cache = null;

function load() {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch {
    cache = {
      stages: [
        { code: 's1', name: 'الأول الابتدائي', stage: 'ابتدائي', subjects: [] },
        { code: 's2', name: 'الثاني الابتدائي', stage: 'ابتدائي', subjects: [] },
        { code: 's3', name: 'الثالث الابتدائي', stage: 'ابتدائي', subjects: [] },
        { code: 's4', name: 'الرابع الابتدائي', stage: 'ابتدائي', subjects: [] },
        { code: 's5', name: 'الخامس الابتدائي', stage: 'ابتدائي', subjects: [] },
        { code: 's6', name: 'السادس الابتدائي', stage: 'ابتدائي', subjects: [] },
        { code: 'm1', name: 'الأول المتوسط', stage: 'متوسط', subjects: [] },
        { code: 'm2', name: 'الثاني المتوسط', stage: 'متوسط', subjects: [] },
        { code: 'm3', name: 'الثالث المتوسط', stage: 'متوسط', subjects: [] },
        { code: 't1', name: 'الأول الثانوي', stage: 'ثانوي', subjects: [] },
        { code: 't2', name: 'الثاني الثانوي', stage: 'ثانوي', subjects: [] },
        { code: 't3', name: 'الثالث الثانوي', stage: 'ثانوي', subjects: [] },
      ],
      generatedAt: null,
    };
  }
  return cache;
}

function getCatalog() {
  return load();
}

module.exports = { getCatalog };
