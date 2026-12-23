'use strict';

const $ = (s) => document.querySelector(s);

const fmt = (iso) => {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-gregory', {
      year: 'numeric', month: 'short', day: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
};

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

function row(u) {
  const roleBadge = u.role === 'admin'
    ? '<span class="badge admin">مدير</span>'
    : '<span class="badge free">طالب</span>';
  const planBadge = u.plan === 'pro'
    ? '<span class="badge pro">مميّزة</span>'
    : '<span class="badge free">مجانية</span>';
  return `
    <tr>
      <td>${u.id}</td>
      <td><span class="mini-avatar">${esc((u.name || '؟').trim()[0] || '؟')}</span>${esc(u.name)}</td>
      <td class="email">${esc(u.email)}</td>
      <td>${roleBadge}</td>
      <td>${planBadge}</td>
      <td>${fmt(u.createdAt)}</td>
      <td>${u.lastLoginAt ? fmt(u.lastLoginAt) : '—'}</td>
    </tr>`;
}

async function api(url) {
  const res = await fetch(url);
  if (res.status === 401 || res.status === 403) {
    location.href = '/app';
    throw new Error('غير مصرّح');
  }
  if (!res.ok) throw new Error('فشل الطلب');
  return res.json();
}

async function loadStats() {
  const s = await api('/api/admin/stats');
  $('#stUsers').textContent = s.users;
  $('#stStudents').textContent = s.students;
  $('#stPro').textContent = s.pro;
  $('#stWeek').textContent = s.newThisWeek;
  $('#refreshedAt').textContent = 'آخر تحديث: ' + new Date().toLocaleTimeString('ar-SA');
}

async function loadUsers() {
  const q = $('#searchInput').value.trim();
  const body = $('#usersBody');
  try {
    const { users } = await api('/api/admin/users' + (q ? '?q=' + encodeURIComponent(q) : ''));
    $('#usersCount').textContent = `${users.length} مستخدم`;
    body.innerHTML = users.length
      ? users.map(row).join('')
      : '<tr><td colspan="7"><div class="empty">لا توجد نتائج مطابقة.</div></td></tr>';
  } catch (e) {
    body.innerHTML = '<tr><td colspan="7"><div class="empty">تعذّر تحميل المستخدمين.</div></td></tr>';
  }
}

let t = null;
$('#searchInput').addEventListener('input', () => {
  clearTimeout(t);
  t = setTimeout(loadUsers, 250);
});

$('#refreshBtn').addEventListener('click', () => { loadStats(); loadUsers(); });

$('#logoutBtn').addEventListener('click', async () => {
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  location.href = '/';
});

/* ---------- تسجيل الدخول الاجتماعي: إعداد المزوّدين ---------- */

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

function provCard(p) {
  const badge = p.enabled ? '<span class="badge pro">مفعّل</span>' : '<span class="badge soon">غير مفعّل</span>';
  const src = p.source === 'env' ? '<span class="badge free">من ملف .env</span>' : '';

  const inputs = p.fields
    .map((f) => {
      const placeholder = f.secret && f.hasValue ? '•••••• محفوظ — اتركه فارغًا للإبقاء عليه' : f.hint || '';
      if (f.type === 'textarea') {
        return `<div class="field" style="grid-column:1/-1">
            <label>${esc(f.label)}</label>
            <textarea name="${esc(f.key)}" placeholder="${esc(placeholder)}"></textarea>
          </div>`;
      }
      return `<div class="field">
          <label>${esc(f.label)}</label>
          <input name="${esc(f.key)}" type="${esc(f.type)}" dir="ltr" value="${esc(f.value)}"
                 placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false" />
        </div>`;
    })
    .join('');

  return `
    <div class="prov" data-provider="${esc(p.id)}">
      <div class="prov-head">
        <span class="prov-name">${OAUTH_ICONS[p.id] || ''} ${esc(p.label)} ${src}</span>
        ${badge}
      </div>
      <div class="cb-row">
        <span class="cb-label">رابط إعادة التوجيه (Redirect URI) — انسخه والصقه في إعدادات ${esc(p.label)}</span>
        <div class="cb">
          <code>${esc(p.callbackUrl)}</code>
          <button type="button" class="btn btn-ghost btn-sm" data-copy="${esc(p.callbackUrl)}">نسخ</button>
        </div>
      </div>
      <form class="prov-form" data-provider="${esc(p.id)}" autocomplete="off">
        <div class="prov-grid">${inputs}</div>
        <div class="prov-actions">
          <button type="submit" class="btn btn-primary btn-sm">حفظ</button>
          <span class="prov-msg"></span>
        </div>
      </form>
    </div>`;
}

async function loadOauth() {
  const box = document.getElementById('oauthAdminList');
  try {
    const { providers } = await api('/api/admin/oauth');
    box.innerHTML = providers.map(provCard).join('');
  } catch {
    box.innerHTML = '<div class="empty">تعذّر تحميل إعدادات تسجيل الدخول الاجتماعي.</div>';
  }
}

document.addEventListener('submit', async (e) => {
  const form = e.target.closest('.prov-form');
  if (!form) return;
  e.preventDefault();
  const msg = form.querySelector('.prov-msg');
  const body = {};
  for (const el of form.querySelectorAll('input, textarea')) body[el.name] = el.value;
  const btn = form.querySelector('button[type="submit"]');
  btn.disabled = true;
  msg.className = 'prov-msg';
  msg.textContent = '';
  try {
    const res = await fetch('/api/admin/oauth/' + encodeURIComponent(form.dataset.provider), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'تعذّر الحفظ.');
    msg.textContent = data.provider?.enabled ? 'تم الحفظ ✓ والمزوّد مفعّل الآن' : 'تم الحفظ ✓';
    btn.disabled = false;
    setTimeout(loadOauth, 1200);
  } catch (err) {
    msg.className = 'prov-msg err';
    msg.textContent = err.message || 'تعذّر الحفظ.';
    btn.disabled = false;
  }
});

document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-copy]');
  if (!btn) return;
  const text = btn.dataset.copy;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  const old = btn.textContent;
  btn.textContent = 'تم النسخ ✓';
  setTimeout(() => (btn.textContent = old), 1500);
});

/* ---------- تحديثات الموقع (GitHub) ---------- */

let updData = null;

function renderUpdate(d) {
  updData = d;
  const repo = d.repo || {};
  const u = d.update || {};

  $('#updRepo').textContent = repo.remote
    ? String(repo.remote).replace(/^https?:\/\/(www\.)?github\.com\//, '').replace(/\.git$/, '')
    : '—';
  $('#updBranch').textContent = repo.branch || '—';
  $('#updVersion').textContent = repo.short ? 'النسخة الحالية ' + repo.short : '';
  $('#updAuto').checked = !!d.autoUpdate;

  const state = $('#updState');
  const applyBtn = $('#updApplyBtn');
  state.style.color = '';

  $('#updAuto').disabled = !!d.managed;
  $('#updCheckBtn').disabled = !!d.managed;

  if (d.managed) {
    state.textContent = 'Render ينشر التحديثات تلقائيًا من GitHub عند كل دفعة ✓';
    state.style.color = 'var(--ok)';
    applyBtn.classList.add('hidden');
    $('#updRepo').textContent = 'GitHub → Render';
    $('#updBranch').textContent = 'main';
    $('#updChecked').textContent = '—';
    return;
  }

  if (!repo.isGit) {
    state.textContent = 'التحديث التلقائي غير متاح — المجلد ليس نسخة Git';
    applyBtn.classList.add('hidden');
  } else if (u.error) {
    state.textContent = 'تعذّر الوصول إلى المستودع: ' + u.error;
    state.style.color = 'var(--danger)';
    applyBtn.classList.add('hidden');
  } else if (u.available) {
    state.textContent = `يوجد تحديث جديد (${u.behind} تحديث) — ${u.latestMessage || ''}`;
    state.style.color = 'var(--amber)';
    applyBtn.classList.remove('hidden');
  } else {
    state.textContent = 'الموقع على أحدث نسخة ✓';
    state.style.color = 'var(--ok)';
    applyBtn.classList.add('hidden');
  }

  $('#updChecked').textContent = u.checkedAt
    ? new Date(u.checkedAt).toLocaleTimeString('ar-SA')
    : '—';
}

async function loadUpdate() {
  try {
    renderUpdate(await api('/api/admin/update'));
  } catch {
    $('#updState').textContent = 'تعذّر تحميل حالة التحديثات';
  }
}

function updMsg(text, isErr) {
  const el = $('#updMsg');
  el.className = 'prov-msg' + (isErr ? ' err' : '');
  el.textContent = text;
}

$('#updCheckBtn').addEventListener('click', async () => {
  updMsg('جارٍ الفحص…');
  try {
    const r = await fetch('/api/admin/update/check', { method: 'POST' });
    const d = await r.json();
    renderUpdate({ repo: updData?.repo || {}, update: d.update, autoUpdate: d.autoUpdate });
    updMsg(d.update?.available ? 'يوجد تحديث جديد.' : 'لا يوجد تحديث جديد.', false);
  } catch {
    updMsg('تعذّر الفحص.', true);
  }
});

$('#updAuto').addEventListener('change', async (e) => {
  const enabled = e.target.checked;
  try {
    await fetch('/api/admin/update/auto', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    updMsg(enabled ? 'التحديث التلقائي مفعّل.' : 'التحديث التلقائي متوقف.', false);
  } catch {
    updMsg('تعذّر حفظ الإعداد.', true);
  }
});

async function waitForServer(maxMs = 40000) {
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    await new Promise((r) => setTimeout(r, 1500));
    try {
      const r = await fetch('/api/auth/providers', { cache: 'no-store' });
      if (r.ok) return true;
    } catch {}
  }
  return false;
}

$('#updApplyBtn').addEventListener('click', async () => {
  const btn = $('#updApplyBtn');
  btn.disabled = true;
  updMsg('جارٍ سحب التحديث…');
  try {
    const r = await fetch('/api/admin/update/apply', { method: 'POST' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) {
      updMsg(d.error || 'تعذّر التحديث.', true);
      btn.disabled = false;
      return;
    }
    updMsg('تم التحديث — جارٍ إعادة التشغيل…', false);
    const back = await waitForServer();
    updMsg(back ? 'تم إعادة التشغيل ✓' : 'الخادم لم يرجع بعد — أعد تشغيله يدويًا.', !back);
    if (back) setTimeout(() => location.reload(), 700);
  } catch {
    updMsg('انقطع الاتصال أثناء التحديث — أعد تحميل الصفحة بعد لحظات.', true);
    btn.disabled = false;
  }
});

(async () => {
  await Promise.all([loadStats().catch(() => {}), loadUsers(), loadOauth(), loadUpdate()]);
})();
