#!/usr/bin/env node

const BASE = (process.env.SMOKE_BASE || 'http://localhost:3000').replace(/\/+$/, '');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@muthakir.app';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
let pass = 0, fail = 0;
const check = (name, cond, extra='') => { if (cond) { pass++; console.log('  ✓', name); } else { fail++; console.log('  ✗', name, extra); } };

function client() {
  let cookie = '';
  return {
    get cookie() { return cookie; },
    async call(method, path, body) {
      const headers = {};
      if (body) headers['Content-Type'] = 'application/json';
      if (cookie) headers.Cookie = cookie;
      const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
      const sc = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
      const c = sc.map(x => x.split(';')[0]).filter(x => x.startsWith('mz_sid=')).pop();
      if (c) cookie = c;
      let json = null; try { json = await res.json(); } catch {}
      return { status: res.status, json };
    }
  };
}

(async () => {
  const stamp = Date.now();
  const admin = client();
  let r = await admin.call('POST', '/api/auth/login', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  check('admin login', r.status === 200, JSON.stringify(r.json));

  // تحقق أن health صار متاح بدون دخول
  const h = await fetch(BASE + '/api/health').then(x => x.json()).catch(() => ({}));
  check('/api/health متاح', h.ok === true);

  // 1) إنشاء مادة/وحدة/درسين
  r = await admin.call('POST', '/api/admin/subjects', { name: 'رياضيات تجريبي', stage: 'أول ثانوي', icon: '📐' });
  check('create subject → 201', r.status === 201, JSON.stringify(r.json));
  const subjectId = r.json?.subject?.id;
  r = await admin.call('POST', '/api/admin/units', { subjectId, title: 'الوحدة الأولى' });
  check('create unit → 201', r.status === 201, JSON.stringify(r.json));
  const unitId = r.json?.unit?.id;
  r = await admin.call('POST', '/api/admin/lessons', { unitId, title: 'درس مجاني', content: '# مرحبا\nنص الدرس', isFree: true });
  check('create free lesson → 201', r.status === 201, JSON.stringify(r.json));
  const freeId = r.json?.lesson?.id;
  r = await admin.call('POST', '/api/admin/lessons', { unitId, title: 'درس مدفوع', content: 'نص مدفوع', isFree: false, videoUrl: 'https://youtu.be/x' });
  check('create paid lesson → 201', r.status === 201, JSON.stringify(r.json));
  const paidId = r.json?.lesson?.id;

  r = await admin.call('GET', '/api/admin/content');
  check('admin content tree', r.status === 200 && r.json.subjects.some(s => s.id === subjectId && s.units[0].lessons.length === 2), JSON.stringify(r.json).slice(0, 200));

  // 2) رمز تفعيل
  r = await admin.call('POST', '/api/admin/codes', { count: 2, durationDays: 30, maxUses: 1 });
  check('generate codes → 201', r.status === 201 && r.json.created.length === 2, JSON.stringify(r.json));
  const [code1, code2] = r.json.created || [];
  const codesList = (await admin.call('GET', '/api/admin/codes')).json.codes;
  const codeRow1 = codesList.find(c => c.code === code1);

  // 3) طالب جديد (تجربة)
  const s1 = client();
  const email1 = `t${stamp}a@test.local`;
  r = await s1.call('POST', '/api/auth/signup', { name: 'طالب تجربة', email: email1, password: 'TestPass1234' });
  check('signup طالب → 201', r.status === 201, JSON.stringify(r.json));
  check('حالة الطالب = trial و 7 أيام', r.json?.user?.status?.access === 'trial' && r.json?.user?.status?.daysLeft === 7, JSON.stringify(r.json?.user?.status));

  r = await s1.call('GET', '/api/subjects');
  check('student subjects list', r.status === 200 && r.json.subjects.length >= 1 && !!r.json.subjects.find((s) => s.id === subjectId), JSON.stringify(r.json).slice(0,200));

  r = await s1.call('GET', `/api/subjects/${subjectId}`);
  const ls = r.json.units[0].lessons;
  check('free lesson unlocked', ls.find(l => l.id === freeId)?.locked === false);
  check('paid lesson locked=false أثناء التجربة', ls.find(l => l.id === paidId)?.locked === false, JSON.stringify(ls));

  r = await s1.call('GET', `/api/lessons/${freeId}`);
  check('فتح درس مجاني → 200', r.status === 200 && r.json.lesson.content.includes('مرحبا'));
  check('prev/next', r.json.next?.id === paidId);

  r = await s1.call('POST', `/api/lessons/${freeId}/complete`);
  check('completion → 200', r.status === 200 && r.json.done === true);
  r = await s1.call('GET', '/api/overview');
  check('overview done=1', r.status === 200 && r.json.stats.done === 1, JSON.stringify(r.json));
  const ls2 = (await s1.call('GET', `/api/subjects/${subjectId}`)).json.units[0].lessons;
  check('done flag يظهر في المادة', ls2.find(l => l.id === freeId)?.done === true);

  // 4) تفعيل الرمز
  r = await s1.call('POST', '/api/subscription/redeem', { code: code1.toLowerCase() });
  check('redeem (lowercase) → 200', r.status === 200 && r.json.status?.access === 'full' && r.json.status.plan === 'pro', JSON.stringify(r.json));
  check('expires ~30 يوم', r.json?.status?.daysLeft === 30, JSON.stringify(r.json?.status));
  r = await s1.call('POST', '/api/subscription/redeem', { code: code1 });
  check('إعادة استخدام نفس الرمز → 400', r.status === 400, JSON.stringify(r.json));
  r = await s1.call('POST', '/api/subscription/redeem', { code: 'MZK-XXXX-XXXX-XXXX' });
  check('رمز خاطئ → 404', r.status === 404);

  // 5) مستخدم ثاني: الرمز maxUses=1 استُنفد
  const s2 = client();
  const email2 = `t${stamp}b@test.local`;
  await s2.call('POST', '/api/auth/signup', { name: 'طالب ثاني', email: email2, password: 'TestPass1234' });
  r = await s2.call('POST', '/api/subscription/redeem', { code: code1 });
  check('رمز مستنفد لمستخدم آخر → 400', r.status === 400, JSON.stringify(r.json));

  // 6) مستخدم "منتهي" — نحاكيه عبر تعديل trial_ends_at مباشرة
  const { DatabaseSync } = require('node:sqlite');
  const path = require('node:path');
  const sq = new DatabaseSync(process.env.MUTH_DB || path.join(__dirname, '..', 'data', 'muthakir.db'));
  sq.prepare('UPDATE users SET trial_ends_at = ? WHERE email = ?').run(new Date(Date.now() - 86400000).toISOString(), email2);
  sq.close();

  r = await s2.call('GET', '/api/auth/me');
  check('status = expired', r.json?.user?.status?.access === 'expired', JSON.stringify(r.json?.user?.status));
  r = await s2.call('GET', `/api/lessons/${paidId}`);
  check('درس مدفوع منتهي → 403 paywall', r.status === 403 && r.json.code === 'paywall', JSON.stringify(r.json));
  r = await s2.call('GET', `/api/lessons/${freeId}`);
  check('درس مجاني للمنتهي → 200', r.status === 200);
  r = await s2.call('POST', `/api/subscription/redeem`, { code: code2 });
  check('المنتهي يفعّل برمز ثاني → 200', r.status === 200 && r.json.status?.access === 'full');

  // 7) إعدادات trialDays
  r = await admin.call('POST', '/api/admin/settings', { trialDays: 10 });
  check('trialDays=10', r.status === 200 && r.json.trialDays === 10);
  r = await admin.call('POST', '/api/admin/settings', { trialDays: 0 });
  check('trialDays=0 → 400', r.status === 400);
  await admin.call('POST', '/api/admin/settings', { trialDays: 7 });

  // 8) صلاحيات: الطالب لا يصل لإدارة المحتوى
  r = await s1.call('POST', '/api/admin/subjects', { name: 'x' });
  check('طالب على /api/admin/subjects → 403', r.status === 403);

  // تنظيف
  await admin.call('DELETE', `/api/admin/subjects/${subjectId}`);
  for (const c of (await admin.call('GET', '/api/admin/codes')).json.codes) {
    if ([code1, code2].includes(c.code)) await admin.call('DELETE', `/api/admin/codes/${c.id}`);
  }
  const sq2 = new DatabaseSync(process.env.MUTH_DB || path.join(__dirname, '..', 'data', 'muthakir.db'));
  sq2.prepare('DELETE FROM users WHERE email IN (?, ?)').run(email1, email2);
  sq2.close();
  console.log('  (تم تنظيف بيانات الاختبار)');

  console.log(`\nالنتيجة: نجحت ${pass} — فشلت ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ERR', e); process.exit(1); });
