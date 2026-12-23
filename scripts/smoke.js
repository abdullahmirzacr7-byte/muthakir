#!/usr/bin/env node
'use strict';

/**
 * اختبار دخاني (Smoke Test) — يشغّل تدفقات الموقع الحقيقية ضد خادم شغّال.
 * يعمل مع SQLite أو PostgreSQL (حسب ما يستخدمه الخادم).
 *
 * الاستخدام:
 *   SMOKE_BASE=http://localhost:3000 ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/smoke.js
 *
 * ملاحظة: ينشئ حسابًا تجريبيًا ببريد فريد في كل تشغيل.
 */

const BASE = (process.env.SMOKE_BASE || 'http://localhost:3000').replace(/\/+$/, '');
let pass = 0;
let fail = 0;

function check(name, cond, extra = '') {
  if (cond) {
    pass += 1;
    console.log(`  ✓ ${name}`);
  } else {
    fail += 1;
    console.log(`  ✗ ${name} ${extra}`);
  }
}

function cookieOf(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const c = raw.map((x) => x.split(';')[0]).filter((x) => x.startsWith('mz_sid=')).pop();
  return c || '';
}

async function call(method, path, { body, cookie } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
  let json = null;
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, json, cookie: cookieOf(res) };
}

(async () => {
  console.log(`Smoke test → ${BASE}\n`);
  const stamp = Date.now();
  const email = `smoke+${stamp}@test.local`;
  const password = 'SmokePass1234';

  // 1) الصفحات والحمايات
  const home = await fetch(BASE + '/');
  check('/ → 200', home.status === 200);
  check('/app بدون جلسة → 302', (await call('GET', '/app')).status === 302);
  check('/admin بدون جلسة → 302', (await call('GET', '/admin')).status === 302);
  check('/api/admin/users بدون جلسة → 401', (await call('GET', '/api/admin/users')).status === 401);

  const health = await call('GET', '/api/health');
  check('/api/health ok', health.status === 200 && health.json?.ok === true, JSON.stringify(health.json));
  console.log(`    driver=${health.json?.driver} version=${health.json?.version}`);

  // 2) المزوّدون
  const prov = await call('GET', '/api/auth/providers');
  check('/api/auth/providers → 200', prov.status === 200 && Array.isArray(prov.json?.providers));

  // 3) إنشاء حساب
  const signup = await call('POST', '/api/auth/signup', { body: { name: 'Smoke Tester', email, password } });
  check('signup → 201', signup.status === 201 && signup.json?.user?.email === email, JSON.stringify(signup.json));
  check('signup يرجع كوكي جلسة', !!signup.cookie);
  const sCookie = signup.cookie;

  const me = await call('GET', '/api/auth/me', { cookie: sCookie });
  check('me بعد signup', me.json?.user?.email === email && me.json?.user?.role === 'student');

  const dup = await call('POST', '/api/auth/signup', { body: { name: 'Dup', email, password } });
  check('signup مكرر → 409', dup.status === 409);

  // 4) تسجيل دخول
  const bad = await call('POST', '/api/auth/login', { body: { email, password: 'wrong-pass-1' } });
  check('login بكلمة مرور خاطئة → 401', bad.status === 401);
  const login = await call('POST', '/api/auth/login', { body: { email, password } });
  check('login → 200', login.status === 200 && !!login.cookie);

  // 5) صلاحيات
  check('طالب على /api/admin/users → 403', (await call('GET', '/api/admin/users', { cookie: login.cookie })).status === 403);

  // 6) المدير (إن وُجدت بياناته في البيئة)
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const adminLogin = await call('POST', '/api/auth/login', {
      body: { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD },
    });
    check('login المدير → 200', adminLogin.status === 200 && adminLogin.json?.user?.role === 'admin', JSON.stringify(adminLogin.json));
    if (adminLogin.cookie) {
      const stats = await call('GET', '/api/admin/stats', { cookie: adminLogin.cookie });
      check('/api/admin/stats → 200 وأرقام', stats.status === 200 && typeof stats.json?.users === 'number' && stats.json.users >= 2, JSON.stringify(stats.json));
      check('/api/admin/users → 200', (await call('GET', '/api/admin/users', { cookie: adminLogin.cookie })).status === 200);
      const oauthList = await call('GET', '/api/admin/oauth', { cookie: adminLogin.cookie });
      check('/api/admin/oauth → 4 مزوّدين', oauthList.status === 200 && oauthList.json?.providers?.length === 4);
      check('/api/admin/update → 200', (await call('GET', '/api/admin/update', { cookie: adminLogin.cookie })).status === 200);
    }
  } else {
    console.log('  (تخطّي اختبارات المدير — ADMIN_EMAIL/ADMIN_PASSWORD غير مضبوطين)');
  }

  // 7) خروج
  await call('POST', '/api/auth/logout', { cookie: sCookie });
  const after = await call('GET', '/api/auth/me', { cookie: sCookie });
  check('logout يُبطل الجلسة', after.json?.user === null);

  console.log(`\nالنتيجة: نجحت ${pass} — فشلت ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch((err) => {
  console.error('✖ Smoke test error:', err.message);
  process.exit(1);
});
