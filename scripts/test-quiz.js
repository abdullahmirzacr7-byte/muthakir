#!/usr/bin/env node

const BASE = (process.env.SMOKE_BASE || 'http://localhost:3000').replace(/\/+$/, '');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@muthakir.app';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
let pass = 0, fail = 0;
const check = (n, c, x='') => { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗', n, x); } };
function client() {
  let cookie = '';
  return {
    get cookie() { return cookie; },
    async call(method, path, body) {
      const headers = { ...(body ? {'Content-Type':'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {}) };
      const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
      const sc = res.headers.getSetCookie().map(x=>x.split(';')[0]).filter(x=>x.startsWith('mz_sid=')).pop();
      if (sc) cookie = sc;
      const j = await res.json().catch(()=>null);
      return { status: res.status, json: j };
    }
  };
}
(async () => {
  const admin = client();
  let r = await admin.call('POST', '/api/auth/login', { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  check('admin login', r.status === 200);

  a: {
    // quiz for demo subject 3 (الرياضيات 1)
    const content = (await admin.call('GET', '/api/admin/content')).json;
    const subjId = content.subjects[0] ? content.subjects[0].id : null;
    r = await admin.call('POST', '/api/admin/quizzes', { title: 'اختبار تجريبي — ' + Date.now(), subjectId: subjId, description: 'اختبار قصير', passScore: 60, timeLimitMin: 10 });
    check('create quiz → 201', r.status === 201, JSON.stringify(r.json));
    const qz = r.json.quiz.id;

    r = await admin.call('POST', `/api/admin/quizzes/${qz}/questions`, { type: 'mcq', text: 'ما هي الدالة؟', options: ['علاقة تربط كل عنصر بمدخل واحد', 'رقم ثابت', 'معادلة دائمًا'], answer: 0, explanation: 'الدالة علاقة بين مجموعتين.', points: 2 });
    check('add mcq', r.status === 201, JSON.stringify(r.json));
    const q1 = r.json.question.id;
    r = await admin.call('POST', `/api/admin/quizzes/${qz}/questions`, { type: 'truefalse', text: 'الدالة الخطية ميلها ثابت.', answer: true, points: 1 });
    check('add truefalse', r.status === 201);
    const q2 = r.json.question.id;
    r = await admin.call('POST', `/api/admin/quizzes/${qz}/questions`, { type: 'short', text: 'صيغة الدالة الخطية', answer: 'د(س) = أ س + ب | د(س)=أس+ب', points: 2, explanation: 'الميل أ والجزء الثابت ب' });
    check('add short', r.status === 201);
    const q3 = r.json.question.id;
    // invalid question
    r = await admin.call('POST', `/api/admin/quizzes/${qz}/questions`, { type: 'mcq', text: 'سؤال بلا خيارات', options: ['خيار واحد'], answer: 0 });
    check('invalid mcq (خيار واحد) → 400', r.status === 400);

    r = await admin.call('GET', `/api/admin/quizzes/${qz}`);
    check('admin quiz detail: 3 questions', r.status === 200 && r.json.questions.length === 3, JSON.stringify(r.json).slice(0,200));
    check('admin sees answers', JSON.stringify(r.json.questions[0].answer) === '[0]');

    // student
    const st = client();
    const sEmail = `qz+${Date.now()}@test.local`;
    r = await st.call('POST', '/api/auth/signup', { name: 'Quiz Tester', email: sEmail, password: 'QuizPass1234' });
    check('student signup → 201', r.status === 201, JSON.stringify(r.json));
    r = await st.call('GET', '/api/quizzes');
    check('student quizzes list', r.status === 200 && r.json.quizzes.some(x => x.id === qz && x.questionsCount === 3), JSON.stringify(r.json).slice(0,300));
    r = await st.call('GET', `/api/quizzes/${qz}`);
    check('student quiz detail no answers', r.status === 200 && r.json.questions.length === 3 && !('answer' in r.json.questions[0]) && !('explanation' in r.json.questions[0]));
    check('truefalse options', JSON.stringify(r.json.questions[1].options) === '["صح","خطأ"]');

    // submit: q1 right, q2 wrong, q3 right (alternate wording with normalization)
    r = await st.call('POST', `/api/quizzes/${qz}/submit`, { answers: { [q1]: 0, [q2]: 1, [q3]: 'د(س)=أس+ب' } });
    check('submit → 200', r.status === 200, JSON.stringify(r.json).slice(0,200));
    check('score = 4/5, 80%', r.json.score === 4 && r.json.maxScore === 5 && r.json.percent === 80, JSON.stringify({ s: r.json.score, m: r.json.maxScore, p: r.json.percent }));
    check('passed true (>=60)', r.json.passed === true);
    check('details: 3 items + explanations', r.json.details.length === 3 && r.json.details[0].correct === true && r.json.details[1].correct === false && r.json.details[2].correct === true && r.json.details[0].explanation.length > 0);
    check('correctAnswer shown', r.json.details[1].correctAnswer === 'صح');

    // submit all wrong
    r = await st.call('POST', `/api/quizzes/${qz}/submit`, { answers: { [q1]: 2, [q2]: 1, [q3]: 'لا أدري' } });
    check('all wrong → 0%', r.json.percent === 0 && r.json.passed === false);

    // attempts list
    r = await st.call('GET', `/api/quizzes/${qz}/attempts`);
    check('attempts 2', r.status === 200 && r.json.attempts.length === 2);
    r = await st.call('GET', `/api/quizzes/${qz}`);
    check('quiz shows myAttempts=2, best 80', r.json.attempts.length === 2 && r.json.attempts[1].percent === 80, JSON.stringify(r.json.attempts));

    // pro-only quiz locked for expired student? student is on trial (access full). Create pro quiz and test with... skip.
    // permissions
    r = await st.call('GET', '/api/admin/quizzes');
    check('student on admin quizzes → 403', r.status === 403);
    r = await st.call('POST', `/api/admin/quizzes/${qz}/questions`, { text: 'x' });
    check('student add question → 403', r.status === 403);

    // edit quiz + delete question + delete quiz
    r = await admin.call('PATCH', `/api/admin/quizzes/${qz}`, { passScore: 70, isPro: true });
    check('patch quiz', r.status === 200 && r.json.quiz.pass_score === 70 && r.json.quiz.isPro === true);
    r = await admin.call('DELETE', `/api/admin/questions/${q3}`);
    check('delete question', r.status === 200);
    r = await admin.call('DELETE', `/api/admin/quizzes/${qz}`);
    check('delete quiz', r.status === 200);
  }

  console.log(`\nالنتيجة: نجحت ${pass} — فشلت ${fail}`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ERR', e); process.exit(1); });
