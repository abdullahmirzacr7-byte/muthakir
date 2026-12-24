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

module.exports = { needAuth, needAdmin };
