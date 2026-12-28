'use strict';

/** مسارات المحتوى للطالب: المواد → الوحدات → الدروس + الملفات + التقدّم */
const express = require('express');
const db = require('../db');
const access = require('../access');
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
      ? 'انتهى اشتراكك المميّز — جدّده برمز الاشتراك لمتابعة الدراسة.'
      : 'انتهت فترتك المجانية — فعّل رمز الاشتراك لمتابعة الدراسة.',
    code: 'paywall',
    status,
  });

/* ---------- نظرة عامة للوحة الطالب ---------- */

router.get('/overview', needAuth, async (req, res) => {
  const status = await statusFor(req);
  // حصر الإحصاءات على صف الطالب افتراضيًا (تقرير التدقيق 022) مع بقاء «الكل» متاحًا
  const gradeStage = gradeStageFilter(req);
  const gradeCondSubjects = gradeStage ? 'AND stage = ?' : '';
  const gradeCond = gradeStage ? 'AND s.stage = ?' : '';
  const gradeParams = gradeStage ? [gradeStage] : [];
  const c = await db.get(
    `SELECT
       (SELECT COUNT(*) FROM subjects WHERE is_published = TRUE ${gradeCondSubjects}) AS subjects,
       (SELECT COUNT(*) FROM lessons l
          JOIN units u ON u.id = l.unit_id
          JOIN subjects s ON s.id = u.subject_id
         WHERE l.is_published = TRUE AND u.is_published = TRUE AND s.is_published = TRUE ${gradeCond}) AS lessons,
       (SELECT COUNT(*) FROM lesson_progress WHERE user_id = ?) AS done`,
    [...gradeParams, ...gradeParams, req.user.id]
  );
  res.json({
    status,
    gradeStage: gradeStage || null,
    stats: { subjects: c.subjects, lessons: c.lessons, done: c.done },
  });
});

/* ---------- نتائجي (محاولات الاختبارات) ---------- */

router.get('/me/attempts', needAuth, async (req, res) => {
  const rows = await db.all(
    `SELECT a.id, a.quiz_id, a.percent, a.score, a.max_score, a.passed, a.finished_at,
            q.title AS quiz_title, q.pass_score, s.name AS subject_name, s.icon AS subject_icon
       FROM quiz_attempts a
       JOIN quizzes q ON q.id = a.quiz_id
       LEFT JOIN subjects s ON s.id = q.subject_id
      WHERE a.user_id = ?
      ORDER BY a.id DESC LIMIT 100`,
    [req.user.id]
  );
  res.json({
    attempts: rows.map((a) => ({
      id: a.id,
      quizId: a.quiz_id,
      quizTitle: a.quiz_title,
      subjectName: a.subject_name || null,
      subjectIcon: a.subject_icon || null,
      percent: a.percent,
      score: a.score,
      maxScore: a.max_score,
      passed: !!a.passed,
      passScore: a.pass_score,
      finishedAt: a.finished_at,
    })),
  });
});

/* ---------- المواد ---------- */

router.get('/subjects', needAuth, async (req, res) => {
  const status = await statusFor(req);
  // فلتر الصف الافتراضي: صف الطالب المحفوظ، مع صرّح بـ ?stage= أو ?all=1 للتجاوز
  const gradeStage = gradeStageFilter(req);

  let sql = `SELECT s.id, s.name, s.stage, s.description, s.icon, s.color, s.sort_order,
            (SELECT COUNT(*) FROM units u WHERE u.subject_id = s.id AND u.is_published = TRUE) AS units_count,
            (SELECT COUNT(*) FROM lessons l JOIN units u2 ON u2.id = l.unit_id
              WHERE u2.subject_id = s.id AND u2.is_published = TRUE AND l.is_published = TRUE) AS lessons_count
       FROM subjects s
      WHERE s.is_published = TRUE`;
  const params = [];
  if (gradeStage) {
    sql += ' AND s.stage = ?';
    params.push(gradeStage);
  }
  sql += ' ORDER BY s.sort_order ASC, s.id ASC';

  const rows = await db.all(sql, params);
  const stageRows = await db.all(
    "SELECT DISTINCT stage FROM subjects WHERE is_published = TRUE AND stage <> '' ORDER BY stage ASC"
  );
  res.json({
    status,
    gradeStage: gradeStage || null,
    stages: stageRows.map((r) => r.stage),
    subjects: rows.map((r) => ({
      id: r.id, name: r.name, stage: r.stage, description: r.description,
      icon: r.icon, color: r.color,
      unitsCount: r.units_count, lessonsCount: r.lessons_count,
    })),
  });
});

router.get('/subjects/:id', needAuth, async (req, res) => {
  const status = await statusFor(req);
  const full = access.hasFullAccess(status);

  const subject = await db.get(
    'SELECT id, name, stage, description, icon, color FROM subjects WHERE id = ? AND is_published = TRUE',
    [req.params.id]
  );
  if (!subject) return res.status(404).json({ error: 'المادة غير موجودة.' });

  const units = await db.all(
    'SELECT id, title, description FROM units WHERE subject_id = ? AND is_published = TRUE ORDER BY sort_order ASC, id ASC',
    [subject.id]
  );
  const lessons = await db.all(
    `SELECT l.id, l.unit_id, l.title, l.is_free, l.video_url,
            (SELECT COUNT(*) FROM lesson_progress p WHERE p.lesson_id = l.id AND p.user_id = ?) AS done
       FROM lessons l
       JOIN units u ON u.id = l.unit_id
      WHERE u.subject_id = ? AND u.is_published = TRUE AND l.is_published = TRUE
      ORDER BY l.sort_order ASC, l.id ASC`,
    [req.user.id, subject.id]
  );

  res.json({
    status,
    subject,
    units: units.map((u) => ({
      id: u.id,
      title: u.title,
      description: u.description,
      lessons: lessons
        .filter((l) => l.unit_id === u.id)
        .map((l) => ({
          id: l.id,
          title: l.title,
          isFree: !!l.is_free,
          hasVideo: !!l.video_url,
          done: Number(l.done) > 0,
          locked: !full && !l.is_free,
        })),
    })),
  });
});

/* ---------- الدروس ---------- */

router.get('/lessons/:id', needAuth, async (req, res) => {
  const status = await statusFor(req);
  const full = access.hasFullAccess(status);

  const row = await db.get(
    `SELECT l.id, l.unit_id, l.title, l.content, l.video_url, l.is_free, l.updated_at,
            u.title AS unit_title, u.subject_id, s.name AS subject_name, s.icon AS subject_icon, s.color AS subject_color
       FROM lessons l
       JOIN units u ON u.id = l.unit_id
       JOIN subjects s ON s.id = u.subject_id
      WHERE l.id = ? AND l.is_published = TRUE AND u.is_published = TRUE AND s.is_published = TRUE`,
    [req.params.id]
  );
  if (!row) return res.status(404).json({ error: 'الدرس غير موجود.' });
  if (!full && !row.is_free) return paywall(res, status);

  const materials = await db.all(
    `SELECT m.id, m.title, m.description, m.kind, m.url, m.file_id, m.is_pro, m.steps,
            f.name AS file_name, f.size AS file_size, f.mime AS file_mime
       FROM materials m LEFT JOIN files f ON f.id = m.file_id
      WHERE m.lesson_id = ? AND m.is_published = TRUE
      ORDER BY m.sort_order ASC, m.id ASC`,
    [row.id]
  );

  const sibs = await db.all(
    'SELECT id, title FROM lessons WHERE unit_id = ? AND is_published = TRUE ORDER BY sort_order ASC, id ASC',
    [row.unit_id]
  );
  const idx = sibs.findIndex((s) => s.id === row.id);
  const done = await db.get('SELECT 1 AS x FROM lesson_progress WHERE user_id = ? AND lesson_id = ?', [
    req.user.id, row.id,
  ]);

  res.json({
    status,
    lesson: {
      id: row.id,
      title: row.title,
      content: row.content,
      videoUrl: row.video_url,
      isFree: !!row.is_free,
      updatedAt: row.updated_at,
      unitId: row.unit_id,
      unitTitle: row.unit_title,
      subjectId: row.subject_id,
      subjectName: row.subject_name,
      subjectIcon: row.subject_icon,
      subjectColor: row.subject_color,
      done: !!done,
    },
    materials: materials.map((m) => ({
      id: m.id,
      title: m.title,
      description: m.description,
      kind: m.kind,
      url: !full && m.is_pro ? '' : m.url,
      steps: !full && m.is_pro ? '' : m.steps,
      isPro: !!m.is_pro,
      locked: !full && !!m.is_pro,
      fileId: m.file_id || null,
      fileName: m.file_name || null,
      fileSize: m.file_size || null,
    })),
    prev: idx > 0 ? { id: sibs[idx - 1].id, title: sibs[idx - 1].title } : null,
    next: idx >= 0 && idx < sibs.length - 1 ? { id: sibs[idx + 1].id, title: sibs[idx + 1].title } : null,
  });
});

router.post('/lessons/:id/complete', needAuth, async (req, res) => {
  const status = await statusFor(req);
  const lesson = await db.get('SELECT id, is_free FROM lessons WHERE id = ? AND is_published = TRUE', [req.params.id]);
  if (!lesson) return res.status(404).json({ error: 'الدرس غير موجود.' });
  if (!access.hasFullAccess(status) && !lesson.is_free) return paywall(res, status);

  await db.insertIgnore(
    'INSERT INTO lesson_progress (user_id, lesson_id, completed_at) VALUES (?, ?, ?)',
    [req.user.id, lesson.id, nowIso()],
    'user_id, lesson_id'
  );
  res.json({ ok: true, done: true });
});

router.delete('/lessons/:id/complete', needAuth, async (req, res) => {
  await db.run('DELETE FROM lesson_progress WHERE user_id = ? AND lesson_id = ?', [req.user.id, req.params.id]);
  res.json({ ok: true, done: false });
});

/* ---------- أوراق العمل والملفات والمشاريع ---------- */

router.get('/materials', needAuth, async (req, res) => {
  const status = await statusFor(req);
  const full = access.hasFullAccess(status);
  // فلتر الصف الافتراضي (نفس منطق المواد): العناصر بلا مادة تُخفى حين يُفعَّل الفلتر
  const gradeStage = gradeStageFilter(req);
  const isAdmin = req.user.role === 'admin';

  let sql = `SELECT m.id, m.subject_id, m.lesson_id, m.title, m.description, m.kind, m.url, m.file_id, m.is_pro, m.steps,
                    f.name AS file_name, f.size AS file_size, f.mime AS file_mime
               FROM materials m
               LEFT JOIN files f ON f.id = m.file_id
              WHERE m.is_published = TRUE`;
  const params = [];
  // منع تسرب أوراق العمل المرتبطة بدروس/مواد غير منشورة إلى المكتبة (تقرير التدقيق 009)
  // — للأدمن رؤية كاملة، ولغيره يُشترط أن يكون الدرس (بوحدته ومادته) والمادة التابعة لها منشورة
  if (!isAdmin) {
    sql += ` AND (m.lesson_id IS NULL OR EXISTS (
                 SELECT 1 FROM lessons l
                   JOIN units u ON u.id = l.unit_id
                   JOIN subjects ls ON ls.id = u.subject_id
                  WHERE l.id = m.lesson_id AND l.is_published = TRUE AND u.is_published = TRUE AND ls.is_published = TRUE))
             AND (m.subject_id IS NULL OR EXISTS (
                 SELECT 1 FROM subjects gs2 WHERE gs2.id = m.subject_id AND gs2.is_published = TRUE))`;
  }
  if (gradeStage) {
    sql += ' AND EXISTS (SELECT 1 FROM subjects gs WHERE gs.id = m.subject_id AND gs.stage = ?)';
    params.push(gradeStage);
  }
  if (req.query.subject_id) {
    sql += ' AND m.subject_id = ?';
    params.push(Number(req.query.subject_id));
  }
  if (req.query.kind) {
    sql += ' AND m.kind = ?';
    params.push(String(req.query.kind));
  }
  sql += ' ORDER BY m.sort_order ASC, m.id ASC';

  const rows = await db.all(sql, params);
  res.json({
    status,
    materials: rows.map((m) => ({
      id: m.id,
      subjectId: m.subject_id,
      lessonId: m.lesson_id,
      title: m.title,
      description: m.description,
      kind: m.kind,
      url: !full && m.is_pro ? '' : m.url,
      steps: !full && m.is_pro ? '' : m.steps,
      isPro: !!m.is_pro,
      locked: !full && !!m.is_pro,
      fileId: m.file_id || null,
      fileName: m.file_name || null,
      fileSize: m.file_size || null,
    })),
  });
});

/* ---------- تنزيل ملف مرفق ---------- */

router.get('/files/:id', needAuth, async (req, res) => {
  const f = await db.get('SELECT id, name, mime, size, data FROM files WHERE id = ?', [req.params.id]);
  if (!f) return res.status(404).json({ error: 'الملف غير موجود.' });

  const mats = await db.all('SELECT is_published, is_pro FROM materials WHERE file_id = ?', [f.id]);
  if (mats.length) {
    if (mats.every((m) => !m.is_published)) return res.status(404).json({ error: 'الملف غير موجود.' });
    const status = await statusFor(req);
    if (!access.hasFullAccess(status) && mats.some((m) => m.is_pro && m.is_published)) return paywall(res, status);
  }

  const buf = Buffer.from(f.data || []);
  res.setHeader('Content-Type', f.mime || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`);
  res.setHeader('Content-Length', String(buf.length));
  res.send(buf);
});

module.exports = router;
