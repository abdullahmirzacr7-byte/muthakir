'use strict';

/** الاشتراكات: تفعيل الرموز (للطالب) + إدارة الرموز والإعدادات (للمدير) */
const express = require('express');
const crypto = require('node:crypto');
const db = require('../db');
const auth = require('../auth');
const access = require('../access');
const settings = require('../settings');
const { needAuth, needAdmin } = require('./helpers');

const router = express.Router();
const nowIso = () => new Date().toISOString();

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // بلا حروف/أرقام ملتبسة (0/O, 1/I)

function randomCode() {
  const bytes = crypto.randomBytes(12);
  let out = '';
  for (let i = 0; i < 12; i++) {
    if (i > 0 && i % 4 === 0) out += '-';
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `MZK-${out}`;
}

/* ============================================================
   الطالب: تفعيل رمز الاشتراك
   ============================================================ */

router.post('/subscription/redeem', needAuth, async (req, res) => {
  const raw = String(req.body?.code ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');

  if (!raw) return res.status(400).json({ error: 'أدخل رمز التفعيل.' });
  if (raw.length > 64) return res.status(400).json({ error: 'الرمز غير صحيح.' });

  const code = await db.get('SELECT * FROM codes WHERE code = ?', [raw]);
  if (!code) return res.status(404).json({ error: 'الرمز غير صحيح.' });
  if (!code.active) return res.status(400).json({ error: 'هذا الرمز مُوقَف.' });
  if (Number(code.used_count) >= Number(code.max_uses))
    return res.status(400).json({ error: 'هذا الرمز استُنفد استخدامه.' });

  const already = await db.get('SELECT 1 AS x FROM code_redemptions WHERE code_id = ? AND user_id = ?', [
    code.id, req.user.id,
  ]);
  if (already) return res.status(400).json({ error: 'استخدمت هذا الرمز من قبل.' });

  // حجز استخدام ذرّي: يزيد العداد فقط إذا بقي مجال
  const claim = await db.run(
    'UPDATE codes SET used_count = used_count + 1 WHERE id = ? AND active = TRUE AND used_count < max_uses',
    [code.id]
  );
  if (!claim.changes) return res.status(400).json({ error: 'هذا الرمز استُنفد استخدامه.' });

  try {
    await db.run('INSERT INTO code_redemptions (code_id, user_id, redeemed_at) VALUES (?, ?, ?)', [
      code.id, req.user.id, nowIso(),
    ]);
  } catch {
    await db.run('UPDATE codes SET used_count = used_count - 1 WHERE id = ?', [code.id]);
    return res.status(400).json({ error: 'استخدمت هذا الرمز من قبل.' });
  }

  const days = Math.max(1, Number(code.duration_days) || 30);
  const expiresAt = access.extendExpiry(req.user, days);
  await db.run("UPDATE users SET plan = 'pro', plan_expires_at = ? WHERE id = ?", [expiresAt, req.user.id]);

  const updated = await db.get('SELECT * FROM users WHERE id = ?', [req.user.id]);
  const trialDays = await access.getTrialDays();
  res.json({
    ok: true,
    addedDays: days,
    user: auth.publicUser(updated),
    status: access.computeStatus(updated, trialDays),
  });
});

/* ============================================================
   المدير: الرموز
   ============================================================ */

router.get('/admin/codes', needAdmin, async (req, res) => {
  const q = String(req.query.q ?? '').trim().toUpperCase();
  let rows;
  if (q) {
    rows = await db.all('SELECT * FROM codes WHERE code LIKE ? ORDER BY id DESC LIMIT 200', [`%${q}%`]);
  } else {
    rows = await db.all('SELECT * FROM codes ORDER BY id DESC LIMIT 300');
  }
  const reds = await db.all(
    `SELECT r.code_id, r.redeemed_at, u.name AS user_name, u.email AS user_email
       FROM code_redemptions r JOIN users u ON u.id = r.user_id
      ORDER BY r.redeemed_at DESC LIMIT 500`
  );
  res.json({
    codes: rows.map((c) => ({
      id: c.id,
      code: c.code,
      plan: c.plan,
      durationDays: c.duration_days,
      maxUses: c.max_uses,
      usedCount: c.used_count,
      active: !!c.active,
      createdAt: c.created_at,
      redemptions: reds
        .filter((r) => r.code_id === c.id)
        .map((r) => ({ userName: r.user_name, userEmail: r.user_email, redeemedAt: r.redeemed_at })),
    })),
  });
});

router.post('/admin/codes', needAdmin, async (req, res) => {
  const count = Math.min(Math.max(parseInt(req.body?.count, 10) || 1, 1), 100);
  const days = Math.min(Math.max(parseInt(req.body?.durationDays, 10) || 30, 1), 3650);
  const maxUses = Math.min(Math.max(parseInt(req.body?.maxUses, 10) || 1, 1), 10000);

  const created = [];
  for (let i = 0; i < count; i++) {
    let inserted = false;
    for (let attempt = 0; attempt < 5 && !inserted; attempt++) {
      const code = randomCode();
      try {
        await db.run(
          `INSERT INTO codes (code, plan, duration_days, max_uses, used_count, active, created_by, created_at)
           VALUES (?, 'pro', ?, ?, 0, TRUE, ?, ?)`,
          [code, days, maxUses, req.user.id, nowIso()]
        );
        created.push(code);
        inserted = true;
      } catch {
        /* تعارض نادر في الرمز — نعيد المحاولة */
      }
    }
    if (!inserted) return res.status(500).json({ error: 'تعذّر توليد رمز فريد.' });
  }
  res.status(201).json({ created, durationDays: days, maxUses });
});

router.post('/admin/codes/:id/revoke', needAdmin, async (req, res) => {
  const r = await db.run('UPDATE codes SET active = FALSE WHERE id = ?', [req.params.id]);
  if (!r.changes) return res.status(404).json({ error: 'الرمز غير موجود.' });
  res.json({ ok: true });
});

router.post('/admin/codes/:id/activate', needAdmin, async (req, res) => {
  const r = await db.run('UPDATE codes SET active = TRUE WHERE id = ?', [req.params.id]);
  if (!r.changes) return res.status(404).json({ error: 'الرمز غير موجود.' });
  res.json({ ok: true });
});

router.delete('/admin/codes/:id', needAdmin, async (req, res) => {
  const r = await db.run('DELETE FROM codes WHERE id = ?', [req.params.id]);
  if (!r.changes) return res.status(404).json({ error: 'الرمز غير موجود.' });
  res.json({ ok: true });
});

/* ============================================================
   المدير: إعدادات الاشتراك
   ============================================================ */

router.get('/admin/settings', needAdmin, async (req, res) => {
  res.json({ trialDays: await access.getTrialDays() });
});

router.post('/admin/settings', needAdmin, async (req, res) => {
  const trialDays = parseInt(req.body?.trialDays, 10);
  if (!Number.isFinite(trialDays) || trialDays < 1 || trialDays > 365) {
    return res.status(400).json({ error: 'مدة التجربة يجب أن تكون بين 1 و 365 يومًا.' });
  }
  await settings.setSetting('trialDays', String(trialDays));
  res.json({ trialDays: await access.getTrialDays() });
});

/* المدير: قائمة المشتركين المميزين */
router.get('/admin/subscribers', needAdmin, async (req, res) => {
  const rows = await db.all(
    `SELECT id, name, email, plan, plan_expires_at, created_at FROM users
      WHERE plan = 'pro' AND role = 'student' ORDER BY plan_expires_at DESC NULLS LAST LIMIT 300`
  );
  res.json({ subscribers: rows });
});

module.exports = router;
