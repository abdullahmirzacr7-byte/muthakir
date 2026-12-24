'use strict';

/** إعدادات المنصة المحفوظة في جدول settings (قيم نصية). */

const db = require('./db');

async function getSetting(key) {
  const row = await db.get('SELECT value FROM settings WHERE key = ?', [key]);
  return row ? row.value : '';
}

async function setSetting(key, value) {
  if (value === '' || value == null) {
    await db.run('DELETE FROM settings WHERE key = ?', [key]);
  } else {
    await db.run(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [key, String(value)]
    );
  }
}

/** قراءة كل الإعدادات مرة واحدة (لتقليل الاستعلامات) */
async function readSettings() {
  const rows = await db.all('SELECT key, value FROM settings');
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

module.exports = { getSetting, setSetting, readSettings };
