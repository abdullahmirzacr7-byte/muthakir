'use strict';

/** مسارات المساعد الذكي: محادثة للطالب + إعدادات للمدير */
const express = require('express');
const db = require('../db');
const access = require('../access');
const settings = require('../settings');
const assistant = require('../assistant');
const { needAuth, needAdmin } = require('./helpers');

const router = express.Router();

/* ---------- حالة المساعد (لإظهار الزر) ---------- */

router.get('/assistant/status', needAuth, async (req, res) => {
  const cfg = await assistant.getConfig();
  res.json({ enabled: !!cfg.key && cfg.enabled, model: cfg.model, proOnly: cfg.proOnly });
});

/* ---------- محادثة الطالب ---------- */

// حد بسيط: 25 رسالة لكل 5 دقائق لكل مستخدم
const hits = new Map();
function rateOk(userId) {
  const now = Date.now();
  const rec = hits.get(userId);
  if (!rec || now > rec.resetAt) {
    hits.set(userId, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  rec.count += 1;
  return rec.count <= 25;
}

/* ---------- استرجاع الدروس ذات الصلة (لإبقاء الإجابة داخل محتوى المنصة) ---------- */

const STOP = new Set([
  'اشرح', 'لي', 'ما', 'هي', 'هو', 'عن', 'في', 'من', 'على', 'إلى', 'كيف', 'لماذا', 'ماذا', 'هل', 'أعطني', 'طريقة',
  'مع', 'الإجابات', 'أسئلة', 'الدرس', 'هذا', 'هذه', 'بمثال', 'مثال', 'قواعد', 'وحدة', 'الفصل', 'الوحدة', 'درس',
  'المنهج', 'سؤال', 'وضح', 'لخّص', 'ولّد', 'تدريبية', 'الكتاب', 'مادة', 'المادة', 'هذه', 'التي', 'الذي', 'أي', 'وسؤال',
]);

function keywords(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^(وال|بال|كال|فال|لل|ال)/, ''))
    .filter((w) => w.length >= 3 && !STOP.has(w))
    .slice(0, 6);
}

const escapeLike = (s) => String(s).replace(/[\\%_]/g, (m) => `\\${m}`);

async function relevantLessons(db, text) {
  const kws = keywords(text);
  if (!kws.length) return '';
  const scores = new Map();
  for (const kw of kws) {
    const like = `%${escapeLike(kw)}%`;
    const rows = await db.all(
      `SELECT l.id, l.title, l.content, u.title AS unit_title, s.name AS subject_name
         FROM lessons l
         JOIN units u ON u.id = l.unit_id AND u.is_published = TRUE
         JOIN subjects s ON s.id = u.subject_id AND s.is_published = TRUE
        WHERE l.is_published = TRUE
          AND (LOWER(l.title) LIKE LOWER(?) ESCAPE '\\' OR LOWER(l.content) LIKE LOWER(?) ESCAPE '\\')
        ORDER BY l.id ASC LIMIT 12`,
      [like, like]
    );
    for (const r of rows) {
      const cur = scores.get(r.id) || { row: r, score: 0 };
      cur.score += String(r.title).toLowerCase().includes(kw) ? 2 : 1;
      scores.set(r.id, cur);
    }
  }
  const top = [...scores.values()].sort((a, b) => b.score - a.score).slice(0, 2);
  if (!top.length) return '';
  return (
    'دروس منشورة في المنصة ذات صلة بسؤال الطالب (اعتمد عليها في شرحك والتزم بمحتواها؛ إن لم يكن للسؤال علاقة بها فتجاهلها):\n' +
    top
      .map((t) => `### ${t.row.subject_name} — ${t.row.unit_title} — ${t.row.title}\n${String(t.row.content || '').slice(0, 1100)}`)
      .join('\n\n---\n') +
    '\n\n'
  );
}

router.post('/assistant/chat', needAuth, async (req, res) => {
  const cfg = await assistant.getConfig();
  if (!cfg.key || !cfg.enabled) {
    return res.status(503).json({ error: 'المساعد الذكي غير مهيأ بعد.' });
  }

  const trialDays = await access.getTrialDays();
  const status = access.computeStatus(req.user, trialDays);
  if (cfg.proOnly ? status.access !== 'full' && !status.isAdmin : !access.hasFullAccess(status)) {
    return res.status(403).json({ error: 'المساعد الذكي متاح بعد تفعيل الاشتراك.', code: 'paywall', status });
  }

  const raw = Array.isArray(req.body?.messages) ? req.body.messages : [];
  const history = raw
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 4000) }))
    .slice(-6); // محادثة قصيرة: آخر ٣ أسئلة/أجوبة فقط
  if (!history.length || history[history.length - 1].role !== 'user') {
    return res.status(400).json({ error: 'اكتب سؤالك أولًا.' });
  }
  if (history[history.length - 1].content.length < 2) {
    return res.status(400).json({ error: 'اكتب سؤالًا أوضح.' });
  }

  if (!rateOk(req.user.id)) {
    return res.status(429).json({ error: 'أرسلت رسائل كثيرة خلال وقت قصير — انتظر قليلًا.' });
  }

  // سياق الدرس (اختياري): محتوى الدرس ليجيب المساعد عنه
  // لا تُمرَّر الدروس غير المنشورة (أو ضمن وحدة/مادة غير منشورة) للمساعد أصلًا
  // حتى للمشترك — تقرير التدقيق الأمني P2-3 (تسريب محتوى عبر lessonId)
  let lessonContext = '';
  const lessonId = req.body?.lessonId ? Number(req.body.lessonId) : null;
  if (lessonId) {
    const lesson = await db.get(
      `SELECT l.title, l.content, u.title AS unit_title, s.name AS subject_name
         FROM lessons l JOIN units u ON u.id = l.unit_id JOIN subjects s ON s.id = u.subject_id
        WHERE l.id = ? AND l.is_published = TRUE AND u.is_published = TRUE AND s.is_published = TRUE`,
      [lessonId]
    );
    if (lesson) {
      lessonContext = `المادة: ${lesson.subject_name} — الوحدة: ${lesson.unit_title} — الدرس: ${lesson.title}\n${String(lesson.content || '').slice(0, 5000)}`;
    }
  }

  // بنك الأسئلة المرتبط بالدرس (إن وُجد) + قائمة مواد المنصة
  let extraContext = '';
  if (lessonId) {
    const qs = await db.all(
      `SELECT qq.text, qq.type, qq.options
         FROM questions qq JOIN quizzes z ON z.id = qq.quiz_id
        WHERE z.lesson_id = ? AND z.is_published = TRUE
        ORDER BY qq.id ASC LIMIT 12`,
      [lessonId]
    );
    if (qs.length) {
      extraContext += 'أسئلة موجودة في بنك أسئلة هذا الدرس (استخدمها مرجعًا عند طلب أسئلة):\n' +
        qs.map((q, i) => `${i + 1}. ${String(q.text).slice(0, 200)}`).join('\n') + '\n';
    }
  }
  if (!lessonId) {
    const rel = await relevantLessons(db, history[history.length - 1].content).catch(() => '');
    if (rel) extraContext += rel;
  }
  extraContext += await assistant.platformContext(db);

  try {
    const r = await assistant.chat({ messages: history, lessonContext, extraContext });
    res.json({ ok: true, reply: r.reply, model: r.model });
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message || 'تعذّر الحصول على الرد.' });
  }
});

/* ---------- إعدادات المدير ---------- */

router.get('/admin/assistant', needAdmin, async (req, res) => {
  const cfg = await assistant.getConfig();
  res.json({
    enabled: !!cfg.key && cfg.enabled,
    hasKey: !!cfg.key,
    keySource: cfg.keySource,
    model: cfg.model,
    proOnly: cfg.proOnly,
  });
});

router.post('/admin/assistant', needAdmin, async (req, res) => {
  const b = req.body || {};
  if (b.apiKey !== undefined) {
    const key = String(b.apiKey || '').trim();
    if (key && !/^sk-[A-Za-z0-9_-]{16,}$/.test(key)) {
      return res.status(400).json({ error: 'صيغة مفتاح DeepSeek تبدو غير صحيحة (يبدأ بـ sk-).' });
    }
    if (key) await settings.setSetting('assistant.apiKey', key);
  }
  if (b.model !== undefined) {
    const m = String(b.model || '').trim();
    if (!/^[a-z0-9._-]{2,40}$/i.test(m)) return res.status(400).json({ error: 'اسم الموديل غير صحيح.' });
    await settings.setSetting('assistant.model', m);
  }
  if (b.enabled !== undefined) await settings.setSetting('assistant.enabled', b.enabled ? '1' : '0');
  if (b.proOnly !== undefined) await settings.setSetting('assistant.proOnly', b.proOnly ? '1' : '0');
  if (b.clearKey === true) await settings.setSetting('assistant.apiKey', '');
  const cfg = await assistant.getConfig();
  res.json({ ok: true, enabled: !!cfg.key && cfg.enabled, hasKey: !!cfg.key, keySource: cfg.keySource, model: cfg.model, proOnly: cfg.proOnly });
});

router.post('/admin/assistant/test', needAdmin, async (req, res) => {
  try {
    const r = await assistant.chat({ messages: [{ role: 'user', content: 'قل: مرحبًا، أنا المساعد الذكي.' }] });
    res.json({ ok: true, reply: String(r.reply).slice(0, 300) });
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message });
  }
});

module.exports = router;
