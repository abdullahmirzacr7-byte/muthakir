'use strict';

const $ = (s) => document.querySelector(s);

const fmtDate = (iso) => {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-gregory', {
      year: 'numeric', month: 'long', day: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
};

function initial(name) {
  const t = (name || '').trim();
  return t ? t[0] : '؟';
}

async function load() {
  const res = await fetch('/api/auth/me');
  const data = await res.json().catch(() => ({ user: null }));
  if (!data.user) {
    location.href = '/';
    return;
  }
  const u = data.user;

  document.title = `مُذاكِر — ${u.name}`;
  $('#chipName').textContent = u.name;
  $('#chipAvatar').textContent = initial(u.name);
  $('#heroTitle').textContent = `أهلًا، ${u.name.split(' ')[0]} 👋`;

  $('#accName').textContent = u.name;
  $('#accEmail').textContent = u.email;
  $('#accRole').textContent = u.role === 'admin' ? 'مدير' : 'طالب';
  $('#accPlan').textContent = u.plan === 'pro' ? 'مميّزة' : 'مجانية';
  $('#accSince').textContent = fmtDate(u.createdAt);

  if (u.role === 'admin') {
    $('#adminBadge').classList.remove('hidden');
    $('#adminCard').style.display = 'block';
  }

  if (u.plan === 'pro') {
    const b = $('#planBadge');
    b.className = 'badge pro';
    b.textContent = 'الخطة: مميّزة';
  }
}

$('#logoutBtn').addEventListener('click', async () => {
  const btn = $('#logoutBtn');
  btn.disabled = true;
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
  } finally {
    location.href = '/';
  }
});

$('#redeemBtn').addEventListener('click', () => {
  alert('تفعيل الاشتراك بالرمز سيُضاف في الخطوة القادمة.');
});

load().catch(() => {
  $('#heroSub').textContent = 'تعذّر تحميل بيانات الحساب. أعد تحميل الصفحة.';
});
