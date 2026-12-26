'use strict';

/** إدارة الاختبارات والأسئلة (للمدير) */
const express = require('express');
const db = require('../db');
const quiz = require('../quiz');
const { needAdmin } = require('./helpers');

const router = express.Router();
router.use(needAdmin);

const nowIso = () => new Date().toISOString();
const str = (v, max = 5000) => String(v ?? '').trim().slice(0, max);
const CATEGORIES = ['practice', 'monthly', 'final', 'review'];
const bool = (v) => v === true || v === 1 || v === '1' || v === 'true' || v === 'on';
const int = (v, d = 0) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : d;
};

async function quizRow(id) {
  return db.get('SELECT * FROM quizzes WHERE id = ?', [id]);
}

const withBooleans = (q) => (q ? { ...q, isPro: !!q.is_pro, isPublished: !!q.is_published } : q);

/* ---------- قائمة الاختبارات ---------- */

router.get('/quizzes', async (req, res) => {
  const rows = await db.all(
    `SELECT q.*, s.name AS subject_name, l.title AS lesson_title,
            (SELECT COUNT(*) FROM questions qq WHERE qq.quiz_id = q.id) AS questions_count,
            (SELECT COUNT(*) FROM quiz_attempts a WHERE a.quiz_id = q.id) AS attempts_count
       FROM quizzes q
       LEFT JOIN subjects s ON s.id = q.subject_id
       LEFT JOIN lessons l ON l.id = q.lesson_id
      ORDER BY q.id DESC`
  );
  res.json({ quizzes: rows.map(withBooleans) });
});

router.post('/quizzes', async (req, res) => {
  const title = str(req.body?.title, 200);
  if (title.length < 2) return res.status(400).json({ error: 'عنوان الاختبار مطلوب.' });
  const now = nowIso();
  const category = CATEGORIES.includes(req.body?.category) ? req.body.category : 'practice';
  const id = await db.insert(
    `INSERT INTO quizzes (subject_id, lesson_id, title, description, time_limit_min, pass_score, category, is_pro, is_published, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      req.body?.subjectId ? int(req.body.subjectId) : null,
      req.body?.lessonId ? int(req.body.lessonId) : null,
      title,
      str(req.body?.description, 1000),
      Math.min(Math.max(int(req.body?.timeLimitMin, 0), 0), 600),
      Math.min(Math.max(int(req.body?.passScore, 50), 0), 100),
      category,
      req.body?.isPro === undefined ? false : bool(req.body.isPro),
      req.body?.isPublished === undefined ? true : bool(req.body.isPublished),
      now, now,
    ]
  );
  res.status(201).json({ quiz: withBooleans(await quizRow(id)) });
});

router.get('/quizzes/:id', async (req, res) => {
  const q = await quizRow(req.params.id);
  if (!q) return res.status(404).json({ error: 'الاختبار غير موجود.' });
  const questions = await db.all(
    'SELECT * FROM questions WHERE quiz_id = ? ORDER BY sort_order ASC, id ASC',
    [q.id]
  );
  res.json({
    quiz: withBooleans(q),
    questions: questions.map((x) => ({
      ...x,
      options: quiz.parseJson(x.options, []),
      answer: quiz.parseJson(x.answer, []),
    })),
  });
});

router.patch('/quizzes/:id', async (req, res) => {
  const q = await quizRow(req.params.id);
  if (!q) return res.status(404).json({ error: 'الاختبار غير موجود.' });
  const f = {};
  if (req.body?.title !== undefined) {
    const t = str(req.body.title, 200);
    if (t.length < 2) return res.status(400).json({ error: 'عنوان الاختبار مطلوب.' });
    f.title = t;
  }
  if (req.body?.description !== undefined) f.description = str(req.body.description, 1000);
  if (req.body?.subjectId !== undefined) f.subject_id = req.body.subjectId ? int(req.body.subjectId) : null;
  if (req.body?.lessonId !== undefined) f.lesson_id = req.body.lessonId ? int(req.body.lessonId) : null;
  if (req.body?.timeLimitMin !== undefined) f.time_limit_min = Math.min(Math.max(int(req.body.timeLimitMin, 0), 0), 600);
  if (req.body?.passScore !== undefined) f.pass_score = Math.min(Math.max(int(req.body.passScore, 50), 0), 100);
  if (req.body?.category !== undefined) {
    if (!CATEGORIES.includes(req.body.category)) return res.status(400).json({ error: 'تصنيف غير صحيح.' });
    f.category = req.body.category;
  }
  if (req.body?.isPro !== undefined) f.is_pro = bool(req.body.isPro);
  if (req.body?.isPublished !== undefined) f.is_published = bool(req.body.isPublished);
  f.updated_at = nowIso();

  const keys = Object.keys(f);
  await db.run(`UPDATE quizzes SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...keys.map((k) => f[k]), q.id]);
  res.json({ quiz: withBooleans(await quizRow(q.id)) });
});

router.delete('/quizzes/:id', async (req, res) => {
  const r = await db.run('DELETE FROM quizzes WHERE id = ?', [req.params.id]);
  if (!r.changes) return res.status(404).json({ error: 'الاختبار غير موجود.' });
  res.json({ ok: true });
});

/* ---------- الأسئلة ---------- */

router.post('/quizzes/:id/questions', async (req, res) => {
  const q = await quizRow(req.params.id);
  if (!q) return res.status(404).json({ error: 'الاختبار غير موجود.' });
  const built = quiz.buildQuestion(req.body || {});
  if (built.error) return res.status(400).json({ error: built.error });
  const b = built.question;
  const orderRow = await db.get('SELECT COALESCE(MAX(sort_order), 0) AS m FROM questions WHERE quiz_id = ?', [q.id]);
  const id = await db.insert(
    `INSERT INTO questions (quiz_id, type, text, options, answer, explanation, points, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [q.id, b.type, b.text, b.options, b.answer, b.explanation, b.points, Number(orderRow.m) + 1]
  );
  res.status(201).json({ question: await db.get('SELECT * FROM questions WHERE id = ?', [id]) });
});

router.patch('/questions/:id', async (req, res) => {
  const existing = await db.get('SELECT * FROM questions WHERE id = ?', [req.params.id]);
  if (!existing) return res.status(404).json({ error: 'السؤال غير موجود.' });
  const built = quiz.buildQuestion(req.body || {});
  if (built.error) return res.status(400).json({ error: built.error });
  const b = built.question;
  await db.run(
    'UPDATE questions SET type = ?, text = ?, options = ?, answer = ?, explanation = ?, points = ? WHERE id = ?',
    [b.type, b.text, b.options, b.answer, b.explanation, b.points, existing.id]
  );
  res.json({ question: await db.get('SELECT * FROM questions WHERE id = ?', [existing.id]) });
});

router.delete('/questions/:id', async (req, res) => {
  const r = await db.run('DELETE FROM questions WHERE id = ?', [req.params.id]);
  if (!r.changes) return res.status(404).json({ error: 'السؤال غير موجود.' });
  res.json({ ok: true });
});

module.exports = router;
