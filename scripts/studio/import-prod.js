'use strict';
/*
 * استيراد ملف محتوى إلى الإنتاج (Render) + قراءة تحقق:
 *   node scripts/studio/import-prod.js scripts/content/<file>.json [--dry]
 * يقرأ بيانات المدير من C:/Users/abdullah/render-env.txt (ADMIN_EMAIL/ADMIN_PASSWORD) دون طباعتها.
 */
const fs = require('fs');
const path = require('path');
const BASE = process.env.PROD_BASE || 'https://muthakir.onrender.com';

function adminCreds() {
  const envFile = fs.existsSync('C:/Users/abdullah/render-env.txt') ? 'C:/Users/abdullah/render-env.txt' : path.join(process.env.USERPROFILE || '', 'Desktop/render-env.txt');
  const out = {};
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  if (!out.ADMIN_EMAIL || !out.ADMIN_PASSWORD) throw new Error('لم أجد ADMIN_EMAIL/ADMIN_PASSWORD في render-env.txt');
  return { email: out.ADMIN_EMAIL, password: out.ADMIN_PASSWORD };
}

async function j(method, url, body, cookie) {
  const r = await fetch(BASE + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(120000),
  });
  const txt = await r.text();
  let data = null;
  try { data = JSON.parse(txt); } catch {}
  return { status: r.status, data, txt, headers: r.headers };
}

(async () => {
  const file = process.argv[2];
  const DRY = process.argv.includes('--dry');
  if (!file) { console.error('الاستخدام: node scripts/studio/import-prod.js <content.json> [--dry]'); process.exit(1); }
  const content = JSON.parse(fs.readFileSync(file, 'utf8'));
  const name = content.subject.name, stage = content.subject.stage;
  console.log(`الملف: ${name} — ${stage} | وحدات ${content.units.length} · دروس ${content.units.reduce((a, u) => a + u.lessons.length, 0)} · اختبارات ${content.exams.length} · أسئلة ${content.exams.reduce((a, e) => a + e.questions.length, 0) + content.units.reduce((a, u) => a + u.lessons.reduce((b, l) => b + ((l.quiz && l.quiz.questions) || []).length, 0), 0)}`);
  if (DRY) { console.log('dry-run — لم يُرسل شيء'); return; }

  const c = adminCreds();
  const login = await j('POST', '/api/auth/login', { email: c.email, password: c.password });
  if (login.status !== 200) { console.error('فشل الدخول:', login.status, login.txt.slice(0, 200)); process.exit(1); }
  const raw = login.headers.getSetCookie ? login.headers.getSetCookie() : [login.headers.get('set-cookie') || ''];
  const cookie = raw.map((x) => String(x).split(';')[0]).filter(Boolean).join('; ');
  if (!cookie) { console.error('لا كوكيز'); process.exit(1); }

  const imp = await j('POST', '/api/admin/content/import', { content, keep: false }, cookie);
  if (imp.status !== 200) { console.error('فشل الاستيراد:', imp.status, imp.txt.slice(0, 400)); process.exit(1); }
  console.log('الاستيراد:', JSON.stringify(imp.data));

  // قراءة تحقق
  const subs = await j('GET', '/api/subjects', null, cookie);
  const list = (subs.data && (subs.data.subjects || subs.data)) || [];
  const mine = Array.isArray(list) ? list.find((s) => s.name === name && s.stage === stage) : null;
  if (!mine) { console.error('لم أجد المادة بعد الاستيراد'); process.exit(1); }
  const detail = await j('GET', `/api/subjects/${mine.id}`, null, cookie);
  const d = detail.data && (detail.data.subject || detail.data);
  const dUnits = (detail.data && (detail.data.units || (d && d.units))) || [];
  const quiz = await j('GET', `/api/quizzes?subject_id=${mine.id}`, null, cookie);
  const qs = (quiz.data && (quiz.data.quizzes || quiz.data)) || [];
  const final = Array.isArray(qs) ? qs.find((q) => q.category === 'final') : null;
  let finalQ = null;
  if (final) {
    const fq = await j('GET', `/api/quizzes/${final.id}`, null, cookie);
    finalQ = ((fq.data && (fq.data.questions || (fq.data.quiz && fq.data.quiz.questions))) || []).length;
  }
  const lessonsCount = Array.isArray(dUnits) ? dUnits.reduce((a, u) => a + ((u.lessons || []).length), 0) : null;
  console.log(JSON.stringify({ id: mine.id, name: mine.name, stage: mine.stage, units: Array.isArray(dUnits) ? dUnits.length : null, lessons: lessonsCount, quizzes: Array.isArray(qs) ? qs.length : null, finalQuestions: finalQ }));
})();
