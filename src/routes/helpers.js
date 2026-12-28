'use strict';

function needAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'يجب تسجيل الدخول أولًا.' });
  next();
}

function needAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'يجب تسجيل الدخول أولًا.' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'هذه الصفحة للمدير فقط.' });
  next();
}

/**
 * فلتر الصف الدراسي الافتراضي لاستعلامات الطالب (تقرير التدقيق 001):
 *   - ?stage=<اسم الصف>  → فلترة صريحة بهذا الصف (اختيار المستخدم من الشرائح)
 *   - ?all=1             → «الكل»: تعطيل الفلتر الافتراضي لاستعراض بقية الصفوف
 *   - غير ذلك            → صف الطالب المحفوظ في حسابه (users.grade)، أو بلا فلتر إن لم يحدّد صفه
 * تُرجع اسم الصف للفلترة، أو '' لعدم الفلترة.
 */
function gradeStageFilter(req) {
  const stage = String(req.query.stage || '').trim();
  if (stage) return stage;
  const all = ['1', 'true'].includes(String(req.query.all || '').toLowerCase());
  if (all) return '';
  return String(req.user?.grade || '').trim();
}

module.exports = { needAuth, needAdmin, gradeStageFilter };
