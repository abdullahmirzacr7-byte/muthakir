'use strict';

/** مسارات الاختبارات للطالب: قائمة → عرض → تسليم وتصحيح → محاولاتي */
const express = require('express');
const db = require('../db');
const access = require('../access');
const quiz = require('../quiz');
const { needAuth, gradeStageFilter } = require('./helpers');

const router = express.Router();
const nowIso = () => new Date().toISOString();

async function statusFor(req) {
  const trialDays = await access.getTrialDays();
  return access.computeStatus(req.user, trialDays);
}

// رسالة الحجب تفرّق بين انتهاء التجربة المجانية وانتهاء الاشتراك المدفوع (تقرير التدقيق 011)
const paywall = (res, status) =>
  res.status(403).json({
    error: status?.subscriptionExpired
      ? 'انتهى اشتراكك المميّز — جدّده برمز الاشتراك.'
      : 'هذا الاختبار للمشتركين المميزين — فعّل رمز الاشتراك.',
    code: 'paywall',
    status,
  });

/* ---------- قائمة الاختبارات ---------- */

router.get('/quizzes', needAuth, async (req, res) => {
  const status = await statusFor(req);
  const full = access.hasFullAccess(status);

  let sql = `SELECT q.id, q.subject_id, q.lesson_id, q.title, q.description, q.time_limit_min, q.pass_score, q.category, q.is_pro,
                    s.name AS subject_name, s.icon AS subject_icon, l.title AS lesson_title,
                    (SELECT COUNT(*) FROM questions qq WHERE qq.quiz_id = q.id) AS questions_count,
                    (SELECT COUNT(*) FROM quiz_attempts a WHERE a.quiz_id = q.id AND a.user_id = ?) AS my_attempts,
                    (SELECT MAX(a.percent) FROM quiz_attempts a WHERE a.quiz_id = q.id AND a.user_id = ?) AS best_percent
               FROM quizzes q
               LEFT JOIN subjects s ON s.id = q.subject_id
               LEFT JOIN lessons l ON l.id = q.lesson_id
              WHERE q.is_published = TRUE`;
  const params = [req.user.id, req.user.id];
  // فلتر الصف الافتراضي (تقرير التدقيق 001): صف الطالب ما لم يُمرَّر ?stage= أو ?all=1 صراحة
  const gradeStage = gradeStageFilter(req);
  if (gradeStage) {
    sql += ' AND s.stage = ?'; // الاختبارات بلا مادة تُخفى حين يُفعَّل فلتر الصف
    params.push(gradeStage);
  }
  if (req.query.subject_id) {
    sql += ' AND q.subject_id = ?';
    params.push(Number(req.query.subject_id));
  }
  if (req.query.lesson_id) {
    sql += ' AND q.lesson_id = ?';
    params.push(Number(req.query.lesson_id));
  }
  if (req.query.category) {
    sql += ' AND q.category = ?';
    params.push(String(req.query.category));
  }
  sql += ' ORDER BY q.id DESC';

  const rows = await db.all(sql, params);
  res.json({
    status,
    quizzes: rows.map((q) => ({
      id: q.id,
      title: q.title,
      description: q.description,
      subjectId: q.subject_id,
      subjectName: q.subject_name || null,
      subjectIcon: q.subject_icon || null,
      lessonId: q.lesson_id,
      lessonTitle: q.lesson_title || null,
      timeLimitMin: q.time_limit_min,
      passScore: q.pass_score,
      category: q.category || 'practice',
      isPro: !!q.is_pro,
      locked: !full && !!q.is_pro,
      questionsCount: q.questions_count,
      myAttempts: q.my_attempts,
      bestPercent: q.best_percent === null || q.best_percent === undefined ? null : q.best_percent,
    })),
  });
});

/* ---------- عرض اختبار ---------- */

router.get('/quizzes/:id', needAuth, async (req, res) => {
  const status = await statusFor(req);
  const full = access.hasFullAccess(status);

  const q = await db.get(
    `SELECT q.*, s.name AS subject_name, s.icon AS subject_icon, l.title AS lesson_title
       FROM quizzes q
       LEFT JOIN subjects s ON s.id = q.subject_id
       LEFT JOIN lessons l ON l.id = q.lesson_id
      WHERE q.id = ? AND q.is_published = TRUE`,
    [req.params.id]
  );
  if (!q) return res.status(404).json({ error: 'الاختبار غير موجود.' });
  if (!full && q.is_pro) return paywall(res, status);

  const questions = await db.all(
    'SELECT id, type, text, options, points FROM questions WHERE quiz_id = ? ORDER BY sort_order ASC, id ASC',
    [q.id]
  );
  const attempts = await db.all(
    'SELECT id, percent, passed, score, max_score, finished_at FROM quiz_attempts WHERE quiz_id = ? AND user_id = ? ORDER BY id DESC LIMIT 5',
    [q.id, req.user.id]
  );

  res.json({
    status,
    quiz: {
      id: q.id,
      title: q.title,
      description: q.description,
      subjectId: q.subject_id,
      subjectName: q.subject_name || null,
      subjectIcon: q.subject_icon || null,
      lessonId: q.lesson_id,
      lessonTitle: q.lesson_title || null,
      timeLimitMin: q.time_limit_min,
      passScore: q.pass_score,
      category: q.category || 'practice',
      isPro: !!q.is_pro,
    },
    questions: questions.map(quiz.publicQuestion),
    attempts: attempts.map((a) => ({
      id: a.id, percent: a.percent, passed: !!a.passed, score: a.score, maxScore: a.max_score, finishedAt: a.finished_at,
    })),
  });
});

/* ---------- تسليم الاختبار ---------- */

router.post('/quizzes/:id/submit', needAuth, async (req, res) => {
  const status = await statusFor(req);
  const full = access.hasFullAccess(status);

  const q = await db.get('SELECT * FROM quizzes WHERE id = ? AND is_published = TRUE', [req.params.id]);
  if (!q) return res.status(404).json({ error: 'الاختبار غير موجود.' });
  if (!full && q.is_pro) return paywall(res, status);

  const questions = await db.all(
    'SELECT id, type, text, options, answer, explanation, points FROM questions WHERE quiz_id = ? ORDER BY sort_order ASC, id ASC',
    [q.id]
  );
  if (!questions.length) return res.status(400).json({ error: 'هذا الاختبار لا يحتوي أسئلة بعد.' });

  const answers = req.body && typeof req.body.answers === 'object' && req.body.answers ? req.body.answers : {};
  const result = quiz.gradeAttempt(questions, answers);
  const passed = result.percent >= Number(q.pass_score || 50);
  const now = nowIso();

  // بداية المحاولة الفعلية: يرسلها العميل عند فتح الاختبار (startedAt) — تُقبل فقط إذا كانت
  // timestamp صالحًا ليس في المستقبل ولا أقدم من 24 ساعة، وإلا تُسقَط إلى وقت التسليم
  let started = now;
  const raw = String(req.body?.startedAt || '');
  const t = new Date(raw);
  if (raw && !Number.isNaN(t.getTime())) {
    const ms = t.getTime();
    if (ms <= Date.now() && ms >= Date.now() - 24 * 3600 * 1000) started = t.toISOString();
  }

  const attemptId = await db.insert(
    `INSERT INTO quiz_attempts (quiz_id, user_id, started_at, finished_at, score, max_score, percent, passed, answers)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [q.id, req.user.id, started, now, result.score, result.maxScore, result.percent, passed, JSON.stringify(answers).slice(0, 50000)]
  );

  res.json({
    ok: true,
    attemptId,
    score: result.score,
    maxScore: result.maxScore,
    percent: result.percent,
    passed,
    passScore: q.pass_score,
    details: result.details,
  });
});

/* ---------- محاولاتي ---------- */

router.get('/quizzes/:id/attempts', needAuth, async (req, res) => {
  const rows = await db.all(
    'SELECT id, score, max_score, percent, passed, finished_at FROM quiz_attempts WHERE quiz_id = ? AND user_id = ? ORDER BY id DESC LIMIT 50',
    [req.params.id, req.user.id]
  );
  res.json({
    attempts: rows.map((a) => ({
      id: a.id, score: a.score, maxScore: a.max_score, percent: a.percent, passed: !!a.passed, finishedAt: a.finished_at,
    })),
  });
});

module.exports = router;
