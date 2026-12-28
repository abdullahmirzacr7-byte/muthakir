'use strict';

/**
 * منطق الاشتراك والتجربة:
 *   - المستخدم الجديد: تجربة مجانية كاملة لمدة trialDays (افتراضي 7 أيام) من تاريخ التسجيل.
 *   - بعد انتهاء التجربة: الحساب "expired" — يقدر يدخل ويشوف المحتوى المجاني (is_free) فقط،
 *     ويحتاج رمز تفعيل (plan=pro + plan_expires_at) لإكمال الدراسة.
 *   - المدير: وصول كامل دائمًا.
 */

const settings = require('./settings');

const DEFAULT_TRIAL_DAYS = 7;
const DAY_MS = 86400000;

async function getTrialDays() {
  const v = Number(await settings.getSetting('trialDays'));
  return Number.isFinite(v) && v >= 1 && v <= 365 ? Math.floor(v) : DEFAULT_TRIAL_DAYS;
}

/** تاريخ انتهاء التجربة لمستخدم (يُحسب من created_at لو العمود فارغ) */
function trialEndsAt(user, trialDays) {
  if (user.trial_ends_at) return user.trial_ends_at;
  const created = Date.parse(user.created_at || '');
  if (!Number.isFinite(created)) return null;
  return new Date(created + trialDays * DAY_MS).toISOString();
}

/** حالة الوصول الحالية للمستخدم */
function computeStatus(user, trialDays) {
  const nowMs = Date.now();

  if (user.role === 'admin') {
    return {
      plan: 'pro', access: 'full', isAdmin: true,
      trialEndsAt: null, expiresAt: null, daysLeft: null,
    };
  }

  // مشترك مميز: pro مع تاريخ انتهاء مستقبلي (أو بلا تاريخ = دائم)
  if (user.plan === 'pro') {
    if (!user.plan_expires_at) {
      return { plan: 'pro', access: 'full', isAdmin: false, trialEndsAt: null, expiresAt: null, daysLeft: null };
    }
    const expMs = Date.parse(user.plan_expires_at);
    if (Number.isFinite(expMs) && expMs > nowMs) {
      return {
        plan: 'pro', access: 'full', isAdmin: false,
        trialEndsAt: null, expiresAt: user.plan_expires_at,
        daysLeft: Math.ceil((expMs - nowMs) / DAY_MS),
      };
    }
  }

  // تجربة مجانية
  const trialMs = Date.parse(trialEndsAt(user, trialDays) || '');
  if (Number.isFinite(trialMs) && trialMs > nowMs) {
    return {
      plan: 'free', access: 'trial', isAdmin: false,
      trialEndsAt: new Date(trialMs).toISOString(), expiresAt: null,
      daysLeft: Math.ceil((trialMs - nowMs) / DAY_MS),
    };
  }

  // منتهي — يحتاج تفعيل. نفرّق بين انتهاء التجربة المجانية وانتهاء الاشتراك المدفوع
  // (plan يبقى 'pro' في القاعدة بعد الانتهاء — تقرير التدقيق 011)
  return {
    plan: 'free', access: 'expired', isAdmin: false,
    subscriptionExpired: user.plan === 'pro',
    trialEndsAt: Number.isFinite(trialMs) ? new Date(trialMs).toISOString() : null,
    expiresAt: null, daysLeft: 0,
  };
}

/** هل يملك المستخدم وصولًا للمحتوى المدفوع؟ */
function hasFullAccess(status) {
  return status.access === 'full' || status.access === 'trial';
}

/** حساب تاريخ الانتهاء الجديد عند تفعيل رمز (يُضاف فوق ما تبقّى من اشتراك سارٍ) */
function extendExpiry(user, durationDays) {
  const nowMs = Date.now();
  const current = user.plan === 'pro' && user.plan_expires_at ? Date.parse(user.plan_expires_at) : NaN;
  const base = Number.isFinite(current) && current > nowMs ? current : nowMs;
  return new Date(base + durationDays * DAY_MS).toISOString();
}

module.exports = {
  DEFAULT_TRIAL_DAYS,
  DAY_MS,
  getTrialDays,
  trialEndsAt,
  computeStatus,
  hasFullAccess,
  extendExpiry,
};
