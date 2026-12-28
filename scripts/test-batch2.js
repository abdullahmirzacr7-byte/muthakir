#!/usr/bin/env node
/**
 * اختبارات «الدفعة الثانية» — بنود P1/P2/P3 المتبقية من تقارير التدقيق.
 * التشغيل: SMOKE_BASE=http://localhost:3100 ADMIN_EMAIL=... ADMIN_PASSWORD=... node scripts/test-batch2.js
 */
const BASE = (process.env.SMOKE_BASE || 'http://localhost:3100').replace(/\/+$/, '');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'fixtest-admin@test.local';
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
  check('دخول المدير', r.status === 200, JSON.stringify(r.json));

  /* ---------- (10) /api/health مُقلّص ---------- */
  const h = await fetch(BASE + '/api/health').then((x) => x.json()).catch(() => null);
  check('health: {ok:true} فقط — لا version/commit/driver/baseUrl', h && h.ok === true && Object.keys(h).length === 1, JSON.stringify(h));

  /* ---------- (1) كلمات المرور ---------- */
  const st = client();
  const email = `pw${Date.now()}@test.local`;
  r = await st.call('POST', '/api/auth/signup', { name: 'Password Test', email, password: 'OldPass1234' });
  check('تسجيل طالب → 201', r.status === 201);
  const uid = r.json?.user?.id;

  r = await st.call('POST', '/api/auth/password', { currentPassword: 'WRONG9999', newPassword: 'NewPass1234' });
  check('تغيير كلمة مرور بكلمة حالية خاطئة → 400', r.status === 400, JSON.stringify(r.json));
  r = await st.call('POST', '/api/auth/password', { currentPassword: 'OldPass1234', newPassword: 'ضعيفة' });
  check('كلمة جديدة ضعيفة → 400 (سياسة القوة)', r.status === 400, JSON.stringify(r.json));
  r = await st.call('POST', '/api/auth/password', { currentPassword: 'OldPass1234', newPassword: 'NewPass1234' });
  check('تغيير كلمة المرور الصحيح → 200', r.status === 200 && r.json.ok === true, JSON.stringify(r.json));
  const st2 = client();
  r = await st2.call('POST', '/api/auth/login', { email, password: 'NewPass1234' });
  check('دخول بالكلمة الجديدة → 200', r.status === 200);
  r = await client().call('POST', '/api/auth/login', { email, password: 'OldPass1234' });
  check('الكلمة القديمة لم تعد تعمل → 401', r.status === 401);

  // إعادة تعيين من المدير: توليد كلمة مؤقتة (تُعرض مرة واحدة) + سحب الجلسات
  r = await st2.call('GET', '/api/auth/me');
  check('جلسة الطالب فعّالة قبل التصفير', r.json?.user?.id === uid);
  r = await admin.call('POST', `/api/admin/users/${uid}/password`, {});
  const tempPw = r.json?.temporaryPassword;
  check('إعادة تعيين من المدير (توليد تلقائي) → 200 مع temporaryPassword', r.status === 200 && r.json.generated === true && typeof tempPw === 'string' && tempPw.length >= 8, JSON.stringify(r.json));
  check('الكلمة المؤقتة تحقق سياسة القوة (أحرف+أرقام)', /[a-zA-Z]/.test(tempPw) && /\d/.test(tempPw));
  r = await st2.call('GET', '/api/auth/me');
  check('جلسات الطالب سُحبت بعد التصفير → user null', r.json && r.json.user === null, JSON.stringify(r.json));
  r = await client().call('POST', '/api/auth/login', { email, password: tempPw });
  check('دخول بالكلمة المؤقتة → 200', r.status === 200);
  // كلمة يحددها المدير + سياسة القوة
  r = await admin.call('POST', `/api/admin/users/${uid}/password`, { password: 'قصيرة' });
  check('تصفير بكلمة ضعيفة يحددها المدير → 400', r.status === 400);
  r = await admin.call('POST', `/api/admin/users/${uid}/password`, { password: 'AdminSet5678' });
  check('تصفير بكلمة يحددها المدير → 200 بلا temporaryPassword', r.status === 200 && r.json.generated === false && r.json.temporaryPassword === null, JSON.stringify(r.json));
  r = await client().call('POST', '/api/auth/login', { email, password: 'AdminSet5678' });
  check('دخول بالكلمة التي حددها المدير → 200', r.status === 200);
  // صلاحيات: طالب لا يستطيع التصفير (403 صلاحية، أو 401 إن كانت جلسة الطالب مسحوبة بعد التصفير)
  r = await st.call('POST', `/api/admin/users/${uid}/password`, { password: 'Hacker1234' });
  check('طالب على مسار تصفير المدير → 401/403', r.status === 401 || r.status === 403, `status=${r.status}`);

  /* ---------- (5) ترقيم صفحات المستخدمين ---------- */
  r = await admin.call('GET', '/api/admin/users');
  check('users: total/page/perPage/totalPages/hasMore موجودة', ['total', 'page', 'perPage', 'totalPages', 'hasMore'].every((k) => k in r.json), JSON.stringify(Object.keys(r.json)));
  check('users: page=1 افتراضيًا (السلوك الحالي محفوظ: حد 200)', r.json.page === 1 && r.json.perPage === 200 && Array.isArray(r.json.users));
  r = await admin.call('GET', '/api/admin/users?page=2');
  check('users: page=2 مقبولة', r.status === 200 && r.json.page === 2);
  r = await admin.call('GET', '/api/admin/users?q=password&page=1');
  check('users: البحث بالاسم/البريد يعمل مع الترقيم', r.status === 200 && r.json.total >= 1 && r.json.users.every((u) => u.email.includes('password') || u.name.toLowerCase().includes('password')), JSON.stringify(r.json).slice(0, 200));

  /* ---------- (6) مدة «مميز» قابلة للاختيار ---------- */
  r = await admin.call('POST', `/api/admin/users/${uid}/plan`, { plan: 'pro', days: 14 });
  const d14 = r.json?.expiresAt ? Math.round((new Date(r.json.expiresAt) - Date.now()) / 86400000) : null;
  check('ترقية 14 يومًا → expiresAt ≈ 14 يومًا', r.status === 200 && d14 !== null && d14 >= 13 && d14 <= 15, `d14=${d14}`);
  r = await admin.call('POST', `/api/admin/users/${uid}/plan`, { plan: 'pro', days: 90 });
  const d90 = r.json?.expiresAt ? Math.round((new Date(r.json.expiresAt) - Date.now()) / 86400000) : null;
  check('ترقية 90 يومًا (حقل مخصص) → expiresAt ≈ 90 يومًا', r.status === 200 && d90 !== null && d90 >= 89 && d90 <= 91, `d90=${d90}`);
  r = await admin.call('POST', `/api/admin/users/${uid}/plan`, { plan: 'free' });
  check('إلغاء التمييز → free', r.status === 200 && r.json.plan === 'free');

  /* ---------- تجهيز محتوى للاختبارات 3 و4 ---------- */
  r = await admin.call('POST', '/api/admin/subjects', { name: 'مادة دفعة ثانية', stage: 'الأول الثانوي', icon: '🧪' });
  const subjectId = r.json?.subject?.id;
  check('إنشاء مادة → 201', r.status === 201 && !!subjectId);
  r = await admin.call('POST', '/api/admin/units', { subjectId, title: 'وحدة دفعة ثانية' });
  const unitId = r.json?.unit?.id;

  // درس منشور + درس غير منشور
  r = await admin.call('POST', '/api/admin/lessons', { unitId, title: 'درس منشور دفعة ثانية', content: 'نص', isFree: true });
  const pubLessonId = r.json?.lesson?.id;
  r = await admin.call('POST', '/api/admin/lessons', { unitId, title: 'درس مخفي دفعة ثانية', content: 'نص', isFree: true, isPublished: false });
  const unpubLessonId = r.json?.lesson?.id;

  // مادة (material) مربوطة بدرس غير منشور + أخرى بدرس منشور
  r = await admin.call('POST', '/api/admin/materials', { subjectId, lessonId: unpubLessonId, title: 'ورقة على درس مخفي', kind: 'link', url: 'https://example.com/x' });
  const matHidden = r.json?.material?.id;
  r = await admin.call('POST', '/api/admin/materials', { subjectId, lessonId: pubLessonId, title: 'ورقة على درس منشور', kind: 'link', url: 'https://example.com/y' });
  const matVisible = r.json?.material?.id;

  // اختبار بلا مادة (subjectId مفقود) منشور + اختبار بمادة
  r = await admin.call('POST', '/api/admin/quizzes', { title: 'اختبار بلا مادة دفعة ثانية', description: 'س', passScore: 50, timeLimitMin: 5 });
  const orphanQuizId = r.json?.quiz?.id;
  check('إنشاء اختبار بلا مادة → 201', r.status === 201 && !!orphanQuizId, JSON.stringify(r.json).slice(0, 150));
  await admin.call('POST', `/api/admin/quizzes/${orphanQuizId}/questions`, { type: 'truefalse', text: 'اثنان زوجي.', answer: true });
  r = await admin.call('POST', '/api/admin/quizzes', { title: 'اختبار بمادة دفعة ثانية', subjectId, description: 'س', passScore: 50 });
  const subjQuizId = r.json?.quiz?.id;

  /* ---------- (4) تسرب materials الدروس غير المنشورة ---------- */
  const s2 = client();
  r = await s2.call('POST', '/api/auth/signup', { name: 'Grade Student', email: `gr${Date.now()}@test.local`, password: 'StuPass1234', grade: 'الأول الثانوي' });
  check('تسجيل طالب بصف (الأول الثانوي) → 201', r.status === 201, JSON.stringify(r.json));
  r = await s2.call('GET', '/api/materials?all=1');
  let gotHidden = r.json?.materials?.some((m) => m.id === matHidden);
  let gotVisible = r.json?.materials?.some((m) => m.id === matVisible);
  check('materials: ورقة الدرس المخفي مخفية عن الطالب', r.status === 200 && gotHidden === false, JSON.stringify(r.json?.materials?.map((m) => m.id)));
  check('materials: ورقة الدرس المنشور ظاهرة', gotVisible === true);
  r = await admin.call('GET', '/api/materials?all=1');
  check('materials: الأدمن يرى ورقة الدرس المخفي', r.json?.materials?.some((m) => m.id === matHidden) === true);
  // نشر الدرس → تصبح الورقة ظاهرة
  await admin.call('PATCH', `/api/admin/lessons/${unpubLessonId}`, { isPublished: true });
  r = await s2.call('GET', '/api/materials?all=1');
  check('materials: بعد نشر الدرس تظهر الورقة للطالب', r.json?.materials?.some((m) => m.id === matHidden) === true);

  /* ---------- (3) البحث يظهر الاختبارات بلا مادة ---------- */
  const qTitle = encodeURIComponent('بلا مادة دفعة ثانية');
  r = await s2.call('GET', `/api/search?q=${qTitle}&all=1`);
  check('search (الكل): الاختبار بلا مادة يظهر', r.json?.quizzes?.some((x) => x.id === orphanQuizId) === true, JSON.stringify(r.json?.quizzes));
  r = await s2.call('GET', `/api/search?q=${qTitle}`); // بفلتر صف الطالب (الأول الثانوي)
  check('search (بفلتر الصف): الاختبار بلا مادة يظهر أيضًا', r.json?.quizzes?.some((x) => x.id === orphanQuizId) === true, JSON.stringify(r.json?.quizzes));
  r = await s2.call('GET', `/api/search?q=${encodeURIComponent('بمادة دفعة ثانية')}`);
  check('search: اختبار بمادة (من نفس الصف) يظهر مع الفلتر', r.json?.quizzes?.some((x) => x.id === subjQuizId) === true, JSON.stringify(r.json?.quizzes));

  /* ---------- (8) started_at = بداية المحاولة الفعلية ---------- */
  const threeMinAgo = new Date(Date.now() - 3 * 60 * 1000).toISOString();
  r = await s2.call('POST', `/api/quizzes/${orphanQuizId}/submit`, { answers: {}, startedAt: threeMinAgo });
  check('submit مع startedAt → 200', r.status === 200, JSON.stringify(r.json).slice(0, 150));
  const attemptId = r.json?.attemptId;
  r = await s2.call('POST', `/api/quizzes/${orphanQuizId}/submit`, { answers: {}, startedAt: 'bogus-timestamp' });
  check('submit بـ startedAt غير صالح → 200 (يُسقط للوقت الحالي)', r.status === 200);
  const bogusAttemptId = r.json?.attemptId;
  r = await s2.call('POST', `/api/quizzes/${orphanQuizId}/submit`, { answers: {}, startedAt: new Date(Date.now() + 3600e3).toISOString() });
  check('submit بـ startedAt في المستقبل → 200 (يُسقط للوقت الحالي)', r.status === 200);
  const futureAttemptId = r.json?.attemptId;

  const { DatabaseSync } = require('node:sqlite');
  const path = require('node:path');
  const sq = new DatabaseSync(path.join(__dirname, '..', 'data', 'muthakir.db'));
  const getAttempt = (id) => sq.prepare('SELECT started_at, finished_at FROM quiz_attempts WHERE id = ?').get(id);
  const a1 = getAttempt(attemptId);
  const drift = (new Date(a1.finished_at) - new Date(a1.started_at)) / 1000;
  check('started_at يسجل البداية الفعلية (≈3 دقائق قبل finished_at)', Math.abs(drift - 180) < 30, `drift=${drift}s`);
  const a2 = getAttempt(bogusAttemptId);
  check('started_at غير صالح → يساوي finished_at تقريبًا', Math.abs((new Date(a2.finished_at) - new Date(a2.started_at)) / 1000) < 10, JSON.stringify(a2));
  const a3 = getAttempt(futureAttemptId);
  check('started_at مستقبلي → يسقط إلى وقت التسليم', Math.abs((new Date(a3.finished_at) - new Date(a3.started_at)) / 1000) < 10, JSON.stringify(a3));

  /* ---------- (7) تنظيف الجلسات المنتهية ---------- */
  const oldIso = new Date(Date.now() - 2 * 86400 * 1000).toISOString();
  sq.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run('expired-hash-test-0000000000000000000000', uid, oldIso, oldIso);
  const before = sq.prepare('SELECT COUNT(*) AS n FROM sessions WHERE token_hash = ?').get('expired-hash-test-0000000000000000000000').n;
  const { cleanupExpiredSessions } = require('../src/auth');
  const deleted = await cleanupExpiredSessions();
  const after = sq.prepare('SELECT COUNT(*) AS n FROM sessions WHERE token_hash = ?').get('expired-hash-test-0000000000000000000000').n;
  check('cleanupExpiredSessions: حذف الجلسة المنتهية (SQLite)', before === 1 && after === 0 && deleted >= 1, `before=${before} after=${after} deleted=${deleted}`);
  // سلمى: جلسة صالحة لا تُحذف
  const okIso = new Date(Date.now() + 86400 * 1000).toISOString();
  sq.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run('valid-hash-test-00000000000000000000000', uid, okIso, okIso);
  await cleanupExpiredSessions();
  const kept = sq.prepare('SELECT COUNT(*) AS n FROM sessions WHERE token_hash = ?').get('valid-hash-test-00000000000000000000000').n;
  check('cleanupExpiredSessions: الجلسة الصالحة تبقى', kept === 1);
  sq.close();

  /* ---------- (9) OAuth: تحديث بطاقة واحدة ---------- */
  r = await admin.call('POST', '/api/admin/oauth/github', {});
  check('POST /api/admin/oauth/:provider يعيد {provider:{id,...}} (يكفي لتحديث البطاقة فقط)', r.status === 200 && r.json?.provider?.id === 'github', JSON.stringify(r.json).slice(0, 150));

  /* ---------- (2) /pricing متاح وفيه واتساب ---------- */
  const pr = await fetch(BASE + '/pricing').then((x) => x.text());
  check('/pricing فيه واتساب wa.me (وجهة الطالب الباحث عن رمز MZK-)', pr.includes('wa.me/966565985516'));

  /* ---------- تنظيف ---------- */
  await admin.call('DELETE', `/api/admin/subjects/${subjectId}`);
  await admin.call('DELETE', `/api/admin/quizzes/${orphanQuizId}`);
  await admin.call('DELETE', `/api/admin/users/${uid}/password`).catch(() => {}); // غير موجود — لا يهم
  const sq3 = new DatabaseSync(path.join(__dirname, '..', 'data', 'muthakir.db'));
  sq3.prepare('DELETE FROM users WHERE id = ?').run(uid);
  sq3.close();
  console.log('  (تم تنظيف بيانات الاختبار: المادة/الاختبار اليتيم/الطالب)');

  console.log(`\nالنتيجة: نجحت ${pass} — فشلت ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERR', e); process.exit(1); });
