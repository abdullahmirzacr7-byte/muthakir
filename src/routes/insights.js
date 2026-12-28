'use strict';

/**
 * مسارات ذكية للطالب: التقدّم، تحليل نقاط الضعف، والبحث الداخلي.
 *   GET /api/me/insights  → تقدّم لكل مادة + أكثر الأسئلة التي تخطئ فيها + آخر المحاولات
 *   GET /api/search?q=... → بحث في الدروس والاختبارات
 */

const express = require('express');
const db = require('../db');
const access = require('../access');
const quizLib = require('../quiz');
const { needAuth, gradeStageFilter } = require('./helpers');

const router = express.Router();

async function statusFor(req) {
  const trialDays = await access.getTrialDays();
  return access.computeStatus(req.user, trialDays);
}

/* ---------- التقدّم ونقاط الضعف ---------- */

router.get('/me/insights', needAuth, async (req, res) => {
  const status = await statusFor(req);
  const userId = req.user.id;

  // تقدّم كل مادة (عدد الدروس المكتملة من الإجمالي) — محصورة بصف الطالب افتراضيًا (تقرير التدقيق 022)
  const gradeStage = gradeStageFilter(req);
  const gradeCond = gradeStage ? 'AND s.stage = ?' : '';
  const gradeParams = gradeStage ? [gradeStage] : [];
  const progress = await db.all(
    `SELECT s.id, s.name, s.icon, s.color,
            COUNT(l.id) AS total,
            SUM(CASE WHEN lp.user_id IS NOT NULL THEN 1 ELSE 0 END) AS done
       FROM subjects s
       JOIN units u ON u.subject_id = s.id AND u.is_published = TRUE
       JOIN lessons l ON l.unit_id = u.id AND l.is_published = TRUE
       LEFT JOIN lesson_progress lp ON lp.lesson_id = l.id AND lp.user_id = ?
      WHERE s.is_published = TRUE ${gradeCond}
      GROUP BY s.id, s.name, s.icon, s.color, s.sort_order
      ORDER BY s.sort_order ASC, s.id ASC`,
    [userId, ...gradeParams]
  );

  const agg = await db.get(
    `SELECT COUNT(*) AS attempts, AVG(percent) AS avg_percent, MAX(percent) AS best_percent
       FROM quiz_attempts WHERE user_id = ?`,
    [userId]
  );

  const attempts = await db.all(
    `SELECT qa.id, qa.quiz_id, qa.percent, qa.passed, qa.finished_at, qa.answers,
            q.title AS quiz_title, q.category AS quiz_category, q.subject_id
       FROM quiz_attempts qa
       JOIN quizzes q ON q.id = qa.quiz_id
      WHERE qa.user_id = ?
      ORDER BY qa.finished_at DESC
      LIMIT 30`,
    [userId]
  );

  // نُعيد التصحيح لكل محاولة لمعرفة الأسئلة التي أخطأ فيها الطالب
  const quizCache = new Map();
  const wrongByQuestion = new Map(); // questionId → {wrongs, seen, ...meta}

  for (const a of attempts) {
    let quiz = quizCache.get(a.quiz_id);
    if (!quiz) {
      const questions = await db.all(
        'SELECT id, type, text, options, answer, explanation, points FROM questions WHERE quiz_id = ?',
        [a.quiz_id]
      );
      quiz = questions;
      quizCache.set(a.quiz_id, quiz);
    }
    if (!quiz.length) continue;
    let answers = {};
    try { answers = JSON.parse(a.answers || '{}') || {}; } catch {}
    const result = quizLib.gradeAttempt(quiz, answers);
    for (const d of result.details) {
      const q = quiz.find((x) => x.id === d.questionId);
      if (!q) continue;
      let rec = wrongByQuestion.get(q.id);
      if (!rec) {
        rec = {
          questionId: q.id,
          text: q.text,
          explanation: q.explanation || '',
          quizId: a.quiz_id,
          quizTitle: a.quiz_title,
          quizCategory: a.quiz_category,
          wrongs: 0,
          seen: 0,
        };
        wrongByQuestion.set(q.id, rec);
      }
      rec.seen += 1;
      if (!d.correct) rec.wrongs += 1;
    }
  }

  const weak = [...wrongByQuestion.values()]
    .filter((x) => x.wrongs > 0)
    .sort((a, b) => b.wrongs - a.wrongs || b.seen - a.seen || a.questionId - b.questionId)
    .slice(0, 8);

  res.json({
    status,
    progress: progress.map((p) => ({
      id: p.id,
      name: p.name,
      icon: p.icon,
      color: p.color,
      total: Number(p.total) || 0,
      done: Number(p.done) || 0,
      percent: Number(p.total) > 0 ? Math.round((Number(p.done) / Number(p.total)) * 100) : 0,
    })),
    quizzes: {
      attempts: Number(agg.attempts) || 0,
      avgPercent: agg.avg_percent === null || agg.avg_percent === undefined ? null : Math.round(Number(agg.avg_percent)),
      bestPercent: agg.best_percent === null || agg.best_percent === undefined ? null : Math.round(Number(agg.best_percent)),
    },
    weak,
    recent: attempts.slice(0, 5).map((a) => ({
      id: a.id,
      quizId: a.quiz_id,
      quizTitle: a.quiz_title,
      percent: a.percent,
      passed: !!a.passed,
      finishedAt: a.finished_at,
    })),
  });
});

/* ---------- البحث الداخلي ---------- */

const escapeLike = (s) => String(s).replace(/[\\%_]/g, (m) => `\\${m}`);

router.get('/search', needAuth, async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 80);
  const status = await statusFor(req);
  if (q.length < 2) return res.json({ status, q, lessons: [], quizzes: [], subjects: [] });

  const like = `%${escapeLike(q)}%`;
  // البحث محصور بصف الطالب افتراضيًا (نفس منطق بقية الأقسام — تقرير التدقيق 001)
  const gradeStage = gradeStageFilter(req);
  const gradeCond = gradeStage ? 'AND s.stage = ?' : '';
  // استعلام المواد في البحث بلا alias (FROM subjects مباشرة) — شرطه على stage فقط
  const gradeCondSubjects = gradeStage ? 'AND stage = ?' : '';
  const gradeParams = gradeStage ? [gradeStage] : [];
  // الاختبارات: LEFT JOIN — الاختبارات بلا مادة تظهر في نتائج البحث دائمًا (لا يمكن إسنادها لصف)،
  // أما المربوطة بمادة فتُفلتر بصفها (تقرير: «البحث يستبعد اختبارات بلا مادة»)
  const quizGradeCond = gradeStage ? 'AND (s.id IS NULL OR s.stage = ?)' : '';

  const lessons = await db.all(
    `SELECT l.id, l.title, l.is_free, u.title AS unit_title, s.id AS subject_id, s.name AS subject_name, s.icon AS subject_icon
       FROM lessons l
       JOIN units u ON u.id = l.unit_id AND u.is_published = TRUE
       JOIN subjects s ON s.id = u.subject_id AND s.is_published = TRUE
      WHERE l.is_published = TRUE ${gradeCond}
        AND (LOWER(l.title) LIKE LOWER(?) ESCAPE '\\' OR LOWER(l.content) LIKE LOWER(?) ESCAPE '\\')
      ORDER BY CASE WHEN LOWER(l.title) LIKE LOWER(?) ESCAPE '\\' THEN 0 ELSE 1 END, s.sort_order ASC, u.sort_order ASC, l.sort_order ASC
      LIMIT 25`,
    [...gradeParams, like, like, like]
  );

  const quizzes = await db.all(
    `SELECT q.id, q.title, q.category, q.time_limit_min, s.id AS subject_id, s.name AS subject_name, s.icon AS subject_icon,
            (SELECT COUNT(*) FROM questions qq WHERE qq.quiz_id = q.id) AS questions_count
       FROM quizzes q
       LEFT JOIN subjects s ON s.id = q.subject_id AND s.is_published = TRUE
      WHERE q.is_published = TRUE ${quizGradeCond} AND LOWER(q.title) LIKE LOWER(?) ESCAPE '\\'
      ORDER BY s.sort_order ASC, q.id ASC
      LIMIT 15`,
    [...gradeParams, like]
  );

  const subjects = await db.all(
    `SELECT id, name, icon, color, stage FROM subjects
      WHERE is_published = TRUE ${gradeCondSubjects} AND LOWER(name) LIKE LOWER(?) ESCAPE '\\'
      ORDER BY sort_order ASC, id ASC LIMIT 8`,
    [...gradeParams, like]
  );

  const full = access.hasFullAccess(status);
  res.json({
    status,
    q,
    lessons: lessons.map((l) => ({ ...l, locked: !full && !l.is_free })),
    quizzes: quizzes.map((x) => ({
      id: x.id,
      title: x.title,
      category: x.category,
      timeLimitMin: x.time_limit_min,
      questionsCount: Number(x.questions_count) || 0,
      subjectId: x.subject_id,
      subjectName: x.subject_name,
      subjectIcon: x.subject_icon,
      locked: false,
    })),
    subjects,
  });
});

module.exports = router;
