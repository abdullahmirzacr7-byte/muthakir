'use strict';

/**
 * إنشاء حساب المدير (أو إعادة تعيين كلمة مروره إن كان موجودًا).
 *
 * الاستخدام:
 *   node scripts/create-admin.js --name "عبدالله" --email "admin@muthakir.app"
 *   node scripts/create-admin.js --email "admin@muthakir.app" --password "كلمة-قوية-123"
 */

const crypto = require('node:crypto');
const { db, initDb } = require('../src/db');
const auth = require('../src/auth');

initDb();

const args = process.argv.slice(2);
const getArg = (flag) => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : undefined;
};

const name = (getArg('--name') || 'مدير المنصة').trim();
const email = (getArg('--email') || 'admin@muthakir.app').trim().toLowerCase();

function genPassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = crypto.randomBytes(16);
  let out = '';
  for (const b of buf) out += chars[b % chars.length];
  return out.slice(0, 4) + '-' + out.slice(4, 8) + '-' + out.slice(8, 12) + '-' + out.slice(12, 16);
}

const password = getArg('--password') || genPassword();

if (password.length < 8) {
  console.error('كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
  process.exit(1);
}

const now = new Date().toISOString();
const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);

if (existing) {
  db.prepare(
    "UPDATE users SET name = ?, password_hash = ?, role = 'admin', plan = 'pro', is_active = 1 WHERE id = ?"
  ).run(name, auth.hashPassword(password), existing.id);
  console.log(`\n✔ تم تحديث حساب المدير الموجود: ${email}`);
} else {
  db.prepare(
    `INSERT INTO users (name, email, password_hash, role, plan, created_at)
     VALUES (?, ?, ?, 'admin', 'pro', ?)`
  ).run(name, email, auth.hashPassword(password), now);
  console.log(`\n✔ تم إنشاء حساب المدير: ${email}`);
}

console.log(`  الاسم:        ${name}`);
console.log(`  البريد:       ${email}`);
console.log(`  كلمة المرور:  ${password}`);
console.log('  احفظ كلمة المرور في مكان آمن — لن تُعرض مرة أخرى.\n');
