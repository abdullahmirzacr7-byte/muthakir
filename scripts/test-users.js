#!/usr/bin/env node
const BASE = (process.env.SMOKE_BASE || 'http://localhost:3000').replace(/\/+$/, '');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@muthakir.app';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
let pass = 0, fail = 0;
const check = (n, c, x = '') => { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗', n, x); } };

function client() {
  let cookie = '';
  return {
    async call(method, path, body) {
      const headers = { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) };
      const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
      const sc = res.headers.getSetCookie().map((x) => x.split(';')[0]).filter((x) => x.startsWith('mz_sid=')).pop();
      if (sc) cookie = sc;
      return { status: res.status, json: await res.json().catch(() => null) };
    },
  };
}

(async () => {
  const admin = client();
  let r = await admin.call('POST', '/api/auth/login', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  check('admin login', r.status === 200);

  // users list includes isActive
  r = await admin.call('GET', '/api/admin/users');
  const users = r.json.users || [];
  check('users list has isActive flag', users.length > 0 && typeof users[0].isActive === 'boolean', JSON.stringify(users[0] || {}));

  // create a throwaway student
  const st = client();
  const email = `usr${Date.now()}@test.local`;
  r = await st.call('POST', '/api/auth/signup', { name: 'User Test', email, password: 'UserPass1234' });
  check('signup test user → 201', r.status === 201);
  const uid = r.json.user.id;

  // deactivate → session killed & login blocked
  r = await admin.call('POST', `/api/admin/users/${uid}/status`, { isActive: false });
  check('deactivate user', r.status === 200 && r.json.isActive === false);
  r = await st.call('GET', '/api/auth/me');
  check('deactivated session invalid → user null', r.json && r.json.user === null, JSON.stringify(r.json));
  r = await st.call('POST', '/api/auth/login', { email, password: 'UserPass1234' });
  check('deactivated login → 403', r.status === 403, JSON.stringify(r.json));
  r = await admin.call('POST', `/api/admin/users/${uid}/status`, { isActive: true });
  check('reactivate user', r.status === 200);
  r = await st.call('POST', '/api/auth/login', { email, password: 'UserPass1234' });
  check('login after reactivate → 200', r.status === 200);

  // self-deactivation blocked
  r = await admin.call('POST', '/api/admin/users/1/status', { isActive: false });
  check('self deactivate → 400', r.status === 400, JSON.stringify(r.json));

  // plan grant → 30 days pro
  r = await admin.call('POST', `/api/admin/users/${uid}/plan`, { plan: 'pro', days: 30 });
  check('grant pro 30d', r.status === 200 && r.json.plan === 'pro' && !!r.json.expiresAt);
  r = await st.call('GET', '/api/auth/me');
  check('user sees pro status full', r.json.user.status.access === 'full' && r.json.user.plan === 'pro', JSON.stringify(r.json.user.status));
  r = await admin.call('POST', `/api/admin/users/${uid}/plan`, { plan: 'free' });
  check('revoke to free', r.status === 200 && r.json.plan === 'free');
  r = await st.call('GET', '/api/auth/me');
  check('user back to trial/free', r.json.user.plan === 'free' && r.json.user.status.access === 'trial');

  // /api/me/attempts — مستخدم جديد بلا محاولات
  r = await st.call('GET', '/api/me/attempts');
  check('/api/me/attempts → 200 و empty', r.status === 200 && Array.isArray(r.json.attempts) && r.json.attempts.length === 0, JSON.stringify(r.json).slice(0, 200));

  // pricing page عام
  const pricing = await fetch(BASE + '/pricing');
  const pHtml = await pricing.text();
  check('/pricing → 200', pricing.status === 200 && pHtml.includes('التجربة المجانية'));

  // المساعد الذكي: الحالة متاحة للطالب؛ والمحادثة ترجع 503 بدون مفتاح
  r = await st.call('GET', '/api/assistant/status');
  check('/api/assistant/status → 200', r.status === 200 && typeof r.json.enabled === 'boolean', JSON.stringify(r.json));
  r = await st.call('POST', '/api/assistant/chat', { messages: [{ role: 'user', content: 'مرحبا' }] });
  // المساعد للمشتركين المميزين افتراضيًا (proOnly) → paywall مقبول للمستخدم المجاني
  const chatOk = r.status === 503 || r.status === 200 || (r.status === 403 && r.json && r.json.code === 'paywall');
  check('assistant chat → 503 بلا مفتاح / paywall للمجاني / 200', chatOk, JSON.stringify(r.json));

  console.log(`\nالنتيجة: نجحت ${pass} — فشلت ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERR', e); process.exit(1); });
