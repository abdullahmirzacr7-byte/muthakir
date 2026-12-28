'use strict';

const $ = (s) => document.querySelector(s);

const tabs = $('.tabs');
const tabLogin = $('#tabLogin');
const tabSignup = $('#tabSignup');
const loginForm = $('#loginForm');
const signupForm = $('#signupForm');
const alertBox = $('#alertBox');
const headTitle = $('#headTitle');
const headSub = $('#headSub');

/* ---------- التنبيهات ---------- */

let alertTimer = null;
function showAlert(msg, type = 'error') {
  alertBox.className = `alert ${type}`;
  alertBox.textContent = msg;
  clearTimeout(alertTimer);
  // رسائل الخطأ تبقى حتى يُصحّحها المستخدم أو ينتقل لتبويب آخر
  if (type === 'ok') alertTimer = setTimeout(() => alertBox.classList.add('hidden'), 5000);
}
function clearAlert() {
  alertBox.classList.add('hidden');
  alertBox.textContent = '';
}
function markInvalid(input, bad, msg) {
  input.classList.toggle('invalid', !!bad);
  if (bad) {
    input.focus();
    if (msg) showAlert(msg, 'error');
  }
}

/* ---------- التبويبات ---------- */

function setTab(name) {
  const isLogin = name === 'login';
  tabs.dataset.active = isLogin ? 'login' : 'signup';
  tabLogin.classList.toggle('active', isLogin);
  tabSignup.classList.toggle('active', !isLogin);
  tabLogin.setAttribute('aria-selected', String(isLogin));
  tabSignup.setAttribute('aria-selected', String(!isLogin));
  loginForm.classList.toggle('hidden', !isLogin);
  signupForm.classList.toggle('hidden', isLogin);
  headTitle.textContent = isLogin ? 'مرحبًا بعودتك' : 'أنشئ حسابك المجاني';
  headSub.textContent = isLogin
    ? 'سجّل دخولك لمتابعة مراجعتك.'
    : 'خطوة واحدة وتصبح جاهزًا للمراجعة.';
  clearAlert();
  (isLogin ? $('#loginEmail') : $('#signupName')).focus();
}

tabLogin.addEventListener('click', () => setTab('login'));
tabSignup.addEventListener('click', () => setTab('signup'));
$('#goSignup').addEventListener('click', (e) => { e.preventDefault(); setTab('signup'); });
$('#goLogin').addEventListener('click', (e) => { e.preventDefault(); setTab('login'); });

/* ---------- إظهار كلمة المرور ---------- */

document.querySelectorAll('.eye-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const input = document.getElementById(btn.dataset.eye);
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    btn.textContent = show ? '🙈' : '👁';
    btn.setAttribute('aria-label', show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور');
  });
});

/* ---------- إرسال الطلبات ---------- */

async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) throw new Error(data.error || 'تعذّر الاتصال بالخادم، جرّب مرة أخرى.');
  return data;
}

function setLoading(btn, loading, label) {
  btn.disabled = loading;
  btn.innerHTML = loading
    ? '<span class="spinner"></span>'
    : `<span class="btn-label">${label}</span>`;
}

/* ---------- تسجيل الدخول ---------- */

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();

  const emailEl = $('#loginEmail');
  const passEl = $('#loginPassword');
  const email = emailEl.value.trim().toLowerCase();
  const password = passEl.value;

  if (!email) return markInvalid(emailEl, true, 'اكتب بريدك الإلكتروني.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return markInvalid(emailEl, true, 'صيغة البريد الإلكتروني غير صحيحة.');
  if (!password) return markInvalid(passEl, true, 'اكتب كلمة المرور.');

  const btn = $('#loginBtn');
  setLoading(btn, true);
  try {
    await postJson('/api/auth/login', { email, password });
    btn.innerHTML = '<span class="spinner"></span>';
    location.href = '/app';
  } catch (err) {
    setLoading(btn, false, 'دخول');
    showAlert(err.message, 'error');
  }
});

/* ---------- إنشاء حساب ---------- */

signupForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlert();

  const nameEl = $('#signupName');
  const emailEl = $('#signupEmail');
  const passEl = $('#signupPassword');
  const confirmEl = $('#signupConfirm');

  const name = nameEl.value.trim().replace(/\s+/g, ' ');
  const email = emailEl.value.trim().toLowerCase();
  const password = passEl.value;
  const grade = $('#signupGrade').value;

  if (name.length < 2) return markInvalid(nameEl, true, 'اكتب اسمك الكامل (حرفان على الأقل).');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return markInvalid(emailEl, true, 'صيغة البريد الإلكتروني غير صحيحة.');
  if (password.length < 8) return markInvalid(passEl, true, 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
  if (!/\p{L}/u.test(password) || !/\d/.test(password))
    return markInvalid(passEl, true, 'كلمة المرور يجب أن تحتوي على أحرف وأرقام معًا.');
  if (password !== confirmEl.value) return markInvalid(confirmEl, true, 'كلمتا المرور غير متطابقتين.');
  if (!grade) return markInvalid($('#signupGrade'), true, 'اختر صفك الدراسي.');

  const btn = $('#signupBtn');
  setLoading(btn, true);
  try {
    await postJson('/api/auth/signup', { name, email, password, grade });
    btn.innerHTML = '<span class="spinner"></span>';
    location.href = '/app';
  } catch (err) {
    setLoading(btn, false, 'إنشاء الحساب');
    showAlert(err.message, 'error');
  }
});

/* ---------- إزالة تحديد الخطأ عند الكتابة ---------- */

document.querySelectorAll('.field input').forEach((inp) => {
  inp.addEventListener('input', () => inp.classList.remove('invalid'));
});

/* ---------- تسجيل الدخول الاجتماعي (Google · Apple · Microsoft · GitHub) ---------- */

const OAUTH_ICONS = {
  google:
    '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
  apple:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#111" d="M16.37 12.6c.02 2.6 2.28 3.47 2.31 3.48-.02.06-.36 1.24-1.19 2.45-.72 1.05-1.46 2.09-2.64 2.11-1.15.02-1.52-.68-2.84-.68-1.32 0-1.73.66-2.82.7-1.13.04-1.99-1.13-2.72-2.17-1.48-2.14-2.61-6.05-1.09-8.69.75-1.31 2.1-2.14 3.56-2.16 1.11-.02 2.16.75 2.84.75.68 0 1.96-.92 3.3-.79.56.02 2.14.23 3.16 1.71-.08.05-1.88 1.1-1.87 3.29M14.2 4.6c.6-.73 1.01-1.74.9-2.75-.87.04-1.93.58-2.55 1.31-.56.64-1.05 1.67-.92 2.66.97.07 1.96-.49 2.57-1.22"/></svg>',
  microsoft:
    '<svg viewBox="0 0 23 23" aria-hidden="true"><path fill="#f35325" d="M1 1h10v10H1z"/><path fill="#81bc06" d="M12 1h10v10H12z"/><path fill="#05a6f0" d="M1 12h10v10H1z"/><path fill="#ffba08" d="M12 12h10v10H12z"/></svg>',
  github:
    '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="#181717" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>',
};

const OAUTH_ERRORS = {
  cancelled: 'تم إلغاء تسجيل الدخول.',
  state: 'انتهت صلاحية الجلسة، حاول مرة أخرى.',
  disabled: 'هذه الطريقة غير مفعّلة حاليًا.',
  exchange: 'تعذّر إكمال تسجيل الدخول، حاول مرة أخرى.',
  email: 'لم نتمكن من الحصول على بريدك الإلكتروني من المزوّد.',
  unverified: 'بريدك الإلكتروني غير موثّق عند المزوّد.',
  inactive: 'هذا الحساب موقوف. تواصل مع الإدارة.',
};

async function loadProviders() {
  try {
    const res = await fetch('/api/auth/providers');
    const { providers } = await res.json();
    if (!providers || !providers.length) return;
    const list = $('#oauthList');
    list.innerHTML = providers
      .map(
        (p) =>
          `<a class="oauth-btn" href="/api/auth/oauth/${encodeURIComponent(p.id)}">` +
          `${OAUTH_ICONS[p.id] || ''}<span>المتابعة باستخدام ${p.label}</span></a>`
      )
      .join('');
    list.classList.remove('hidden');
    $('#oauthDivider').classList.remove('hidden');
  } catch {
    /* لا شيء: الأزرار غير ضرورية لبقية الصفحة */
  }
}

function showOauthErrorFromUrl() {
  const params = new URLSearchParams(location.search);
  const code = params.get('oauth_error');
  if (!code) return;
  showAlert(OAUTH_ERRORS[code] || 'تعذّر تسجيل الدخول. حاول مرة أخرى.', 'error');
  params.delete('oauth_error');
  const qs = params.toString();
  history.replaceState(null, '', location.pathname + (qs ? `?${qs}` : ''));
}

/* ---------- قائمة الصفوف في نموذج إنشاء الحساب (من كتالوج المناهج) ---------- */

(async () => {
  const sel = $('#signupGrade');
  if (!sel) return;
  try {
    const res = await fetch('/api/catalog');
    const { stages } = await res.json();
    for (const st of stages || []) {
      const opt = document.createElement('option');
      opt.value = st.name;
      opt.textContent = st.name;
      sel.appendChild(opt);
    }
  } catch {
    /* فشل التحميل: يبقى الخيار الوحيد ويظهر تحقق «اختر صفك الدراسي» عند الإرسال */
  }
})();

loadProviders();
showOauthErrorFromUrl();

$('#loginEmail').focus();
