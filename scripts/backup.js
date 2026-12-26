'use strict';

/**
 * نسخة احتياطية من محتوى المنصة (مواد/دروس/اختبارات/أسئلة) بصيغة JSON قابلة لإعادة الاستيراد.
 *
 *   node scripts/backup.js                        # من الموقع المحلي http://localhost:3000
 *   node scripts/backup.js --base https://muthakir.onrender.com --env C:/Users/abdullah/render-env.txt
 *   node scripts/backup.js --subject 2            # مادة واحدة فقط
 *
 * ملاحظة: هذه نسخة المحتوى. لنسخة قاعدة البيانات الكاملة على Render استخدم:
 *   pg_dump "$DATABASE_URL" -Fc -f backups/muthakir-$(date +%F).dump
 */

const fs = require('node:fs');
const path = require('node:path');

const args = process.argv.slice(2);
const arg = (name, def = '') => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};

const BASE = (arg('base', process.env.SMOKE_BASE || 'http://localhost:3000')).replace(/\/+$/, '');
const OUT_DIR = arg('out', path.join(__dirname, '..', 'backups'));
const SUBJECT = arg('subject', '');
const ENV_FILE = arg('env', '');

let email = process.env.ADMIN_EMAIL || '';
let password = process.env.ADMIN_PASSWORD || '';
if (ENV_FILE) {
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (!m) continue;
    const v = m[2].trim().replace(/^["']|["']$/g, '');
    if (m[1] === 'ADMIN_EMAIL') email = v;
    if (m[1] === 'ADMIN_PASSWORD') password = v;
  }
}
if (!email || !password) {
  console.error('مطلوب ADMIN_EMAIL و ADMIN_PASSWORD (أو --env <ملف render-env.txt>).');
  process.exit(1);
}

(async () => {
  const login = await fetch(BASE + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!login.ok) {
    console.error('فشل تسجيل دخول المدير:', login.status);
    process.exit(1);
  }
  const cookie = (login.headers.getSetCookie ? login.headers.getSetCookie() : []).map((c) => c.split(';')[0]).join('; ');

  const url = BASE + '/api/admin/content/export' + (SUBJECT ? `?subject_id=${encodeURIComponent(SUBJECT)}` : '');
  const res = await fetch(url, { headers: { Cookie: cookie } });
  if (!res.ok) {
    console.error('فشل التصدير:', res.status, await res.text());
    process.exit(1);
  }
  const data = await res.json();

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const file = path.join(OUT_DIR, `content-${SUBJECT ? 'subject-' + SUBJECT : 'all'}-${stamp}.json`);
  fs.writeFileSync(file, JSON.stringify(data, null, 1));

  const subjects = data.subjects || [data];
  let lessons = 0, questions = 0;
  for (const s of subjects) {
    for (const u of s.units || []) {
      for (const l of u.lessons || []) {
        lessons += 1;
        questions += ((l.quiz && l.quiz.questions) || []).length;
      }
    }
    for (const e of s.exams || []) questions += (e.questions || []).length;
  }
  console.log(`✔ نسخة احتياطية: ${file}`);
  console.log(`  ${subjects.length} مادة · ${lessons} درس · ${questions} سؤال · ${(fs.statSync(file).size / 1024).toFixed(1)} كيلوبايت`);
})().catch((e) => {
  console.error('ERR', e.message);
  process.exit(1);
});
