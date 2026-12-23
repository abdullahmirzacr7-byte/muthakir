#!/usr/bin/env node
'use strict';

/**
 * أداة ترحيل البيانات: SQLite → PostgreSQL
 * -----------------------------------------
 * تنقل كل الجداول (users, sessions, codes, code_redemptions, oauth_accounts, settings)
 * مع الحفاظ على المعرّفات والعلاقات، وتكون آمنة لإعادة التشغيل (idempotent).
 *
 * الاستخدام:
 *   DATABASE_URL="postgres://..." node scripts/migrate-sqlite-to-pg.js
 *   DATABASE_URL="..." node scripts/migrate-sqlite-to-pg.js --sqlite "C:/path/to/muthakir.db"
 *   DATABASE_URL="..." node scripts/migrate-sqlite-to-pg.js --dry-run   # فحص فقط بدون كتابة
 */

require('../src/config').loadEnv();

if (!process.env.DATABASE_URL) {
  console.error('✖ يجب ضبط DATABASE_URL (رابط قاعدة PostgreSQL) أولًا.');
  process.exit(1);
}

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const root = path.join(__dirname, '..');
const args = process.argv.slice(2);
const argVal = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};
const SQLITE_PATH = argVal('--sqlite') || path.join(root, 'data', 'muthakir.db');
const DRY_RUN = args.includes('--dry-run');

if (!fs.existsSync(SQLITE_PATH)) {
  console.error(`✖ لم يُعثر على قاعدة SQLite: ${SQLITE_PATH}`);
  process.exit(1);
}

const db = require('../src/db');

/** ترتيب الإدراج يحترم المفاتيح الأجنبية */
const TABLES = [
  {
    name: 'users',
    cols: ['id', 'name', 'email', 'password_hash', 'role', 'plan', 'plan_expires_at', 'is_active', 'created_at', 'last_login_at'],
    bools: ['is_active'],
    conflict: ['email'],
    serial: true,
  },
  {
    name: 'codes',
    cols: ['id', 'code', 'plan', 'duration_days', 'max_uses', 'used_count', 'active', 'created_by', 'created_at'],
    bools: ['active'],
    conflict: ['code'],
    serial: true,
  },
  {
    name: 'sessions',
    cols: ['token_hash', 'user_id', 'created_at', 'expires_at'],
    conflict: ['token_hash'],
  },
  {
    name: 'oauth_accounts',
    cols: ['id', 'provider', 'provider_user_id', 'user_id', 'email', 'created_at'],
    conflict: ['provider', 'provider_user_id'],
    serial: true,
  },
  {
    name: 'code_redemptions',
    cols: ['id', 'code_id', 'user_id', 'redeemed_at'],
    conflict: ['code_id', 'user_id'],
    serial: true,
  },
  {
    name: 'settings',
    cols: ['key', 'value'],
    conflict: ['key'],
  },
];

async function main() {
  const src = new DatabaseSync(SQLITE_PATH, { readOnly: true });

  console.log(`المصدر (SQLite):   ${SQLITE_PATH}`);
  console.log(`الهدف (PostgreSQL): ${process.env.DATABASE_URL.replace(/:\/\/[^@]*@/, '://***@')}`);
  console.log(DRY_RUN ? 'الوضع: فحص فقط (dry-run) — بدون كتابة\n' : 'الوضع: ترحيل فعلي\n');

  await db.initDb(); // يطبّق migrations على PostgreSQL

  const client = await db.pool.connect();
  const before = {};

  try {
    await client.query('BEGIN');

    for (const t of TABLES) {
      const exists = src.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(t.name);
      if (!exists) {
        before[t.name] = 0;
        console.log(`- ${t.name}: غير موجود في SQLite (تجاوز)`);
        continue;
      }
      const srcCount = src.prepare(`SELECT COUNT(*) AS n FROM ${t.name}`).get().n;
      before[t.name] = srcCount;

      const rows = src.prepare(`SELECT ${t.cols.join(', ')} FROM ${t.name} ORDER BY rowid`).all();
      let inserted = 0;

      for (const row of rows) {
        const vals = t.cols.map((c) => {
          let v = row[c];
          if (t.bools && t.bools.includes(c)) v = !!v;
          return v === undefined ? null : v;
        });
        const placeholders = t.cols.map((_, i) => `$${i + 1}`).join(', ');
        const sql =
          `INSERT INTO ${t.name} (${t.cols.join(', ')}) VALUES (${placeholders}) ` +
          `ON CONFLICT (${t.conflict.join(', ')}) DO NOTHING`;
        const r = await client.query(sql, vals);
        inserted += r.rowCount;
      }

      console.log(`- ${t.name}: من SQLite ${srcCount} → أُدرج في PostgreSQL ${inserted}`);

      if (t.serial) {
        await client.query(
          `SELECT setval(pg_get_serial_sequence('${t.name}', 'id'),
                         COALESCE((SELECT MAX(id) FROM ${t.name}), 1),
                         (SELECT COUNT(*) FROM ${t.name}) > 0)`
        );
      }
    }

    if (DRY_RUN) await client.query('ROLLBACK');
    else await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('✖ فشل الترحيل — تم التراجع عن كل التغييرات:', err.message);
    process.exitCode = 1;
    return;
  } finally {
    client.release();
  }

  // التحقق النهائي بعدد السجلات
  console.log('\nالتحقق من الأعداد:');
  let ok = true;
  for (const t of TABLES) {
    const { rows } = await db.pool.query(`SELECT COUNT(*)::int AS n FROM ${t.name}`);
    const pgCount = rows[0].n;
    const same = DRY_RUN ? true : pgCount >= before[t.name];
    if (!same) ok = false;
    console.log(`  ${t.name.padEnd(18)} SQLite=${String(before[t.name]).padStart(4)}  PostgreSQL=${String(pgCount).padStart(4)}  ${same ? '✓' : '✗'}`);
  }

  if (!DRY_RUN) {
    const { rows } = await db.pool.query("SELECT COUNT(*)::int AS n FROM users WHERE role = 'admin'");
    console.log(`\nحسابات المدير في PostgreSQL: ${rows[0].n}`);
  }
  console.log(ok ? '\n✔ اكتمل الترحيل بنجاح.' : '\n✖ توجد أعداد غير متطابقة — راجع السجل.');
  await db.close();
}

main().catch((e) => {
  console.error('✖ خطأ غير متوقع:', e.message);
  process.exit(1);
});
