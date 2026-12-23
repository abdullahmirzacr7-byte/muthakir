'use strict';

/**
 * تحميل متغيرات البيئة من ملف .env في جذر المشروع (بدون أي مكتبات إضافية).
 * المتغيرات الموجودة مسبقًا في process.env لها الأولوية.
 */

const fs = require('node:fs');
const path = require('node:path');

let loaded = false;

function loadEnv() {
  if (loaded) return;
  loaded = true;
  const file = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}

module.exports = { loadEnv };
