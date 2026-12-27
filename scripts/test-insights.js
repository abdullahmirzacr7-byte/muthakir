#!/usr/bin/env node
/**
 * اختبارات الميزات الذكية: التقدّم/نقاط الضعف · البحث · تصدير المحتوى · إحصاءات المدير.
 * التشغيل: ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run test:insights
 */
const BASE = (process.env.SMOKE_BASE || 'http://localhost:3000').replace(/\/+$/, '');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@muthakir.app';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
let pass = 0, fail = 0;
const check = (n, c, x = '') => { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗', n, x); } };

function client() {
  let cookie = '';
  return {
    async call(method, path, body) {
      const headers = { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) };
      const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
      const sc = res.headers.getSetCookie().map((x) => x.split(';')[0]).filter((x) => x.startsWith('mz_sid=')).pop();
      if (sc) cookie = sc;
      return { status: res.status, json: await res.json().catch(() => null) };
    },
  };
}

(async () => {
  // تنظيف: نطاق المساعد محصور في المنهج المتاح (فحص ثابت على نص التعليمات)
  const assistant = require('../src/assistant');
  check('SYSTEM_PROMPT: منع خارج المنهج', /يُمنع منعًا تامًا/.test(assistant.SYSTEM_PROMPT) && /خارج المنهج المتاح/.test(assistant.SYSTEM_PROMPT));
  check('SYSTEM_PROMPT: لا شرح للموضوع الخارجي', /لا تشرح الموضوع الخارجي إطلاقًا/.test(assistant.SYSTEM_PROMPT));
  const admin = client();
  let r = await admin.call('POST', '/api/auth/login', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  check('admin login', r.status === 200);

  // إحصاءات المدير: الحقول الجديدة
  r = await admin.call('GET', '/api/admin/stats');
  const s = r.json || {};
  check('stats: subjects/lessons/questions/attempts', ['subjects', 'lessons', 'questions', 'attempts', 'avgPercent', 'activeThisWeek'].every((k) => typeof s[k] === 'number'), JSON.stringify(s).slice(0, 200));

  // تجهيز مادة اختبار صغيرة إن كانت القاعدة فارغة (حتى يعمل الاختبار على قاعدة جديدة في CI)
  let createdSubjectId = null;
  {
    const sl0 = await admin.call('GET', '/api/admin/content');
    const hasContent = (sl0.json.subjects || []).some((x) => (x.units || []).some((u) => (u.lessons || []).length > 0));
    if (!hasContent) {
      r = await admin.call('POST', '/api/admin/subjects', { name: 'مادة اختبار الذكاء', stage: 'اختبار', icon: '🧪' });
      createdSubjectId = r.json?.subject?.id;
      r = await admin.call('POST', '/api/admin/units', { subjectId: createdSubjectId, title: 'وحدة تجريبية' });
      const unitId = r.json?.unit?.id;
      r = await admin.call('POST', '/api/admin/lessons', { unitId, title: 'درس تجريبي', content: 'محتوى تجريبي للاختبار الآلي.', isFree: true });
      const lessonId = r.json?.lesson?.id;
      r = await admin.call('POST', '/api/admin/quizzes', { title: 'اختبار تجريبي — الذكاء', subjectId: createdSubjectId, lessonId, description: 'اختبار قصير', passScore: 50, timeLimitMin: 10 });
      const qzId = r.json?.quiz?.id;
      await admin.call('POST', `/api/admin/quizzes/${qzId}/questions`, { type: 'mcq', text: 'أي رقم زوجي؟', options: ['3', '5', '7', '8'], answer: 3, explanation: '8 عدد زوجي.', points: 1 });
      await admin.call('POST', `/api/admin/quizzes/${qzId}/questions`, { type: 'mcq', text: 'ما ناتج 2 + 3؟', options: ['4', '5', '6', '7'], answer: 1, explanation: '2 + 3 = 5.', points: 1 });
      await admin.call('POST', `/api/admin/quizzes/${qzId}/questions`, { type: 'truefalse', text: 'الشمس نجم.', answer: true, explanation: 'الشمس نجم.', points: 1 });
      await admin.call('POST', `/api/admin/quizzes/${qzId}/questions`, { type: 'short', text: 'ما عاصمة السعودية؟', answer: 'الرياض|رياض', explanation: 'الرياض.', points: 1 });
      check('تهيئة مادة اختبار صغيرة', !!createdSubjectId && !!qzId);
      // اختبار عام (شهري) لاختبار تصدير Exams
      r = await admin.call('POST', '/api/admin/quizzes', { title: 'اختبار شهري تجريبي — الذكاء', subjectId: createdSubjectId, category: 'monthly', description: 'وصف', passScore: 50, timeLimitMin: 20 });
      const exId = r.json?.quiz?.id;
      await admin.call('POST', `/api/admin/quizzes/${exId}/questions`, { type: 'mcq', text: 'أي مما يلي كوكب؟', options: ['الأرض', 'الشمس', 'القمر', 'النجم'], answer: 0, explanation: 'الأرض كوكب.', points: 1 });
      await admin.call('POST', `/api/admin/quizzes/${exId}/questions`, { type: 'truefalse', text: 'الماء يغلي عند 100 درجة.', answer: true, explanation: 'عند الضغط الجوي العادي.', points: 1 });
      await admin.call('POST', `/api/admin/quizzes/${exId}/questions`, { type: 'short', text: 'اكتب رمز عنصر الذهب.', answer: 'Au|au', explanation: 'Au.', points: 1 });
    }
  }

  // طالب جديد
  const st = client();
  const email = `ins${Date.now()}@test.local`;
  r = await st.call('POST', '/api/auth/signup', { name: 'Insight Test', email, password: 'UserPass1234' });
  check('signup → 201', r.status === 201);

  // insights: الشكل العام + تقدّم لكل مادة
  r = await st.call('GET', '/api/me/insights');
  const ins = r.json || {};
  check('insights → 200', r.status === 200);
  check('insights.progress مصفوفة', Array.isArray(ins.progress));
  check('insights.progress لكل مادة total/done/percent', ins.progress.every((p) => typeof p.total === 'number' && typeof p.done === 'number' && typeof p.percent === 'number'), JSON.stringify(ins.progress).slice(0, 200));
  check('insights.quizzes.attempts = 0 لمستخدم جديد', ins.quizzes && ins.quizzes.attempts === 0);
  check('insights.weak مصفوفة فارغة لمستخدم جديد', Array.isArray(ins.weak) && ins.weak.length === 0);
  check('insights.recent مصفوفة', Array.isArray(ins.recent));

  // حلّ اختبار الدرس الأول (4 أسئلة) بإجابات خاطئة → يجب أن يظهر نقاط ضعف
  const subjList = await st.call('GET', '/api/subjects');
  const subj = (subjList.json.subjects || []).find((x) => x.lessonsCount > 0);
  if (subj) {
    const full = await st.call('GET', `/api/subjects/${subj.id}`);
    const lesson = (full.json.units || []).flatMap((u) => u.lessons || []).find((l) => !l.locked);
    if (lesson) {
      const quizzes = await st.call('GET', `/api/quizzes?lesson_id=${lesson.id}`);
      const qz = (quizzes.json.quizzes || [])[0];
      if (qz) {
        const detail = await st.call('GET', `/api/quizzes/${qz.id}`);
        const answers = {};
        for (const q of detail.json.questions || []) answers[q.id] = q.type === 'mcq' ? 0 : q.type === 'truefalse' ? false : 'جواب خاطئ تمامًا';
        const sub = await st.call('POST', `/api/quizzes/${qz.id}/submit`, { answers });
        check('submit quiz → 200', sub.status === 200, JSON.stringify(sub.json).slice(0, 150));
        r = await st.call('GET', '/api/me/insights');
        const ins2 = r.json || {};
        check('insights: attempts = 1', ins2.quizzes && ins2.quizzes.attempts === 1);
        check('insights: نقاط الضعف تظهر بعد محاولة', Array.isArray(ins2.weak) && ins2.weak.length > 0, JSON.stringify(ins2.weak).slice(0, 200));
        check('weak: لكل عنصر wrongs/seen/quizId/text', (ins2.weak || []).every((w) => w.wrongs >= 1 && w.seen >= 1 && w.quizId && w.text));
        check('insights: recent يحتوي المحاولة', Array.isArray(ins2.recent) && ins2.recent.length === 1 && ins2.recent[0].quizId === qz.id);
      } else {
        check('اختبار درس متاح للمادة الأولى', false);
      }
    } else {
      check('درس مجاني متاح', false);
    }
  } else {
    check('توجد مادة منشورة', false);
  }

  // البحث: كلمة موجودة، وكلمة غير موجودة، ومحارف ESCAPE
  const q1 = encodeURIComponent('المتباين');
  r = await st.call('GET', `/api/search?q=${q1}`);
  check('search → 200', r.status === 200);
  check('search: استجابة فيها lessons/quizzes/subjects', Array.isArray(r.json.lessons) && Array.isArray(r.json.quizzes) && Array.isArray(r.json.subjects));
  r = await st.call('GET', '/api/search?q=' + encodeURIComponent('xxzzqqnotfound'));
  check('search: كلمة غير موجودة → نتائج فارغة', r.status === 200 && r.json.lessons.length === 0 && r.json.quizzes.length === 0);
  r = await st.call('GET', '/api/search?q=' + encodeURIComponent('100%_'));
  check('search: رموز ESCAPE لا تُسبب خطأ', r.status === 200, JSON.stringify(r.json).slice(0, 120));
  r = await st.call('GET', '/api/search?q=a');
  check('search: أقل من حرفين → فارغ', r.status === 200 && r.json.lessons.length === 0);

  // التصدير (مدير)
  r = await admin.call('GET', '/api/admin/content/export');
  check('export all → 200 وفيها subjects', r.status === 200 && Array.isArray(r.json.subjects));
  const exported = (r.json.subjects || []).find((x) => (x.units || []).some((u) => (u.lessons || []).length));
  check('export: مادة فيها وحدات ودروس', !!exported);
  const withExams = (r.json.subjects || []).find((x) => (x.exams || []).length > 0);
  check('export: مادة فيها اختبارات (exams)', !!withExams);
  if (exported) {
    const lessonQ = exported.units.reduce((a, u) => a + u.lessons.reduce((b, l) => b + ((l.quiz && l.quiz.questions) || []).length, 0), 0);
    check('export: أسئلة الدروس موجودة', lessonQ > 0, `lessonQ=${lessonQ}`);
  }
  if (withExams) {
    check('export: اختبارات (exams) مصنّفة', withExams.exams.every((e) => e.category && Array.isArray(e.questions)));
    const mcq = withExams.exams.flatMap((e) => e.questions).find((q) => q.type === 'mcq');
    check('export: صيغة MCQ (options + answer رقم)', !!mcq && Array.isArray(mcq.options) && Number.isInteger(mcq.answer));
    const tf = withExams.exams.flatMap((e) => e.questions).find((q) => q.type === 'truefalse');
    check('export: صيغة صح/خطأ (answer boolean)', !!tf && typeof tf.answer === 'boolean');
    const sh = withExams.exams.flatMap((e) => e.questions).find((q) => q.type === 'short');
    check('export: صيغة إجابة قصيرة (نص ببدائل |)', !!sh && typeof sh.answer === 'string');
  }
  r = await admin.call('GET', '/api/admin/content/export?subject_id=999999');
  check('export: مادة غير موجودة → 404', r.status === 404);
  r = await st.call('GET', '/api/admin/content/export');
  check('export: طالب → 403', r.status === 403);

  // تنظيف: حذف المادة التجريبية التي أنشأناها
  if (createdSubjectId) {
    r = await admin.call('DELETE', `/api/admin/subjects/${createdSubjectId}`);
    check('تنظيف المادة التجريبية', r.status === 200);
  }

  console.log(`\nالنتيجة: نجحت ${pass} — فشلت ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERR', e); process.exit(1); });
