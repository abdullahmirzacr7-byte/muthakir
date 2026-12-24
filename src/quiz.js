'use strict';

/** منطق الاختبارات: تطبيع النصوص وتصحيح الإجابات */

function normalize(s) {
  return String(s ?? '')
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[إأآا]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function parseJson(text, fallback) {
  try {
    const v = JSON.parse(text);
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

/** يحوّل مدخلات لوحة المدير إلى صيغة التخزين القياسية */
function buildQuestion(body) {
  const type = ['mcq', 'truefalse', 'short'].includes(body?.type) ? body.type : 'mcq';
  const text = String(body?.text ?? '').trim().slice(0, 2000);
  if (text.length < 3) return { error: 'نص السؤال مطلوب.' };

  const explanation = String(body?.explanation ?? '').trim().slice(0, 2000);
  const points = Math.min(Math.max(parseInt(body?.points, 10) || 1, 1), 50);

  if (type === 'mcq') {
    const options = (Array.isArray(body?.options) ? body.options : String(body?.options || '').split('\n'))
      .map((o) => String(o ?? '').trim())
      .filter((o) => o.length > 0)
      .slice(0, 8);
    if (options.length < 2) return { error: 'أضف خيارين على الأقل.' };
    let ans = body?.answer;
    let idx = null;
    if (Array.isArray(ans)) idx = ans.length ? Number(ans[0]) : null;
    else if (ans !== undefined && ans !== null && ans !== '') {
      const num = Number(ans);
      idx = Number.isInteger(num) ? num : options.findIndex((o) => normalize(o) === normalize(ans));
    }
    if (!Number.isInteger(idx) || idx < 0 || idx >= options.length) return { error: 'حدّد الإجابة الصحيحة.' };
    return { question: { type, text, options: JSON.stringify(options), answer: JSON.stringify([idx]), explanation, points } };
  }

  if (type === 'truefalse') {
    let ans = body?.answer;
    if (Array.isArray(ans)) ans = ans[0];
    let idx = null;
    if (typeof ans === 'boolean') idx = ans ? 0 : 1;
    else if (ans === 0 || ans === 1 || ans === '0' || ans === '1') idx = Number(ans);
    else if (typeof ans === 'string') {
      const a = normalize(ans);
      if (a === normalize('صح') || a === 'true') idx = 0;
      else if (a === normalize('خطأ') || a === 'false') idx = 1;
    }
    if (idx !== 0 && idx !== 1) return { error: 'حدّد الإجابة الصحيحة (صح/خطأ).' };
    return { question: { type, text, options: JSON.stringify(['صح', 'خطأ']), answer: JSON.stringify([idx]), explanation, points } };
  }

  // short
  let ans = body?.answer;
  if (Array.isArray(ans)) ans = ans.join('|');
  const accepted = String(ans ?? '').split('|').map((x) => x.trim()).filter(Boolean).slice(0, 10);
  if (!accepted.length) return { error: 'أدخل الإجابة الصحيحة (يمكن فصل البدائل بـ |).' };
  return { question: { type, text, options: '[]', answer: JSON.stringify(accepted), explanation, points } };
}

/** الصيغة المعروضة للطالب (بدون كشف الإجابة) */
function publicQuestion(q) {
  return {
    id: q.id,
    type: q.type,
    text: q.text,
    options: parseJson(q.options, []),
    points: q.points,
  };
}

/** تصحيح سؤال واحد */
function gradeOne(q, raw) {
  const answer = parseJson(q.answer, []);
  const points = Number(q.points) || 1;

  if (q.type === 'mcq' || q.type === 'truefalse') {
    const options = parseJson(q.options, []);
    const correct = Number(answer[0]);
    const given = raw === undefined || raw === null || raw === '' ? null : Number(raw);
    const ok = given !== null && Number.isInteger(given) && given === correct;
    return {
      correct: ok,
      earned: ok ? points : 0,
      yourAnswer: given !== null && options[given] !== undefined ? options[given] : null,
      correctAnswer: options[correct] !== undefined ? options[correct] : String(correct),
    };
  }

  const accepted = Array.isArray(answer) ? answer : [answer];
  const text = String(raw ?? '').trim();
  const ok = text.length > 0 && accepted.some((a) => normalize(a) === normalize(text));
  return {
    correct: ok,
    earned: ok ? points : 0,
    yourAnswer: text || null,
    correctAnswer: accepted[0] ?? '',
  };
}

/** تصحيح كامل: يُرجع النتيجة + تفاصيل لكل سؤال */
function gradeAttempt(questions, answers) {
  let score = 0;
  let maxScore = 0;
  const details = [];
  for (const q of questions) {
    const pts = Number(q.points) || 1;
    maxScore += pts;
    const r = gradeOne(q, answers?.[q.id] ?? answers?.[String(q.id)]);
    score += r.earned;
    details.push({
      questionId: q.id,
      text: q.text,
      type: q.type,
      explanation: q.explanation || '',
      points: pts,
      ...r,
    });
  }
  const percent = maxScore > 0 ? Math.round((score / maxScore) * 1000) / 10 : 0;
  return { score, maxScore, percent, details };
}

module.exports = { normalize, parseJson, buildQuestion, publicQuestion, gradeOne, gradeAttempt };
