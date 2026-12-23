'use strict';

const express = require('express');
const path = require('node:path');

const { loadEnv } = require('./src/config');
loadEnv();

const { db, initDb } = require('./src/db');
const auth = require('./src/auth');
const oauth = require('./src/oauth');
const update = require('./src/update');

initDb();

/**
 * حساب المدير من متغيرات البيئة — للاستضافات التي لا توفر طرفية (مثل Render).
 * ADMIN_EMAIL + ADMIN_PASSWORD (+ ADMIN_NAME اختياري):
 *   - ينشئ حساب المدير إن لم يوجد، أو يرقّي الحساب الموجود لنفس البريد إلى مدير.
 *   - ADMIN_PASSWORD هي مصدر كلمة مرور المدير (تُحدَّث إن تغيّرت).
 */
(function ensureAdminFromEnv() {
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '');
  const name = String(process.env.ADMIN_NAME || 'مدير المنصة').trim() || 'مدير المنصة';
  if (!email || !password) return;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    console.warn('[admin] ADMIN_EMAIL غير صالح — تم تجاهله.');
    return;
  }
  if (password.length < 8) {
    console.warn('[admin] ADMIN_PASSWORD يجب أن تكون 8 أحرف على الأقل — تم تجاهلها.');
    return;
  }
  const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (existing) {
    const pwOk = auth.verifyPassword(password, existing.password_hash);
    if (existing.role !== 'admin' || !existing.is_active || !pwOk) {
      db.prepare(
        "UPDATE users SET role = 'admin', is_active = 1, plan = 'pro', password_hash = ? WHERE id = ?"
      ).run(pwOk ? existing.password_hash : auth.hashPassword(password), existing.id);
      console.log(`[admin] تم ضبط حساب المدير من متغيرات البيئة: ${email}`);
    }
  } else {
    db.prepare(
      `INSERT INTO users (name, email, password_hash, role, plan, created_at)
       VALUES (?, ?, ?, 'admin', 'pro', ?)`
    ).run(name, email, auth.hashPassword(password), new Date().toISOString());
    console.log(`[admin] تم إنشاء حساب المدير من متغيرات البيئة: ${email}`);
  }
})();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

app.disable('x-powered-by');
// الثقة بالبروكسي الأمامي (Render/Railway/Fly/VPS + nginx) حتى يُقرأ البروتوكول الصحيح
// من X-Forwarded-Proto، فتُبنى روابط إعادة التوجيه https://domain تلقائيًا بدون BASE_URL.
app.set('trust proxy', true);

app.use(express.json({ limit: '20kb' }));
app.use(express.urlencoded({ extended: false, limit: '20kb' })); // callback آبل (form_post)

/* ---------- helpers ---------- */

const now = () => new Date().toISOString();
const baseUrl = (req) => (process.env.BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');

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

app.use((req, res, next) => {
  const cookies = auth.parseCookies(req);
  req.sessionToken = cookies[auth.COOKIE_NAME] || null;
  req.user = auth.userFromToken(req.sessionToken);
  next();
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

app.post('/api/auth/signup', rateLimit(10 * 60 * 1000, 20), (req, res) => {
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

  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (exists) return res.status(409).json({ error: 'هذا البريد الإلكتروني مسجّل مسبقًا.' });

  const info = db
    .prepare(
      `INSERT INTO users (name, email, password_hash, role, plan, created_at, last_login_at)
       VALUES (?, ?, ?, 'student', 'free', ?, ?)`
    )
    .run(name, email, auth.hashPassword(password), now(), now());

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  const session = auth.createSession(user.id);
  auth.setSessionCookie(res, session.token, session.maxAgeSec);
  res.status(201).json({ user: auth.publicUser(user) });
});

app.post('/api/auth/login', rateLimit(10 * 60 * 1000, 20), (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  // تحقق وهمي حتى لا نكشف وجود البريد
  const stored = user ? user.password_hash : 'scrypt$00$00';
  const ok = auth.verifyPassword(password, stored) && !!user;

  if (!ok) return res.status(401).json({ error: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.' });
  if (!user.is_active) return res.status(403).json({ error: 'هذا الحساب موقوف. تواصل مع الإدارة.' });

  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now(), user.id);
  auth.destroySession(req.sessionToken);

  const session = auth.createSession(user.id);
  auth.setSessionCookie(res, session.token, session.maxAgeSec);
  res.json({ user: auth.publicUser(user) });
});

app.post('/api/auth/logout', (req, res) => {
  auth.destroySession(req.sessionToken);
  auth.clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  if (!req.user) return res.json({ user: null });
  res.json({ user: auth.publicUser(req.user) });
});

/* ---------- تسجيل الدخول الاجتماعي (Google · Apple · Microsoft · GitHub) ---------- */

app.get('/api/auth/providers', (req, res) => {
  res.json({ providers: oauth.publicProviders() });
});

app.get('/api/auth/oauth/:provider', (req, res) => {
  const id = String(req.params.provider).toLowerCase();
  const creds = oauth.getCredentials(id);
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

  const creds = oauth.getCredentials(id);
  if (!creds || !creds.enabled) return fail('disabled');

  let user;
  try {
    const tokenData = await oauth.exchangeCode(id, creds, String(q.code), baseUrl(req));
    const profile = await oauth.fetchProfile(id, creds, tokenData, q.user);
    if (!profile.email) return fail('email');
    if (!profile.emailVerified) return fail('unverified');
    user = oauth.signIn(id, profile);
  } catch (err) {
    console.error('[oauth]', id, '-', err.message);
    return fail(err.code === 'inactive' ? 'inactive' : 'exchange');
  }

  auth.destroySession(req.sessionToken);
  const session = auth.createSession(user.id);
  auth.setSessionCookie(res, session.token, session.maxAgeSec);
  res.redirect('/app');
};

app.get('/api/auth/oauth/:provider/callback', oauthCallback);
app.post('/api/auth/oauth/:provider/callback', oauthCallback);

/* ---------- إدارة (للمدير) ---------- */

app.get('/api/admin/stats', requireAdminApi, (req, res) => {
  const one = (sql) => db.prepare(sql).get().n;
  const weekAgo = new Date(Date.now() - 7 * 86400 * 1000).toISOString();
  res.json({
    users: one('SELECT COUNT(*) AS n FROM users'),
    students: one("SELECT COUNT(*) AS n FROM users WHERE role = 'student'"),
    admins: one("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'"),
    pro: one("SELECT COUNT(*) AS n FROM users WHERE plan = 'pro'"),
    newThisWeek: db.prepare('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?').get(weekAgo).n,
  });
});

app.get('/api/admin/users', requireAdminApi, (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  const rows = q
    ? db
        .prepare(
          `SELECT id, name, email, role, plan, plan_expires_at, created_at, last_login_at
             FROM users WHERE lower(name) LIKE ? OR lower(email) LIKE ?
            ORDER BY id DESC LIMIT 200`
        )
        .all(`%${q}%`, `%${q}%`)
    : db
        .prepare(
          `SELECT id, name, email, role, plan, plan_expires_at, created_at, last_login_at
             FROM users ORDER BY id DESC LIMIT 200`
        )
        .all();
  res.json({
    users: rows.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      plan: u.plan,
      planExpiresAt: u.plan_expires_at || null,
      createdAt: u.created_at,
      lastLoginAt: u.last_login_at || null,
    })),
  });
});

/* ---------- إدارة: مفاتيح تسجيل الدخول الاجتماعي ---------- */

app.get('/api/admin/oauth', requireAdminApi, (req, res) => {
  res.json({ providers: oauth.describe(baseUrl(req)) });
});

app.post('/api/admin/oauth/:provider', requireAdminApi, (req, res) => {
  const id = String(req.params.provider).toLowerCase();
  if (!oauth.PROVIDERS[id]) return res.status(404).json({ error: 'مزوّد غير معروف.' });
  const values = {};
  for (const f of oauth.PROVIDERS[id].fields) {
    if (req.body && typeof req.body[f.key] === 'string') values[f.key] = req.body[f.key];
  }
  oauth.setCredentials(id, values);
  const info = oauth.describe(baseUrl(req)).find((p) => p.id === id);
  res.json({ provider: info });
});

/* ---------- إدارة: التحديثات التلقائية من GitHub ---------- */

const autoUpdateEnabled = () => {
  if (process.env.AUTO_UPDATE === '0') return false;
  const v = oauth.getSetting('autoUpdate');
  return v === '' ? true : v === '1';
};

app.get('/api/admin/update', requireAdminApi, async (req, res) => {
  try {
    const [repo, status] = await Promise.all([update.repoInfo(), update.checkForUpdate()]);
    res.json({ repo, update: status, autoUpdate: autoUpdateEnabled() });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/admin/update/check', requireAdminApi, async (req, res) => {
  const status = await update.checkForUpdate({ force: true });
  res.json({ update: status, autoUpdate: autoUpdateEnabled() });
});

app.post('/api/admin/update/apply', requireAdminApi, async (req, res) => {
  const result = await update.applyUpdate();
  if (!result.ok) return res.status(400).json({ ok: false, error: result.error, nothing: !!result.nothing });
  res.json({ ok: true, result, restarting: true });
  setTimeout(() => update.scheduleRestart(), 900);
});

app.post('/api/admin/update/auto', requireAdminApi, (req, res) => {
  const raw = req.body && req.body.enabled;
  const enabled = raw === true || raw === 'true' || raw === 1;
  oauth.setSetting('autoUpdate', enabled ? '1' : '0');
  res.json({ autoUpdate: autoUpdateEnabled() });
});

/* ---------- فحص سلامة الخدمة (للمراقبة والتحقق من النشر) ---------- */

app.get('/api/health', (req, res) => {
  let dbOk = true;
  try {
    db.prepare('SELECT 1 AS x').get();
  } catch {
    dbOk = false;
  }
  const commit = (process.env.RENDER_GIT_COMMIT || '').slice(0, 7) || null;
  res.status(dbOk ? 200 : 500).json({
    ok: dbOk,
    version: require('./package.json').version,
    commit,
    baseUrl: baseUrl(req), // العنوان الفعّال المُستخدَم في روابط إعادة التوجيه (BASE_URL أو من الطلب)
    time: new Date().toISOString(),
  });
});

/* ---------- الصفحات ---------- */

const page = (name) => path.join(PUBLIC_DIR, name);

app.get('/', (req, res) => {
  if (req.user) return res.redirect('/app');
  res.sendFile(page('index.html'));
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

app.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  مُذاكِر — يعمل الآن على:  http://localhost:${PORT}\n`);
  // فحص دوري لتحديثات GitHub (إن كان المشروع نسخة Git)
  update.startAutoUpdate({ enabled: autoUpdateEnabled, port: PORT });
});
