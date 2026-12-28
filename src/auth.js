'use strict';

const crypto = require('node:crypto');
const db = require('./db');

const SESSION_DAYS = 30;
const COOKIE_NAME = 'mz_sid';

/* ---------- كلمات المرور (scrypt) ---------- */

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = crypto.scryptSync(String(plain).normalize('NFKC'), salt, 64).toString('hex');
  return `scrypt$${salt}$${key}`;
}

function verifyPassword(plain, stored) {
  try {
    const [alg, salt, key] = String(stored).split('$');
    if (alg !== 'scrypt' || !salt || !key) return false;
    const got = crypto.scryptSync(String(plain).normalize('NFKC'), salt, 64);
    const want = Buffer.from(key, 'hex');
    return got.length === want.length && crypto.timingSafeEqual(got, want);
  } catch {
    return false;
  }
}

/* ---------- الجلسات ---------- */

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 86400 * 1000);
  await db.run(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    [sha256(token), userId, now.toISOString(), expires.toISOString()]
  );
  return { token, maxAgeSec: SESSION_DAYS * 86400 };
}

async function destroySession(token) {
  if (!token) return;
  await db.run('DELETE FROM sessions WHERE token_hash = ?', [sha256(token)]);
}

async function userFromToken(token) {
  if (!token) return null;
  const row = await db.get(
    `SELECT u.id, u.name, u.email, u.role, u.plan, u.plan_expires_at, u.trial_ends_at, u.is_active, u.created_at,
            u.last_login_at, u.grade, s.expires_at AS session_expires
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?`,
    [sha256(token)]
  );
  if (!row) return null;
  if (new Date(row.session_expires).getTime() < Date.now() || !row.is_active) {
    await destroySession(token);
    return null;
  }
  return row;
}

function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie;
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
  }
  return out;
}

/** secure = true تضيف خاصية Secure للكوكي (عند الاتصال عبر HTTPS) */
function setSessionCookie(res, token, maxAgeSec, secure = false) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure ? '; Secure' : ''}`
  );
}

function clearSessionCookie(res, secure = false) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`);
}

/**
 * حذف الجلسات المنتهية من جدول sessions (تعمل بنفس الطريقة على PostgreSQL و SQLite
 * لأن expires_at نص ISO-8601 وقارنه النصي متطابق على المحركين).
 * تُستدعى عند إقلاع الخادم ودوريًا كل ساعة — تقرير التدقيق: «الجلسات المنتهية لا تُحذف».
 */
async function cleanupExpiredSessions() {
  const r = await db.run('DELETE FROM sessions WHERE expires_at < ?', [new Date().toISOString()]);
  return r?.changes ?? 0;
}

function publicUser(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    plan: u.plan,
    planExpiresAt: u.plan_expires_at || null,
    grade: u.grade || null, // الصف الدراسي (اسم المرحلة من الكتالوج) — null للمسجلين قديمًا
    createdAt: u.created_at,
  };
}

module.exports = {
  COOKIE_NAME,
  hashPassword,
  verifyPassword,
  createSession,
  destroySession,
  userFromToken,
  parseCookies,
  setSessionCookie,
  clearSessionCookie,
  cleanupExpiredSessions,
  publicUser,
};
