'use strict';

const express = require('express');
const path = require('node:path');

const { loadEnv } = require('./src/config');
loadEnv();

const db = require('./src/db');
const auth = require('./src/auth');
const oauth = require('./src/oauth');
const update = require('./src/update');
const access = require('./src/access');
const contentRoutes = require('./src/routes/content');
const adminContentRoutes = require('./src/routes/admin-content');
const billingRoutes = require('./src/routes/billing');
const catalog = require('./src/catalog');
const quizRoutes = require('./src/routes/quizzes');
const adminQuizRoutes = require('./src/routes/admin-quizzes');
const assistantRoutes = require('./src/routes/assistant');
const insightsRoutes = require('./src/routes/insights');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

// على Render: النشر والتحديث يديرهما Render من GitHub (بدون git pull داخل الخادم)
const ON_RENDER = !!(process.env.RENDER || process.env.RENDER_GIT_COMMIT);

app.disable('x-powered-by');

// ترويسات أمان أساسية لكل الاستجابات
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});
// الثقة بالبروكسي الأمامي (Render وكيل واحد فقط أمام الخادم) حتى يُقرأ البروتوكول الصحيح
// من X-Forwarded-Proto، فتُبنى روابط إعادة التوجيه https://domain تلقائيًا بدون BASE_URL.
// القيمة 1 (وليس true) مقصودة: نثق بالقفزة الأخيرة فقط (بروكسي Render) — وهكذا لا يستطيع
// العميل تزوير req.ip بسلسلة X-Forwarded-For مزيفة لتجاوز rate limiting على الدخول/التسجيل.
app.set('trust proxy', 1);

app.use(express.json({ limit: '1mb' })); // 1MB: يسمح باستيراد محتوى JSON من لوحة المدير
app.use(express.urlencoded({ extended: false, limit: '20kb' })); // callback آبل (form_post)

/* ---------- helpers ---------- */

const now = () => new Date().toISOString();
const baseUrl = (req) => {
  // BASE_URL اختياري؛ لو نُسي البروتوكول (مثل "muthakir.onrender.com") نضيف https:// تلقائيًا
  // لأن Google يرفض redirect_uri بلا بروتوكول أو بلا https.
  let b = String(process.env.BASE_URL || '').trim();
  if (!b) b = `${req.protocol}://${req.get('host')}`;
  if (!/^https?:\/\//i.test(b)) b = `https://${b}`;
  return b.replace(/\/+$/, '');
};

/** بيانات المستخدم للمسؤول: الحساب + حالة الاشتراك/التجربة */
async function userPayload(user) {
  const trialDays = await access.getTrialDays();
  return {
    ...auth.publicUser(user),
    trialEndsAt: access.trialEndsAt(user, trialDays),
    status: access.computeStatus(user, trialDays),
  };
}

// حماية بسيطة من CSRF: أي طلب تعديل يجب أن يكون من نفس الأصل
// (باستثناء callback المزوّدين — يأتي من نطاق المزوّد ومحمي بقيمة state)
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  if (req.path.startsWith('/auth/oauth/')) return next();
  const origin = req.headers.origin;
  if (!origin) return next(); // طلبات غير المتصفح (curl) — مقبولة في التطوير المحلي
  try {
    if (new URL(origin).host === req.headers.host) return next();
  } catch {}
  return res.status(403).json({ error: 'طلب غير مسموح به.' });
});

// تشديد محاولات الدخول/التسجيل: 20 محاولة كل 10 دقائق لكل IP
const attempts = new Map();
function rateLimit(windowMs, max) {
  return (req, res, next) => {
    const key = req.ip;
    const t = Date.now();
    if (attempts.size > 5000) {
      for (const [k, v] of attempts) if (t > v.resetAt) attempts.delete(k);
    }
    const rec = attempts.get(key);
    if (!rec || t > rec.resetAt) {
      attempts.set(key, { count: 1, resetAt: t + windowMs });
      return next();
    }
    rec.count += 1;
    if (rec.count > max) {
      const mins = Math.ceil((rec.resetAt - t) / 60000);
      return res.status(429).json({ error: `محاولات كثيرة، جرّب بعد ${mins} دقيقة.` });
    }
    next();
  };
}

/* ---------- الجلسة الحالية ---------- */

app.use(async (req, res, next) => {
  try {
    const cookies = auth.parseCookies(req);
    req.sessionToken = cookies[auth.COOKIE_NAME] || null;
    req.user = await auth.userFromToken(req.sessionToken);
    next();
  } catch (err) {
    next(err);
  }
});

function requireAuthApi(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'يجب تسجيل الدخول أولًا.' });
  next();
}
function requireAdminApi(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'يجب تسجيل الدخول أولًا.' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'هذه الصفحة للمدير فقط.' });
  next();
}

/* ---------- المصادقة ---------- */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// سياسة قوة كلمة المرور (نفس سياسة التسجيل): 8 أحرف على الأقل وتحتوي أحرفًا وأرقامًا
const passwordPolicyError = (password) => {
  if (password.length < 8) return 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.';
  if (!/[\p{L}]/u.test(password) || !/\d/.test(password))
    return 'كلمة المرور يجب أن تحتوي على أحرف وأرقام معًا.';
  return null;
};

app.post('/api/auth/signup', rateLimit(10 * 60 * 1000, 20), async (req, res) => {
  const name = String(req.body?.name ?? '').trim().replace(/\s+/g, ' ');
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');

  if (name.length < 2 || name.length > 50)
    return res.status(400).json({ error: 'الاسم يجب أن يكون بين 2 و 50 حرفًا.' });
  if (!EMAIL_RE.test(email) || email.length > 120)
    return res.status(400).json({ error: 'صيغة البريد الإلكتروني غير صحيحة.' });
  if (password.length < 8)
    return res.status(400).json({ error: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.' });
  if (!/[\p{L}]/u.test(password) || !/\d/.test(password))
    return res.status(400).json({ error: 'كلمة المرور يجب أن تحتوي على أحرف وأرقام معًا.' });

  // الصف الدراسي: اختياري في الـAPI (تسجيل OAuth ينشئ حسابًا بلا صف)، لكنه إن وُرد فيجب أن يكون
  // اسم مرحلة كاملًا من الكتالوج. نموذج التسجيل في الواجهة يشترطه (قائمة إجبارية).
  const grade = String(req.body?.grade ?? '').trim();
  if (grade && !catalog.getCatalog().stages.some((st) => st.name === grade))
    return res.status(400).json({ error: 'قيمة الصف الدراسي غير معروفة.' });

  const exists = await db.get('SELECT id FROM users WHERE email = ?', [email]);
  if (exists) return res.status(409).json({ error: 'هذا البريد الإلكتروني مسجّل مسبقًا.' });

  const trialDays = await access.getTrialDays();
  const trialEnds = new Date(Date.now() + trialDays * access.DAY_MS).toISOString();

  const id = await db.insert(
    `INSERT INTO users (name, email, password_hash, role, plan, grade, created_at, last_login_at, trial_ends_at)
     VALUES (?, ?, ?, 'student', 'free', ?, ?, ?, ?)`,
    [name, email, auth.hashPassword(password), grade || null, now(), now(), trialEnds]
  );

  const user = await db.get('SELECT * FROM users WHERE id = ?', [id]);
  const session = await auth.createSession(user.id);
  auth.setSessionCookie(res, session.token, session.maxAgeSec, req.secure);
  res.status(201).json({ user: await userPayload(user) });
});

app.post('/api/auth/login', rateLimit(10 * 60 * 1000, 20), async (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');

  const user = await db.get('SELECT * FROM users WHERE email = ?', [email]);
  // تحقق وهمي حتى لا نكشف وجود البريد
  const stored = user ? user.password_hash : 'scrypt$00$00';
  const ok = auth.verifyPassword(password, stored) && !!user;

  if (!ok) return res.status(401).json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' });
  if (!user.is_active) return res.status(403).json({ error: 'هذا الحساب موقوف. تواصل مع الإدارة.' });

  await db.run('UPDATE users SET last_login_at = ? WHERE id = ?', [now(), user.id]);
  await auth.destroySession(req.sessionToken);

  const session = await auth.createSession(user.id);
  auth.setSessionCookie(res, session.token, session.maxAgeSec, req.secure);
  res.json({ user: await userPayload(user) });
});

app.post('/api/auth/logout', async (req, res) => {
  await auth.destroySession(req.sessionToken);
  auth.clearSessionCookie(res, req.secure);
  res.json({ ok: true });
});

app.get('/api/auth/me', async (req, res) => {
  if (!req.user) return res.json({ user: null });
  res.json({ user: await userPayload(req.user) });
});

/* ---------- الصف الدراسي للطالب ---------- */

// تغيير صف الطالب من إعداداته داخل /app (قيمة فارغة = «الكل» / بلا صف)
app.patch('/api/users/me/grade', requireAuthApi, async (req, res) => {
  const grade = String(req.body?.grade ?? '').trim();
  if (grade && !catalog.getCatalog().stages.some((st) => st.name === grade))
    return res.status(400).json({ error: 'قيمة الصف الدراسي غير معروفة.' });
  await db.run('UPDATE users SET grade = ? WHERE id = ?', [grade || null, req.user.id]);
  const user = await db.get('SELECT * FROM users WHERE id = ?', [req.user.id]);
  res.json({ ok: true, grade: user.grade || '', user: await userPayload(user) });
});

/* ---------- تغيير كلمة المرور (للطالب من إعداداته) ---------- */

// الطالب يغيّر كلمته من داخل /app: يطلب الحالية (تحقق) والجديدة بنفس سياسة القوة
app.post('/api/auth/password', requireAuthApi, async (req, res) => {
  const current = String(req.body?.currentPassword ?? '');
  const next = String(req.body?.newPassword ?? '');

  const full = await db.get('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
  if (!full) return res.status(401).json({ error: 'يجب تسجيل الدخول أولًا.' });
  if (!auth.verifyPassword(current, full.password_hash))
    return res.status(400).json({ error: 'كلمة المرور الحالية غير صحيحة.' });

  const policyErr = passwordPolicyError(next);
  if (policyErr) return res.status(400).json({ error: policyErr });

  await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [auth.hashPassword(next), req.user.id]);
  res.json({ ok: true });
});

/* ---------- تسجيل الدخول الاجتماعي (Google · Apple · Microsoft · GitHub) ---------- */

app.get('/api/auth/providers', async (req, res) => {
  res.json({ providers: await oauth.publicProviders() });
});

// كتالوج المناهج (المراحل والمواد) — لاختيارات نموذج المادة في لوحة المدير
app.get('/api/catalog', (req, res) => {
  res.json(catalog.getCatalog());
});

app.get('/api/auth/oauth/:provider', async (req, res) => {
  const id = String(req.params.provider).toLowerCase();
  const creds = oauth.getCredentials(id, await oauth.readSettings());
  if (!creds || !creds.enabled) return res.redirect('/?oauth_error=disabled');
  const state = oauth.createState(id);
  res.redirect(oauth.buildAuthUrl(id, creds, baseUrl(req), state));
});

const oauthCallback = async (req, res) => {
  const id = String(req.params.provider).toLowerCase();
  const fail = (code) => res.redirect(`/?oauth_error=${code}`);
  const q = { ...req.query, ...(req.body || {}) };

  if (q.error) return fail('cancelled');
  if (!q.code || !oauth.consumeState(q.state, id)) return fail('state');

  const creds = oauth.getCredentials(id, await oauth.readSettings());
  if (!creds || !creds.enabled) return fail('disabled');

  let user;
  try {
    const tokenData = await oauth.exchangeCode(id, creds, String(q.code), baseUrl(req));
    const profile = await oauth.fetchProfile(id, creds, tokenData, q.user);
    if (!profile.email) return fail('email');
    if (!profile.emailVerified) return fail('unverified');
    user = await oauth.signIn(id, profile);
  } catch (err) {
    console.error('[oauth]', id, '-', err.message);
    return fail(err.code === 'inactive' ? 'inactive' : 'exchange');
  }

  await auth.destroySession(req.sessionToken);
  const session = await auth.createSession(user.id);
  auth.setSessionCookie(res, session.token, session.maxAgeSec, req.secure);
  res.redirect('/app');
};

app.get('/api/auth/oauth/:provider/callback', oauthCallback);
app.post('/api/auth/oauth/:provider/callback', oauthCallback);

/* ---------- المحتوى والاشتراكات (وحدات مستقلة) ---------- */

app.use('/api', contentRoutes);
app.use('/api/admin', adminContentRoutes);
app.use('/api', billingRoutes);
app.use('/api', quizRoutes);
app.use('/api/admin', adminQuizRoutes);
app.use('/api', assistantRoutes);
app.use('/api', insightsRoutes);

/* ---------- إدارة (للمدير) ---------- */

app.get('/api/admin/stats', requireAdminApi, async (req, res) => {
  const one = async (sql, params = []) => Number((await db.get(sql, params)).n);
  const weekAgo = new Date(Date.now() - 7 * 86400 * 1000).toISOString();
  res.json({
    users: await one('SELECT COUNT(*) AS n FROM users'),
    students: await one("SELECT COUNT(*) AS n FROM users WHERE role = 'student'"),
    admins: await one("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'"),
    pro: await one(
      "SELECT COUNT(*) AS n FROM users WHERE plan = 'pro' AND (plan_expires_at IS NULL OR plan_expires_at > ?)",
      [now()]
    ),
    // عدّاد منفصل لمن انتهت صلاحيتهم (computeStatus يعتبرهم expired رغم بقاء plan='pro' في القاعدة)
    proExpired: await one(
      "SELECT COUNT(*) AS n FROM users WHERE plan = 'pro' AND plan_expires_at IS NOT NULL AND plan_expires_at <= ?",
      [now()]
    ),
    newThisWeek: await one('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?', [weekAgo]),
    attempts: await one('SELECT COUNT(*) AS n FROM quiz_attempts'),
    avgPercent: Math.round(Number((await db.get('SELECT AVG(percent) AS a FROM quiz_attempts')).a) || 0),
    subjects: await one('SELECT COUNT(*) AS n FROM subjects WHERE is_published = TRUE'),
    lessons: await one('SELECT COUNT(*) AS n FROM lessons WHERE is_published = TRUE'),
    quizzes: await one('SELECT COUNT(*) AS n FROM quizzes WHERE is_published = TRUE'),
    questions: await one('SELECT COUNT(*) AS n FROM questions'),
    activeThisWeek: await one('SELECT COUNT(DISTINCT user_id) AS n FROM quiz_attempts WHERE finished_at >= ?', [weekAgo]),
  });
});

app.get('/api/admin/users', requireAdminApi, async (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  // ترقيم صفحات: الحد نفسه السابق (200) لكل صفحة — السلوك الافتراضي دون ?page= يبقى كما كان
  const perPage = 200;
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const cond = q ? 'WHERE lower(name) LIKE ? OR lower(email) LIKE ?' : '';
  const condParams = q ? [`%${q}%`, `%${q}%`] : [];
  const total = Number((await db.get(`SELECT COUNT(*) AS n FROM users ${cond}`, condParams)).n);
  const rows = await db.all(
    `SELECT id, name, email, role, plan, plan_expires_at, trial_ends_at, is_active, grade, created_at, last_login_at
       FROM users ${cond}
      ORDER BY id DESC LIMIT ? OFFSET ?`,
    [...condParams, perPage, (page - 1) * perPage]
  );
  res.json({
    users: rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      plan: u.plan,
      planExpiresAt: u.plan_expires_at || null,
      trialEndsAt: u.trial_ends_at || null,
      grade: u.grade || '',
      isActive: !!u.is_active,
      createdAt: u.created_at,
      lastLoginAt: u.last_login_at || null,
    })),
    total,
    page,
    perPage,
    totalPages: Math.max(1, Math.ceil(total / perPage)),
    hasMore: page * perPage < total,
  });
});

/* ---------- إجراءات على المستخدمين (للمدير) ---------- */

app.post('/api/admin/users/:id/status', requireAdminApi, async (req, res) => {
  const id = Number(req.params.id);
  const user = await db.get('SELECT * FROM users WHERE id = ?', [id]);
  if (!user) return res.status(404).json({ error: 'المستخدم غير موجود.' });
  const raw = req.body?.isActive;
  const isActive = raw === true || raw === 'true' || raw === 1;
  if (user.id === req.user.id && !isActive) return res.status(400).json({ error: 'لا يمكنك إيقاف حسابك الحالي.' });
  if (user.role === 'admin' && !isActive) return res.status(400).json({ error: 'لا يمكن إيقاف حساب مدير.' });
  await db.run('UPDATE users SET is_active = ? WHERE id = ?', [isActive, user.id]);
  if (!isActive) await db.run('DELETE FROM sessions WHERE user_id = ?', [user.id]);
  res.json({ ok: true, isActive });
});

app.post('/api/admin/users/:id/plan', requireAdminApi, async (req, res) => {
  const id = Number(req.params.id);
  const user = await db.get('SELECT * FROM users WHERE id = ?', [id]);
  if (!user) return res.status(404).json({ error: 'المستخدم غير موجود.' });
  if (req.body?.plan === 'pro') {
    const days = parseInt(req.body?.days, 10);
    const expires = Number.isFinite(days) && days > 0 ? new Date(Date.now() + days * 86400000).toISOString() : null;
    await db.run("UPDATE users SET plan = 'pro', plan_expires_at = ? WHERE id = ?", [expires, user.id]);
    return res.json({ ok: true, plan: 'pro', expiresAt: expires });
  }
  await db.run("UPDATE users SET plan = 'free', plan_expires_at = NULL WHERE id = ?", [user.id]);
  res.json({ ok: true, plan: 'free' });
});

// تعديل صف طالب من لوحة المدير (قيمة فارغة = بلا صف)
app.post('/api/admin/users/:id/grade', requireAdminApi, async (req, res) => {
  const id = Number(req.params.id);
  const user = await db.get('SELECT * FROM users WHERE id = ?', [id]);
  if (!user) return res.status(404).json({ error: 'المستخدم غير موجود.' });
  const grade = String(req.body?.grade ?? '').trim();
  if (grade && !catalog.getCatalog().stages.some((st) => st.name === grade))
    return res.status(400).json({ error: 'قيمة الصف الدراسي غير معروفة.' });
  await db.run('UPDATE users SET grade = ? WHERE id = ?', [grade || null, user.id]);
  res.json({ ok: true, grade: grade || '' });
});

// إعادة تعيين كلمة المرور لأي مستخدم من لوحة المدير:
// يحدد المدير كلمة أو يتركها فارغة ليُولَّدت كلمة مؤقتة — تُعاد في الاستجابة مرة واحدة فقط (لا بريد)
const TEMP_PW_ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
app.post('/api/admin/users/:id/password', requireAdminApi, async (req, res) => {
  const id = Number(req.params.id);
  const user = await db.get('SELECT * FROM users WHERE id = ?', [id]);
  if (!user) return res.status(404).json({ error: 'المستخدم غير موجود.' });

  const provided = typeof req.body?.password === 'string' ? req.body.password : '';
  let temporary = null;
  if (provided) {
    const policyErr = passwordPolicyError(provided);
    if (policyErr) return res.status(400).json({ error: policyErr });
  } else {
    // كلمة مؤقتة عشوائية (10 محارف) تضمن سياسة الأحرف+الأرقام
    const bytes = require('node:crypto').randomBytes(10);
    let pw = [...bytes].map((b) => TEMP_PW_ALPHABET[b % TEMP_PW_ALPHABET.length]).join('');
    if (!/\d/.test(pw)) pw = '7' + pw.slice(1);
    if (!/[\p{L}]/u.test(pw)) pw = pw.slice(0, -1) + 'a';
    temporary = pw;
  }

  const password = provided || temporary;
  await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [auth.hashPassword(password), user.id]);
  // سحب جلسات المستخدم المُعاد تعيينه (إن كان المدير يصفّر حسابه هو فتبقى جلسته الحالية)
  if (user.id !== req.user.id) await db.run('DELETE FROM sessions WHERE user_id = ?', [user.id]);
  res.json({
    ok: true,
    generated: !provided,
    temporaryPassword: temporary, // تُعرض مرة واحدة في الواجهة ثم لا يمكن استرجاعها
  });
});

/* ---------- إدارة: مفاتيح تسجيل الدخول الاجتماعي ---------- */

app.get('/api/admin/oauth', requireAdminApi, async (req, res) => {
  res.json({ providers: await oauth.describe(baseUrl(req)) });
});

app.post('/api/admin/oauth/:provider', requireAdminApi, async (req, res) => {
  const id = String(req.params.provider).toLowerCase();
  if (!oauth.PROVIDERS[id]) return res.status(404).json({ error: 'مزوّد غير معروف.' });
  const values = {};
  for (const f of oauth.PROVIDERS[id].fields) {
    if (req.body && typeof req.body[f.key] === 'string') values[f.key] = req.body[f.key];
  }
  await oauth.setCredentials(id, values);
  const info = (await oauth.describe(baseUrl(req))).find((p) => p.id === id);
  res.json({ provider: info });
});

/* ---------- إدارة: التحديثات التلقائية من GitHub ---------- */

const autoUpdateEnabled = async () => {
  if (ON_RENDER) return false; // Render يشغّل النشر من GitHub تلقائيًا
  if (process.env.AUTO_UPDATE === '0') return false;
  const v = await oauth.getSetting('autoUpdate');
  return v === '' ? true : v === '1';
};

app.get('/api/admin/update', requireAdminApi, async (req, res) => {
  if (ON_RENDER) {
    // على Render: النشر يتم من GitHub تلقائيًا — لا نلمس git داخل الخادم
    return res.json({
      repo: { isGit: false, remote: 'github', branch: null },
      update: { managed: true, available: false, checkedAt: new Date().toISOString() },
      autoUpdate: false,
      managed: true,
    });
  }
  try {
    const [repo, status] = await Promise.all([update.repoInfo(), update.checkForUpdate()]);
    res.json({ repo, update: status, autoUpdate: await autoUpdateEnabled(), managed: false });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/admin/update/check', requireAdminApi, async (req, res) => {
  if (ON_RENDER) return res.json({ update: { managed: true }, autoUpdate: false, managed: true });
  const status = await update.checkForUpdate({ force: true });
  res.json({ update: status, autoUpdate: await autoUpdateEnabled() });
});

app.post('/api/admin/update/apply', requireAdminApi, async (req, res) => {
  if (ON_RENDER) return res.status(400).json({ ok: false, error: 'النشر على Render يتم تلقائيًا من GitHub عند كل دفعة.' });
  const result = await update.applyUpdate();
  if (!result.ok) return res.status(400).json({ ok: false, error: result.error, nothing: !!result.nothing });
  res.json({ ok: true, result, restarting: true });
  setTimeout(() => update.scheduleRestart(), 900);
});

app.post('/api/admin/update/auto', requireAdminApi, async (req, res) => {
  if (ON_RENDER) return res.json({ autoUpdate: false, managed: true });
  const raw = req.body && req.body.enabled;
  const enabled = raw === true || raw === 'true' || raw === 1;
  await oauth.setSetting('autoUpdate', enabled ? '1' : '0');
  res.json({ autoUpdate: await autoUpdateEnabled() });
});

/* ---------- فحص سلامة الخدمة (للمراقبة والتحقق من النشر) ---------- */

app.get('/api/health', async (req, res) => {
  let dbOk = true;
  try {
    await db.get('SELECT 1 AS x');
  } catch {
    dbOk = false;
  }
  // استجابة مُقلّصة: لا نسخة/commit/driver/baseUrl للعموم (تقرير التدقيق الأمني P3-14)
  res.status(dbOk ? 200 : 500).json({ ok: dbOk });
});

/* ---------- الصفحات ---------- */

const page = (name) => path.join(PUBLIC_DIR, name);

app.get('/', (req, res) => {
  if (req.user) return res.redirect('/app');
  res.sendFile(page('index.html'));
});

app.get('/pricing', (req, res) => {
  res.sendFile(page('pricing.html'));
});

app.get('/terms', (req, res) => {
  res.sendFile(page('terms.html'));
});

app.get('/privacy', (req, res) => {
  res.sendFile(page('privacy.html'));
});

app.get('/app', (req, res) => {
  if (!req.user) return res.redirect('/');
  res.sendFile(page('app.html'));
});

app.get('/admin', (req, res) => {
  if (!req.user) return res.redirect('/');
  if (req.user.role !== 'admin') return res.redirect('/app');
  res.sendFile(page('admin.html'));
});

app.use(express.static(PUBLIC_DIR, { index: false }));

app.use('/api', (req, res) => res.status(404).json({ error: 'غير موجود.' }));

app.use((err, req, res, _next) => {
  console.error(err);
  if (res.headersSent) return;
  res.status(500).json({ error: 'حدث خطأ غير متوقع في الخادم.' });
});

/* ---------- التشغيل ---------- */

/**
 * حساب المدير من متغيرات البيئة — للاستضافات التي لا توفر طرفية (مثل Render).
 * ADMIN_EMAIL + ADMIN_PASSWORD (+ ADMIN_NAME اختياري):
 *   - ينشئ حساب المدير إن لم يوجد، أو يرقّي الحساب الموجود لنفس البريد إلى مدير.
 *   - ADMIN_PASSWORD هي مصدر كلمة مرور المدير (تُحدَّث إن تغيّرت).
 */
async function ensureAdminFromEnv() {
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '');
  const name = String(process.env.ADMIN_NAME || 'مدير المنصة').trim() || 'مدير المنصة';
  if (!email || !password) return;
  if (!EMAIL_RE.test(email)) {
    console.warn('[admin] ADMIN_EMAIL غير صالح — تم تجاهله.');
    return;
  }
  if (password.length < 8) {
    console.warn('[admin] ADMIN_PASSWORD يجب أن تكون 8 أحرف على الأقل — تم تجاهلها.');
    return;
  }
  const existing = await db.get('SELECT * FROM users WHERE email = ?', [email]);
  if (existing) {
    const pwOk = auth.verifyPassword(password, existing.password_hash);
    if (existing.role !== 'admin' || !existing.is_active || !pwOk) {
      await db.run(
        "UPDATE users SET role = 'admin', is_active = TRUE, plan = 'pro', password_hash = ? WHERE id = ?",
        [pwOk ? existing.password_hash : auth.hashPassword(password), existing.id]
      );
      console.log(`[admin] تم ضبط حساب المدير من متغيرات البيئة: ${email}`);
    }
  } else {
    await db.run(
      `INSERT INTO users (name, email, password_hash, role, plan, created_at)
       VALUES (?, ?, ?, 'admin', 'pro', ?)`,
      [name, email, auth.hashPassword(password), new Date().toISOString()]
    );
    console.log(`[admin] تم إنشاء حساب المدير من متغيرات البيئة: ${email}`);
  }
}

async function boot() {
  await db.initDb();
  await ensureAdminFromEnv();
  // تنظيف الجلسات المنتهية: عند الإقلاع ثم كل ساعة (يعمل على PostgreSQL و SQLite)
  const cleanupSessions = async () => {
    try {
      const n = await auth.cleanupExpiredSessions();
      if (n > 0) console.log(`[sessions] حُذفت ${n} جلسة منتهية.`);
    } catch (err) {
      console.error('[sessions] فشل التنظيف الدوري:', err.message);
    }
  };
  await cleanupSessions();
  const sessionTimer = setInterval(cleanupSessions, 60 * 60 * 1000);
  if (typeof sessionTimer.unref === 'function') sessionTimer.unref();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`\n  مُذاكِر — يعمل الآن على:  http://localhost:${PORT}  (قاعدة البيانات: ${db.driver})\n`);
    if (!ON_RENDER) {
      // فحص دوري لتحديثات GitHub (محليًا فقط — Render ينشر من GitHub بنفسه)
      update.startAutoUpdate({ enabled: autoUpdateEnabled, port: PORT });
    }
  });
}

boot().catch((err) => {
  console.error('✖ فشل تشغيل الخادم:', err);
  process.exit(1);
});
