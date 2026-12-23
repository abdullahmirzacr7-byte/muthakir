'use strict';

/**
 * تسجيل الدخول الاجتماعي (OAuth 2.0 / OpenID Connect):
 *   Google · Apple · Microsoft · GitHub
 *
 * الإعداد: لوحة المدير → «تسجيل الدخول الاجتماعي»، أو متغيرات البيئة في .env
 * (متغيرات البيئة لها الأولوية على الإعدادات المحفوظة في قاعدة البيانات).
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const db = require('./db');

/* ============================================================
   المزوّدون
   ============================================================ */

const PROVIDERS = {
  google: {
    label: 'Google',
    env: { clientId: 'GOOGLE_CLIENT_ID', clientSecret: 'GOOGLE_CLIENT_SECRET' },
    fields: [
      { key: 'clientId', label: 'Client ID', type: 'text', required: true },
      { key: 'clientSecret', label: 'Client Secret', type: 'password', required: true, secret: true },
    ],
    urls: {
      authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
      token: 'https://oauth2.googleapis.com/token',
      userinfo: 'https://openidconnect.googleapis.com/v1/userinfo',
    },
    scope: 'openid email profile',
    authParams: { access_type: 'online', prompt: 'select_account' },
  },

  apple: {
    label: 'Apple',
    env: {
      clientId: 'APPLE_CLIENT_ID',
      teamId: 'APPLE_TEAM_ID',
      keyId: 'APPLE_KEY_ID',
      privateKey: 'APPLE_PRIVATE_KEY_PATH',
    },
    fields: [
      { key: 'clientId', label: 'Service ID', type: 'text', required: true, hint: 'مثال: app.muthakir.web' },
      { key: 'teamId', label: 'Team ID', type: 'text', required: true },
      { key: 'keyId', label: 'Key ID', type: 'text', required: true },
      { key: 'privateKey', label: 'المفتاح الخاص (.p8)', type: 'textarea', required: true, secret: true, hint: 'الصق محتوى ملف المفتاح أو مساره' },
    ],
    urls: {
      authorize: 'https://appleid.apple.com/auth/authorize',
      token: 'https://appleid.apple.com/auth/token',
    },
    scope: 'name email',
    authParams: { response_mode: 'form_post' },
  },

  microsoft: {
    label: 'Microsoft',
    env: { clientId: 'MICROSOFT_CLIENT_ID', clientSecret: 'MICROSOFT_CLIENT_SECRET' },
    fields: [
      { key: 'clientId', label: 'Application (client) ID', type: 'text', required: true },
      { key: 'clientSecret', label: 'Client secret', type: 'password', required: true, secret: true },
    ],
    urls: {
      authorize: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
      token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
      userinfo: 'https://graph.microsoft.com/oidc/userinfo',
    },
    scope: 'openid email profile',
    authParams: { prompt: 'select_account' },
  },

  github: {
    label: 'GitHub',
    env: { clientId: 'GITHUB_CLIENT_ID', clientSecret: 'GITHUB_CLIENT_SECRET' },
    fields: [
      { key: 'clientId', label: 'Client ID', type: 'text', required: true },
      { key: 'clientSecret', label: 'Client Secret', type: 'password', required: true, secret: true },
    ],
    urls: {
      authorize: 'https://github.com/login/oauth/authorize',
      token: 'https://github.com/login/oauth/access_token',
      userinfo: 'https://api.github.com/user',
      emails: 'https://api.github.com/user/emails',
    },
    scope: 'read:user user:email',
  },
};

const URL_ENV = { authorize: 'AUTH', token: 'TOKEN', userinfo: 'USERINFO', emails: 'EMAILS' };

/* ============================================================
   إعدادات (قاعدة البيانات + .env)
   ============================================================ */

async function getSetting(key) {
  const row = await db.get('SELECT value FROM settings WHERE key = ?', [key]);
  return row ? row.value : '';
}

async function setSetting(key, value) {
  if (value === '' || value == null) {
    await db.run('DELETE FROM settings WHERE key = ?', [key]);
  } else {
    await db.run(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [key, String(value)]
    );
  }
}

/** قراءة كل الإعدادات مرة واحدة (لتقليل الاستعلامات) */
async function readSettings() {
  const rows = await db.all('SELECT key, value FROM settings');
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

function getCredentials(id, settings = {}) {
  const p = PROVIDERS[id];
  if (!p) return null;
  const creds = {};
  for (const f of p.fields) {
    const envName = p.env[f.key];
    creds[f.key] = (envName && process.env[envName]) || settings[`oauth.${id}.${f.key}`] || '';
  }
  creds.enabled = p.fields.filter((f) => f.required).every((f) => !!creds[f.key]);
  return creds;
}

async function setCredentials(id, values) {
  const p = PROVIDERS[id];
  if (!p) return false;
  for (const f of p.fields) {
    if (!(f.key in values)) continue;
    const raw = String(values[f.key] ?? '').trim();
    // الحقول السرية الفارغة تعني: أبقِ القيمة المحفوظة كما هي
    if (f.secret && raw === '') continue;
    await setSetting(`oauth.${id}.${f.key}`, raw);
  }
  return true;
}

function providerUrl(id, key) {
  const override = process.env[`OAUTH_${id.toUpperCase()}_${URL_ENV[key]}_URL`];
  return override || PROVIDERS[id].urls[key];
}

function callbackUrl(id, baseUrl) {
  return `${baseUrl}/api/auth/oauth/${id}/callback`;
}

async function publicProviders() {
  const settings = await readSettings();
  return Object.keys(PROVIDERS)
    .filter((id) => getCredentials(id, settings).enabled)
    .map((id) => ({ id, label: PROVIDERS[id].label }));
}

async function describe(baseUrl) {
  const settings = await readSettings();
  return Object.keys(PROVIDERS).map((id) => {
    const p = PROVIDERS[id];
    const creds = getCredentials(id, settings);
    const fromEnv = p.fields.some((f) => p.env[f.key] && process.env[p.env[f.key]]);
    const fromDb = p.fields.some((f) => settings[`oauth.${id}.${f.key}`]);
    return {
      id,
      label: p.label,
      enabled: creds.enabled,
      source: fromEnv ? 'env' : fromDb ? 'db' : null,
      callbackUrl: callbackUrl(id, baseUrl),
      fields: p.fields.map((f) => ({
        key: f.key,
        label: f.label,
        type: f.type,
        secret: !!f.secret,
        hint: f.hint || '',
        value: f.secret ? '' : creds[f.key] || '',
        hasValue: !!creds[f.key],
      })),
    };
  });
}

/* ============================================================
   حالة OAuth (مخزّنة في الخادم — لا تعتمد على الكوكيز، لتتوافق مع POST الخاص بـ Apple)
   ============================================================ */

const states = new Map();
const STATE_TTL = 10 * 60 * 1000;

function createState(provider) {
  const s = crypto.randomBytes(24).toString('hex');
  states.set(s, { provider, exp: Date.now() + STATE_TTL });
  return s;
}

function consumeState(state, provider) {
  if (!state || typeof state !== 'string') return false;
  const rec = states.get(state);
  states.delete(state);
  return !!rec && rec.provider === provider && rec.exp > Date.now();
}

setInterval(() => {
  const t = Date.now();
  for (const [k, v] of states) if (v.exp < t) states.delete(k);
}, 5 * 60 * 1000).unref();

/* ============================================================
   بناء رابط الموافقة
   ============================================================ */

function buildAuthUrl(id, creds, baseUrl, state) {
  const u = new URL(providerUrl(id, 'authorize'));
  const q = u.searchParams;
  q.set('client_id', creds.clientId);
  q.set('redirect_uri', callbackUrl(id, baseUrl));
  q.set('response_type', 'code');
  q.set('scope', PROVIDERS[id].scope);
  q.set('state', state);
  for (const [k, v] of Object.entries(PROVIDERS[id].authParams || {})) q.set(k, v);
  return u.toString();
}

/* ============================================================
   تبادل الكود بصلاحية وصول
   ============================================================ */

function applePrivateKey(creds) {
  const raw = creds.privateKey || '';
  if (raw.includes('BEGIN PRIVATE KEY')) return raw.replace(/\\n/g, '\n');
  return fs.readFileSync(raw, 'utf8');
}

function appleClientSecret(creds) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'ES256', kid: creds.keyId };
  const payload = {
    iss: creds.teamId,
    iat: now,
    exp: now + 300,
    aud: 'https://appleid.apple.com',
    sub: creds.clientId,
  };
  const enc = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const data = `${enc(header)}.${enc(payload)}`;
  const sig = crypto.sign('sha256', Buffer.from(data), {
    key: applePrivateKey(creds),
    dsaEncoding: 'ieee-p1363',
  });
  return `${data}.${sig.toString('base64url')}`;
}

async function exchangeCode(id, creds, code, baseUrl) {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: callbackUrl(id, baseUrl),
    client_id: creds.clientId,
  });
  body.set('client_secret', id === 'apple' ? appleClientSecret(creds) : creds.clientSecret);

  const res = await fetch(providerUrl(id, 'token'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`token exchange failed (${res.status}): ${JSON.stringify(data).slice(0, 300)}`);
  }
  return data;
}

/* ============================================================
   جلب الملف الشخصي
   ============================================================ */

function decodeJwtPayload(jwt) {
  const part = String(jwt || '').split('.')[1];
  if (!part) throw new Error('invalid id_token');
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
}

async function getJson(urlStr, token) {
  const res = await fetch(urlStr, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      'User-Agent': 'muthakir',
    },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(`userinfo failed (${res.status})`);
  return data;
}

async function fetchProfile(id, creds, tokenData, extraUser) {
  const accessToken = tokenData.access_token;

  if (id === 'google') {
    const p = await getJson(providerUrl('google', 'userinfo'), accessToken);
    return {
      providerId: String(p.sub || ''),
      email: p.email || '',
      emailVerified: p.email_verified === true || p.email_verified === 'true',
      name: p.name || '',
    };
  }

  if (id === 'microsoft') {
    const p = await getJson(providerUrl('microsoft', 'userinfo'), accessToken);
    const email = p.email || p.preferred_username || '';
    return {
      providerId: String(p.sub || p.oid || ''),
      email,
      emailVerified: !!email,
      name: p.name || '',
    };
  }

  if (id === 'github') {
    const u = await getJson(providerUrl('github', 'userinfo'), accessToken);
    let email = u.email || '';
    let verified = !!u.email; // البريد العام في GitHub يكون موثّقًا
    try {
      const list = await getJson(providerUrl('github', 'emails'), accessToken);
      if (Array.isArray(list)) {
        const pick = list.find((e) => e.primary && e.verified) || list.find((e) => e.verified);
        if (pick) {
          email = pick.email;
          verified = true;
        }
      }
    } catch {
      /* بعض التطبيقات لا تملك صلاحية قراءة البريد — نكمل بالبريد العام إن وُجد */
    }
    return { providerId: String(u.id || ''), email, emailVerified: verified, name: u.name || u.login || '' };
  }

  if (id === 'apple') {
    const payload = decodeJwtPayload(tokenData.id_token);
    let name = '';
    if (extraUser) {
      try {
        const j = typeof extraUser === 'string' ? JSON.parse(extraUser) : extraUser;
        name = [j?.name?.firstName, j?.name?.lastName].filter(Boolean).join(' ');
      } catch {}
    }
    const verifiedClaim = payload.email_verified === true || payload.email_verified === 'true';
    return {
      providerId: String(payload.sub || ''),
      email: payload.email || '',
      emailVerified: !!payload.email && verifiedClaim,
      name,
    };
  }

  throw new Error('unknown provider');
}

/* ============================================================
   إنشاء/ربط المستخدم
   ============================================================ */

async function signIn(provider, profile) {
  const now = new Date().toISOString();
  const email = String(profile.email || '').trim().toLowerCase();
  if (!profile.providerId || !email) {
    const e = new Error('missing profile data');
    e.code = 'email';
    throw e;
  }

  // 1) حساب مرتبط بهذا المزوّد من قبل
  const linked = await db.get(
    `SELECT u.* FROM oauth_accounts a JOIN users u ON u.id = a.user_id
      WHERE a.provider = ? AND a.provider_user_id = ?`,
    [provider, profile.providerId]
  );

  if (linked) {
    if (!linked.is_active) {
      const e = new Error('account disabled');
      e.code = 'inactive';
      throw e;
    }
    await db.run('UPDATE users SET last_login_at = ? WHERE id = ?', [now, linked.id]);
    return linked;
  }

  // 2) حساب محلي بنفس البريد → نربطه بالمزوّد وندخله
  let user = await db.get('SELECT * FROM users WHERE email = ?', [email]);

  if (user) {
    if (!user.is_active) {
      const e = new Error('account disabled');
      e.code = 'inactive';
      throw e;
    }
    await db.run('UPDATE users SET last_login_at = ? WHERE id = ?', [now, user.id]);
  } else {
    // 3) مستخدم جديد: حساب طالب مجاني بدون كلمة مرور (قيمة غير صالحة للتحقق = لا يمكن الدخول بكلمة مرور)
    const name = String(profile.name || email.split('@')[0]).trim().slice(0, 50) || 'طالب';
    const id = await db.insert(
      `INSERT INTO users (name, email, password_hash, role, plan, created_at, last_login_at)
       VALUES (?, ?, ?, 'student', 'free', ?, ?)`,
      [name, email, `oauth$${crypto.randomBytes(24).toString('hex')}`, now, now]
    );
    user = await db.get('SELECT * FROM users WHERE id = ?', [id]);
  }

  await db.insertIgnore(
    `INSERT INTO oauth_accounts (provider, provider_user_id, user_id, email, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    [provider, profile.providerId, user.id, email, now],
    'provider, provider_user_id'
  );

  return user;
}

module.exports = {
  PROVIDERS,
  getCredentials,
  setCredentials,
  getSetting,
  setSetting,
  readSettings,
  callbackUrl,
  publicProviders,
  describe,
  createState,
  consumeState,
  buildAuthUrl,
  exchangeCode,
  fetchProfile,
  signIn,
};
