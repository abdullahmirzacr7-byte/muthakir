'use strict';

/**
 * استيراد محتوى تعليمي (نفس صيغة scripts/content/*.json) إلى قاعدة البيانات.
 * يُستخدم من: scripts/seed-content.js (CLI) و POST /api/admin/content/import (لوحة المدير).
 */

const db = require('./db');
const quizLib = require('./quiz');

const nowIso = () => new Date().toISOString();

async function insertQuestions(quizId, questions) {
  let order = 0;
  let inserted = 0;
  const errors = [];
  for (const q of questions || []) {
    const built = quizLib.buildQuestion(q);
    if (built.error) {
      errors.push(`${built.error} — ${String((q && q.text) || '').slice(0, 60)}`);
      continue;
    }
    const b = built.question;
    order += 1;
    await db.run(
      `INSERT INTO questions (quiz_id, type, text, options, answer, explanation, points, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [quizId, b.type, b.text, b.options, b.answer, b.explanation, b.points, order]
    );
    inserted += 1;
  }
  return { inserted, errors };
}

async function createQuiz({ subjectId, lessonId, title, category, description, passScore, timeLimitMin, questions }) {
  const now = nowIso();
  const id = await db.insert(
    `INSERT INTO quizzes (subject_id, lesson_id, title, description, time_limit_min, pass_score, category, is_pro, is_published, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      subjectId,
      lessonId || null,
      String(title || 'اختبار').slice(0, 200),
      description || '',
      Number(timeLimitMin) || 0,
      Number.isFinite(Number(passScore)) ? Number(passScore) : 50,
      category || 'practice',
      false,
      true,
      now,
      now,
    ]
  );
  const r = await insertQuestions(id, questions);
  return { id, inserted: r.inserted, errors: r.errors };
}

/**
 * يستورد محتوى مادة واحدة.
 * keep=true: يضيف فقط دون حذف محتوى المادة الموجود.
 */
async function importContent(content, { keep = false } = {}) {
  if (!content || !content.subject || !content.subject.name) {
    throw new Error('المحتوى غير صالح: يجب أن يحتوي على subject.name.');
  }
  const S = content.subject;

  let subject = await db.get('SELECT * FROM subjects WHERE name = ? AND stage = ?', [S.name, S.stage || '']);
  let subjectId;
  if (subject) {
    subjectId = subject.id;
    if (!keep) {
      // إعادة بناء محتوى هذه المادة فقط (الاختبارات والوحدات المرتبطة بها؛ الدروس تُحذف بالتتابع)
      await db.run('DELETE FROM quizzes WHERE subject_id = ?', [subjectId]);
      await db.run('DELETE FROM units WHERE subject_id = ?', [subjectId]);
    }
    await db.run(
      'UPDATE subjects SET description = ?, icon = ?, color = ?, is_published = TRUE WHERE id = ?',
      [S.description || subject.description || '', S.icon || subject.icon || '📘', S.color || subject.color || '#4f46e5', subjectId]
    );
  } else {
    subjectId = await db.insert(
      `INSERT INTO subjects (name, stage, description, icon, color, sort_order, is_published, created_at)
       VALUES (?, ?, ?, ?, ?, ?, TRUE, ?)`,
      [S.name, S.stage || '', S.description || '', S.icon || '📘', S.color || '#4f46e5', 0, nowIso()]
    );
  }

  const allErrors = [];
  let unitsCount = 0;
  let lessonsCount = 0;
  let quizzesCount = 0;
  let questionsCount = 0;

  let uOrder = 0;
  for (const u of content.units || []) {
    uOrder += 1;
    const unitId = await db.insert(
      `INSERT INTO units (subject_id, title, description, sort_order, is_published, created_at)
       VALUES (?, ?, ?, ?, TRUE, ?)`,
      [subjectId, String(u.title || 'وحدة').slice(0, 200), u.description || '', uOrder, nowIso()]
    );
    unitsCount += 1;

    let lOrder = 0;
    for (const l of u.lessons || []) {
      lOrder += 1;
      const now = nowIso();
      const lessonId = await db.insert(
        `INSERT INTO lessons (unit_id, title, content, video_url, is_free, sort_order, is_published, created_at, updated_at)
         VALUES (?, ?, ?, '', ?, ?, TRUE, ?, ?)`,
        [unitId, String(l.title || 'درس').slice(0, 200), l.content || '', !!l.isFree, lOrder, now, now]
      );
      lessonsCount += 1;

      if (l.quiz && (l.quiz.questions || []).length) {
        const q = await createQuiz({
          subjectId,
          lessonId,
          title: l.quiz.title || `اختبار درس: ${l.title}`,
          category: 'practice',
          description: l.quiz.description || `اختبار قصير على درس ${l.title}.`,
          passScore: 50,
          timeLimitMin: 0,
          questions: l.quiz.questions,
        });
        quizzesCount += 1;
        questionsCount += q.inserted;
        allErrors.push(...q.errors.map((e) => `[${l.title}] ${e}`));
      }
    }
  }

  for (const e of content.exams || []) {
    const q = await createQuiz({
      subjectId,
      lessonId: null,
      title: e.title,
      category: e.category || 'practice',
      description: e.description || '',
      passScore: e.passScore,
      timeLimitMin: e.timeLimitMin,
      questions: e.questions || [],
    });
    quizzesCount += 1;
    questionsCount += q.inserted;
    allErrors.push(...q.errors.map((er) => `[${e.title}] ${er}`));
  }

  return {
    subjectId,
    subject: S.name,
    units: unitsCount,
    lessons: lessonsCount,
    quizzes: quizzesCount,
    questions: questionsCount,
    errors: allErrors,
  };
}

module.exports = { importContent };
