'use strict';

/** إدارة المحتوى (للمدير): المواد · الوحدات · الدروس · أوراق العمل/الملفات/المشاريع */
const express = require('express');
const path = require('node:path');
const multer = require('multer');
const db = require('../db');
const { importContent } = require('../content-import');
const { needAdmin } = require('./helpers');

const router = express.Router();
router.use(needAdmin);

/* ---------- رفع الملفات (في الذاكرة — تُحفظ في قاعدة البيانات) ---------- */

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

function uploadOne(req, res, next) {
  upload.single('file')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'الملف أكبر من 25 ميجابايت.' });
      return res.status(400).json({ error: 'تعذّر قراءة الملف المرفوع.' });
    }
    next();
  });
}

/** اسم الملف من multer يأتي بترميز latin1 — نعيد فكّه كـ UTF-8 ليدعم العربية */
function fileNameOf(f) {
  try {
    return Buffer.from(f.originalname, 'latin1').toString('utf8');
  } catch {
    return f.originalname;
  }
}

/** تنظيف النص المُستخرج من PDF/Word: توحيد الفراغات وحذف أسطر أرقام الصفحات */
function cleanText(raw) {
  const lines = String(raw || '')
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.replace(/[ \t\u00a0]+/g, ' ').trim());
  const out = [];
  for (const l of lines) {
    if (!l) {
      if (out.length && out[out.length - 1] !== '') out.push('');
      continue;
    }
    if (/^[\d\u0660-\u0669\s\-–—]+$/.test(l) && l.length <= 6) continue; // أرقام صفحات
    out.push(l);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 200000);
}

/** استخراج النص من PDF / DOCX / TXT */
async function extractText(buf, filename) {
  const ext = path.extname(filename || '').toLowerCase();
  const isPdf = ext === '.pdf' || buf.subarray(0, 5).toString('latin1') === '%PDF-';

  if (isPdf) {
    const pdfParse = require('pdf-parse');
    const data = await pdfParse(buf);
    return { text: cleanText(data.text), pages: data.numpages, kind: 'pdf' };
  }
  if (ext === '.docx') {
    const mammoth = require('mammoth');
    const r = await mammoth.extractRawText({ buffer: buf });
    return { text: cleanText(r.value), pages: null, kind: 'docx' };
  }
  if (ext === '.txt' || ext === '.md') {
    return { text: cleanText(buf.toString('utf8')), pages: null, kind: 'text' };
  }
  const err = new Error('صيغة غير مدعومة — استخدم PDF أو Word (docx) أو TXT.');
  err.status = 400;
  throw err;
}

const nowIso = () => new Date().toISOString();
const str = (v, max = 5000) => String(v ?? '').trim().slice(0, max);
const bool = (v) => v === true || v === 1 || v === '1' || v === 'true' || v === 'on';
const int = (v, d = 0) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : d;
};

async function findRow(table, id) {
  return db.get(`SELECT * FROM ${table} WHERE id = ?`, [id]);
}

async function patchRow(table, id, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return 0;
  const sql = `UPDATE ${table} SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`;
  const r = await db.run(sql, [...keys.map((k) => fields[k]), id]);
  return r.changes;
}

/* ---------- الشجرة الكاملة ---------- */

router.get('/content', async (req, res) => {
  const subjects = await db.all('SELECT * FROM subjects ORDER BY sort_order ASC, id ASC');
  const units = await db.all('SELECT * FROM units ORDER BY sort_order ASC, id ASC');
  const lessons = await db.all(
    `SELECT id, unit_id, title, is_free, is_published, sort_order, video_url, length(content) AS content_chars
       FROM lessons ORDER BY sort_order ASC, id ASC`
  );
  const mats = await db.all(
    `SELECT m.id, m.subject_id, m.lesson_id, m.title, m.kind, m.is_pro, m.is_published, m.url, m.file_id,
            f.name AS file_name
       FROM materials m LEFT JOIN files f ON f.id = m.file_id
      ORDER BY m.sort_order ASC, m.id ASC`
  );
  const matCount = (sid) => mats.filter((m) => m.subject_id === sid).length;

  res.json({
    subjects: subjects.map((s) => ({
      ...s,
      isPublished: !!s.is_published,
      materialsCount: matCount(s.id),
      units: units
        .filter((u) => u.subject_id === s.id)
        .map((u) => ({
          ...u,
          isPublished: !!u.is_published,
          lessons: lessons
            .filter((l) => l.unit_id === u.id)
            .map((l) => ({
              id: l.id, unitId: l.unit_id, title: l.title,
              isFree: !!l.is_free, isPublished: !!l.is_published,
              hasVideo: !!l.video_url, contentChars: Number(l.content_chars) || 0,
              sortOrder: l.sort_order,
            })),
        })),
    })),
  });
});

router.get('/subjects/:id', async (req, res) => {
  const subject = await findRow('subjects', req.params.id);
  if (!subject) return res.status(404).json({ error: 'المادة غير موجودة.' });
  const units = await db.all('SELECT * FROM units WHERE subject_id = ? ORDER BY sort_order ASC, id ASC', [subject.id]);
  const lessons = await db.all(
    `SELECT l.* FROM lessons l JOIN units u ON u.id = l.unit_id
      WHERE u.subject_id = ? ORDER BY l.sort_order ASC, l.id ASC`,
    [subject.id]
  );
  res.json({ subject, units: units.map((u) => ({ ...u, lessons: lessons.filter((l) => l.unit_id === u.id) })) });
});

/* ---------- استيراد محتوى كامل (JSON): مادة → وحدات → دروس + اختبارات ---------- */

router.post('/content/import', async (req, res) => {
  try {
    const body = req.body || {};
    const content = body.content || body;
    const keep = body.keep === true || body.keep === 'true';
    const r = await importContent(content, { keep });
    res.json({ ok: true, ...r });
  } catch (err) {
    res.status(400).json({ error: err.message || 'تعذّر استيراد المحتوى.' });
  }
});

/* ---------- تصدير المحتوى (JSON بنفس صيغة الاستيراد) — للنسخ الاحتياطي أو النقل ---------- */

function questionOut(row) {
  const options = JSON.parse(row.options || '[]');
  const answer = JSON.parse(row.answer || '[]');
  const q = { type: row.type, text: row.text };
  if (row.type === 'mcq') {
    q.options = options;
    q.answer = Number(answer[0]) || 0;
  } else if (row.type === 'truefalse') {
    q.answer = Number(answer[0]) === 0;
  } else {
    q.answer = (Array.isArray(answer) ? answer : [answer]).join('|');
  }
  if (row.explanation) q.explanation = row.explanation;
  q.points = row.points;
  return q;
}

async function exportSubject(subject) {
  const units = await db.all('SELECT * FROM units WHERE subject_id = ? ORDER BY sort_order ASC, id ASC', [subject.id]);
  const lessons = await db.all(
    `SELECT l.* FROM lessons l JOIN units u ON u.id = l.unit_id
      WHERE u.subject_id = ? ORDER BY l.sort_order ASC, l.id ASC`,
    [subject.id]
  );
  const quizzes = await db.all('SELECT * FROM quizzes WHERE subject_id = ? ORDER BY id ASC', [subject.id]);
  const questions = await db.all(
    `SELECT q.* FROM questions q JOIN quizzes z ON z.id = q.quiz_id
      WHERE z.subject_id = ? ORDER BY q.sort_order ASC, q.id ASC`,
    [subject.id]
  );
  const qsOf = (quizId) => questions.filter((q) => q.quiz_id === quizId).map(questionOut);

  const out = {
    subject: {
      name: subject.name,
      stage: subject.stage || '',
      icon: subject.icon || '📘',
      color: subject.color || '#4f46e5',
      description: subject.description || '',
    },
    units: units.map((u) => ({
      title: u.title,
      description: u.description || '',
      lessons: lessons
        .filter((l) => l.unit_id === u.id)
        .map((l) => {
          const lessonQuiz = quizzes.find((z) => z.lesson_id === l.id && z.category === 'practice');
          const item = { title: l.title, isFree: !!l.is_free, content: l.content || '' };
          if (lessonQuiz) item.quiz = { title: lessonQuiz.title, questions: qsOf(lessonQuiz.id) };
          return item;
        }),
    })),
    exams: quizzes
      .filter((z) => !z.lesson_id && z.category !== 'practice')
      .map((z) => ({
        title: z.title,
        category: z.category,
        description: z.description || '',
        passScore: z.pass_score,
        timeLimitMin: z.time_limit_min,
        questions: qsOf(z.id),
      })),
  };
  return out;
}

router.get('/content/export', async (req, res) => {
  const sid = Number(req.query.subject_id) || null;
  const subjects = sid
    ? await db.all('SELECT * FROM subjects WHERE id = ?', [sid])
    : await db.all('SELECT * FROM subjects ORDER BY sort_order ASC, id ASC');
  if (sid && !subjects.length) return res.status(404).json({ error: 'المادة غير موجودة.' });
  const list = [];
  for (const s of subjects) list.push(await exportSubject(s));
  if (sid) {
    const data = list[0];
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="subject-${sid}.json"`);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    return res.json(data);
  }
  res.json({ subjects: list, exportedAt: nowIso(), count: list.length });
});

/* ---------- استيراد درس من ملف (PDF / Word) ---------- */

router.post('/import/extract', uploadOne, async (req, res) => {
  if (!req.file || !req.file.size) return res.status(400).json({ error: 'اختر ملفًا أولًا.' });
  const name = fileNameOf(req.file);
  try {
    const r = await extractText(req.file.buffer, name);
    const title = path.basename(name, path.extname(name)).replace(/[_]+/g, ' ').trim();
    res.json({
      ok: true,
      filename: name,
      size: req.file.size,
      pages: r.pages,
      kind: r.kind,
      chars: r.text.length,
      title,
      text: r.text,
    });
  } catch (err) {
    res.status(err.status || 422).json({ error: err.message || 'تعذّر قراءة الملف.' });
  }
});

/* ---------- المواد ---------- */

router.post('/subjects', async (req, res) => {
  const name = str(req.body?.name, 120);
  if (name.length < 2) return res.status(400).json({ error: 'اسم المادة مطلوب (حرفان على الأقل).' });
  const id = await db.insert(
    `INSERT INTO subjects (name, stage, description, icon, color, sort_order, is_published, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      name,
      str(req.body?.stage, 80),
      str(req.body?.description, 1000),
      str(req.body?.icon, 8) || '📘',
      str(req.body?.color, 16) || '#4f46e5',
      int(req.body?.sortOrder, 0),
      req.body?.isPublished === undefined ? true : bool(req.body.isPublished),
      nowIso(),
    ]
  );
  res.status(201).json({ subject: await findRow('subjects', id) });
});

router.patch('/subjects/:id', async (req, res) => {
  const subject = await findRow('subjects', req.params.id);
  if (!subject) return res.status(404).json({ error: 'المادة غير موجودة.' });
  const f = {};
  if (req.body?.name !== undefined) {
    const name = str(req.body.name, 120);
    if (name.length < 2) return res.status(400).json({ error: 'اسم المادة مطلوب (حرفان على الأقل).' });
    f.name = name;
  }
  if (req.body?.stage !== undefined) f.stage = str(req.body.stage, 80);
  if (req.body?.description !== undefined) f.description = str(req.body.description, 1000);
  if (req.body?.icon !== undefined) f.icon = str(req.body.icon, 8) || '📘';
  if (req.body?.color !== undefined) f.color = str(req.body.color, 16) || '#4f46e5';
  if (req.body?.sortOrder !== undefined) f.sort_order = int(req.body.sortOrder, 0);
  if (req.body?.isPublished !== undefined) f.is_published = bool(req.body.isPublished);
  await patchRow('subjects', subject.id, f);
  res.json({ subject: await findRow('subjects', subject.id) });
});

router.delete('/subjects/:id', async (req, res) => {
  const r = await db.run('DELETE FROM subjects WHERE id = ?', [req.params.id]);
  if (!r.changes) return res.status(404).json({ error: 'المادة غير موجودة.' });
  res.json({ ok: true });
});

/* ---------- الوحدات ---------- */

router.post('/units', async (req, res) => {
  const subject = await findRow('subjects', req.body?.subjectId);
  if (!subject) return res.status(400).json({ error: 'المادة غير موجودة.' });
  const title = str(req.body?.title, 160);
  if (title.length < 2) return res.status(400).json({ error: 'عنوان الوحدة مطلوب.' });
  const id = await db.insert(
    `INSERT INTO units (subject_id, title, description, sort_order, is_published, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      subject.id, title, str(req.body?.description, 1000), int(req.body?.sortOrder, 0),
      req.body?.isPublished === undefined ? true : bool(req.body.isPublished), nowIso(),
    ]
  );
  res.status(201).json({ unit: await findRow('units', id) });
});

router.patch('/units/:id', async (req, res) => {
  const unit = await findRow('units', req.params.id);
  if (!unit) return res.status(404).json({ error: 'الوحدة غير موجودة.' });
  const f = {};
  if (req.body?.title !== undefined) {
    const t = str(req.body.title, 160);
    if (t.length < 2) return res.status(400).json({ error: 'عنوان الوحدة مطلوب.' });
    f.title = t;
  }
  if (req.body?.description !== undefined) f.description = str(req.body.description, 1000);
  if (req.body?.sortOrder !== undefined) f.sort_order = int(req.body.sortOrder, 0);
  if (req.body?.isPublished !== undefined) f.is_published = bool(req.body.isPublished);
  await patchRow('units', unit.id, f);
  res.json({ unit: await findRow('units', unit.id) });
});

router.delete('/units/:id', async (req, res) => {
  const r = await db.run('DELETE FROM units WHERE id = ?', [req.params.id]);
  if (!r.changes) return res.status(404).json({ error: 'الوحدة غير موجودة.' });
  res.json({ ok: true });
});

/* ---------- الدروس ---------- */

function lessonFields(body, isCreate) {
  const f = {};
  if (isCreate || body?.title !== undefined) {
    const t = str(body?.title, 200);
    if (t.length < 2) return { error: 'عنوان الدرس مطلوب.' };
    f.title = t;
  }
  if (isCreate || body?.content !== undefined) f.content = String(body?.content ?? '').slice(0, 200000);
  if (isCreate || body?.videoUrl !== undefined) f.video_url = str(body?.videoUrl, 500);
  if (isCreate || body?.isFree !== undefined) f.is_free = body?.isFree === undefined ? false : bool(body.isFree);
  if (isCreate || body?.isPublished !== undefined) f.is_published = body?.isPublished === undefined ? true : bool(body.isPublished);
  if (isCreate || body?.sortOrder !== undefined) f.sort_order = int(body?.sortOrder, 0);
  return { fields: f };
}

router.get('/lessons/:id', async (req, res) => {
  const lesson = await findRow('lessons', req.params.id);
  if (!lesson) return res.status(404).json({ error: 'الدرس غير موجود.' });
  res.json({ lesson });
});

router.post('/lessons', async (req, res) => {
  const unit = await findRow('units', req.body?.unitId);
  if (!unit) return res.status(400).json({ error: 'الوحدة غير موجودة.' });
  const { fields, error } = lessonFields(req.body || {}, true);
  if (error) return res.status(400).json({ error });

  const now = nowIso();
  const id = await db.insert(
    `INSERT INTO lessons (unit_id, title, content, video_url, is_free, sort_order, is_published, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [unit.id, fields.title, fields.content, fields.video_url, fields.is_free, fields.sort_order, fields.is_published, now, now]
  );
  res.status(201).json({ lesson: await findRow('lessons', id) });
});

router.patch('/lessons/:id', async (req, res) => {
  const lesson = await findRow('lessons', req.params.id);
  if (!lesson) return res.status(404).json({ error: 'الدرس غير موجود.' });
  const { fields, error } = lessonFields(req.body || {}, false);
  if (error) return res.status(400).json({ error });

  if (req.body?.unitId !== undefined) {
    const unit = await findRow('units', req.body.unitId);
    if (!unit) return res.status(400).json({ error: 'الوحدة غير موجودة.' });
    fields.unit_id = unit.id;
  }
  fields.updated_at = nowIso();
  await patchRow('lessons', lesson.id, fields);
  res.json({ lesson: await findRow('lessons', lesson.id) });
});

router.delete('/lessons/:id', async (req, res) => {
  const r = await db.run('DELETE FROM lessons WHERE id = ?', [req.params.id]);
  if (!r.changes) return res.status(404).json({ error: 'الدرس غير موجود.' });
  res.json({ ok: true });
});

/* ---------- أوراق العمل / الملفات / الروابط / المشاريع ---------- */

const KINDS = ['worksheet', 'file', 'link', 'project'];

function materialFields(body, isCreate) {
  const f = {};
  if (isCreate || body?.title !== undefined) {
    const t = str(body?.title, 200);
    if (t.length < 2) return { error: 'العنوان مطلوب.' };
    f.title = t;
  }
  if (isCreate || body?.description !== undefined) f.description = str(body?.description, 4000);
  if (isCreate || body?.kind !== undefined) {
    const k = str(body?.kind, 20) || 'worksheet';
    if (!KINDS.includes(k)) return { error: 'نوع غير صحيح.' };
    f.kind = k;
  }
  if (isCreate || body?.url !== undefined) f.url = str(body?.url, 800);
  if (isCreate || body?.steps !== undefined) f.steps = String(body?.steps ?? '').slice(0, 50000);
  if (isCreate || body?.isPro !== undefined) f.is_pro = body?.isPro === undefined ? false : bool(body.isPro);
  if (isCreate || body?.isPublished !== undefined) f.is_published = body?.isPublished === undefined ? true : bool(body.isPublished);
  if (isCreate || body?.sortOrder !== undefined) f.sort_order = int(body?.sortOrder, 0);
  if (body?.subjectId !== undefined) f.subject_id = body.subjectId ? int(body.subjectId) : null;
  if (body?.lessonId !== undefined) f.lesson_id = body.lessonId ? int(body.lessonId) : null;
  return { fields: f };
}

router.get('/materials', async (req, res) => {
  const rows = await db.all(
    `SELECT m.*, f.name AS file_name, f.size AS file_size, s.name AS subject_name, l.title AS lesson_title
       FROM materials m
       LEFT JOIN files f ON f.id = m.file_id
       LEFT JOIN subjects s ON s.id = m.subject_id
       LEFT JOIN lessons l ON l.id = m.lesson_id
      ORDER BY m.sort_order ASC, m.id ASC`
  );
  res.json({ materials: rows });
});

router.post('/materials', uploadOne, async (req, res) => {
  const body = req.body || {};
  const { fields, error } = materialFields(body, true);
  if (error) return res.status(400).json({ error });

  const now = nowIso();
  let fileId = null;
  if (req.file && req.file.size > 0) {
    const name = fileNameOf(req.file);
    fileId = await db.insert(
      'INSERT INTO files (name, mime, size, data, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [name, req.file.mimetype || 'application/octet-stream', req.file.size, req.file.buffer, req.user.id, now]
    );
  }

  const id = await db.insert(
    `INSERT INTO materials (subject_id, lesson_id, title, description, kind, url, file_id, is_pro, steps, sort_order, is_published, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      fields.subject_id ?? null, fields.lesson_id ?? null, fields.title, fields.description || '',
      fields.kind, fields.url || '', fileId, fields.is_pro, fields.steps || '', fields.sort_order, fields.is_published, now,
    ]
  );
  res.status(201).json({ material: await findRow('materials', id), fileId });
});

router.patch('/materials/:id', async (req, res) => {
  const mat = await findRow('materials', req.params.id);
  if (!mat) return res.status(404).json({ error: 'العنصر غير موجود.' });
  const { fields, error } = materialFields(req.body || {}, false);
  if (error) return res.status(400).json({ error });
  await patchRow('materials', mat.id, fields);
  res.json({ material: await findRow('materials', mat.id) });
});

router.delete('/materials/:id', async (req, res) => {
  const mat = await findRow('materials', req.params.id);
  if (!mat) return res.status(404).json({ error: 'العنصر غير موجود.' });
  if (mat.file_id) await db.run('DELETE FROM files WHERE id = ?', [mat.file_id]);
  await db.run('DELETE FROM materials WHERE id = ?', [mat.id]);
  res.json({ ok: true });
});

module.exports = router;
