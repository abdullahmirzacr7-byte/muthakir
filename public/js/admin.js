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
  const stopped = u.isActive === false ? ' <span class="badge soon">موقوف</span>' : '';
  // الصف الدراسي قابل للتعديل مباشرة من الجدول (لغير المديرين)
  const gradeSel = u.role === 'admin'
    ? '—'
    : `<select class="grade-select" data-grade-id="${u.id}" aria-label="الصف الدراسي" style="padding:4px 6px;border-radius:8px;border:1px solid var(--line, #ddd);background:transparent;color:inherit;max-width:140px">
         <option value="">— بدون صف —</option>
         ${GRADES.map((g) => `<option value="${esc(g)}" ${u.grade === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}
       </select>`;
  const pwBtn = `<button class="btn btn-ghost btn-sm" data-user-act="password" data-id="${u.id}" data-name="${esc(u.name)}">كلمة المرور</button>`;
  const acts = u.role === 'admin'
    ? pwBtn // للمدير: إعادة تعيين كلمة المرور فقط (الإيقاف والخطة غير متاحين للمديرين)
    : `<button class="btn btn-ghost btn-sm" data-user-act="status" data-id="${u.id}" data-active="${u.isActive === false ? '1' : '0'}">${u.isActive === false ? 'تفعيل' : 'إيقاف'}</button>
       ${u.plan === 'pro'
         ? `<button class="btn btn-ghost btn-sm" data-user-act="free" data-id="${u.id}">إلغاء المميز</button>`
         : `<button class="btn btn-ghost btn-sm" data-user-act="pro" data-id="${u.id}" data-name="${esc(u.name)}">مميز…</button>`}
       ${pwBtn}`;
  return `
    <tr>
      <td>${u.id}</td>
      <td><span class="mini-avatar">${esc((u.name || '؟').trim()[0] || '؟')}</span>${esc(u.name)}${stopped}</td>
      <td class="email">${esc(u.email)}</td>
      <td>${roleBadge}</td>
      <td>${planBadge}</td>
      <td>${gradeSel}</td>
      <td>${fmt(u.createdAt)}</td>
      <td>${u.lastLoginAt ? fmt(u.lastLoginAt) : '—'}</td>
      <td style="white-space:nowrap">${acts}</td>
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

/* أسماء الصفوف من الكتالوج (تُحمَّل قبل بناء جدول المستخدمين) */
let GRADES = [];

async function loadStats() {
  const s = await api('/api/admin/stats');
  $('#stUsers').textContent = s.users;
  $('#stStudents').textContent = s.students;
  $('#stPro').textContent = s.pro;
  const stProExpired = $('#stProExpired');
  if (stProExpired) stProExpired.textContent = s.proExpired ?? '—';
  $('#stWeek').textContent = s.newThisWeek;
  if ($('#stSubjects')) {
    $('#stSubjects').textContent = s.subjects ?? '—';
    $('#stLessons').textContent = s.lessons ?? '—';
    $('#stQuestions').textContent = s.questions ?? '—';
    $('#stAttempts').textContent = s.attempts ?? '—';
    $('#stAvg').textContent = (s.avgPercent ?? 0) + '%';
    $('#stActive').textContent = s.activeThisWeek ?? '—';
  }
  $('#refreshedAt').textContent = 'آخر تحديث: ' + new Date().toLocaleTimeString('ar-SA-u-nu-latn');
}

/* ترقيم صفحات المستخدمين: الحد 200 لكل صفحة (نفس سلوك القائمة السابق) مع تنقّل وبحث */
let usersPage = 1;

async function loadUsers() {
  const q = $('#searchInput').value.trim();
  const body = $('#usersBody');
  try {
    const qs = [];
    if (q) qs.push('q=' + encodeURIComponent(q));
    if (usersPage > 1) qs.push('page=' + usersPage);
    const data = await api('/api/admin/users' + (qs.length ? '?' + qs.join('&') : ''));
    const users = data.users || [];
    const total = typeof data.total === 'number' ? data.total : users.length;
    $('#usersCount').textContent =
      total > users.length
        ? `${total} مستخدم — تُعرض ${users.length} (صفحة ${data.page} من ${data.totalPages})`
        : `${total} مستخدم`;
    body.innerHTML = users.length
      ? users.map(row).join('')
      : '<tr><td colspan="9"><div class="empty">لا توجد نتائج مطابقة.</div></td></tr>';
    renderUsersPager(data);
  } catch (e) {
    body.innerHTML = '<tr><td colspan="9"><div class="empty">تعذّر تحميل المستخدمين.</div></td></tr>';
  }
}

function renderUsersPager(data) {
  const pager = document.getElementById('usersPager');
  if (!pager) return;
  const totalPages = data.totalPages || 1;
  if (totalPages <= 1) {
    pager.innerHTML = '';
    return;
  }
  pager.innerHTML = `
    <button class="btn btn-ghost btn-sm" data-users-page="${data.page - 1}" ${data.page <= 1 ? 'disabled' : ''}>→ السابق</button>
    <span class="muted">صفحة ${data.page} من ${totalPages} — ${data.total} مستخدم</span>
    <button class="btn btn-ghost btn-sm" data-users-page="${data.page + 1}" ${data.hasMore ? '' : 'disabled'}>التالي ←</button>`;
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-users-page]');
  if (!b || b.disabled) return;
  usersPage = Math.max(1, Number(b.dataset.usersPage) || 1);
  loadUsers();
});

// تغيير صف طالب من القائمة المنسدلة في الجدول
document.addEventListener('change', async (e) => {
  const sel = e.target.closest('select[data-grade-id]');
  if (!sel) return;
  const id = sel.dataset.gradeId;
  try {
    await req('POST', `/api/admin/users/${id}/grade`, { grade: sel.value });
  } catch (err) {
    alert(err.message || 'تعذّر حفظ الصف.');
  }
  loadUsers();
});

let t = null;
$('#searchInput').addEventListener('input', () => {
  clearTimeout(t);
  t = setTimeout(() => { usersPage = 1; loadUsers(); }, 250); // بحث جديد يعود للصفحة الأولى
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
    // تحديث البطاقة المتأثرة فقط (بدون إعادة رسم القائمة التي تمسح ما يكتبه المدير في بطاقات المزوّدين الأخرى)
    if (data.provider && data.provider.id) {
      setTimeout(() => {
        const box = document.getElementById('oauthAdminList');
        const card = box?.querySelector(`[data-provider="${data.provider.id}"]`);
        if (card) card.outerHTML = provCard(data.provider);
        else loadOauth();
      }, 1200); // مهلة قصيرة تُبقي رسالة «تم الحفظ» مرئية قبل استبدال البطاقة
    } else {
      setTimeout(loadOauth, 1200);
    }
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
    ? new Date(u.checkedAt).toLocaleTimeString('ar-SA-u-nu-latn')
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
  // تحذير صريح قبل نشر التحديث: يسحب من GitHub ويوقف الخادم لحظات لكل الطلاب (تقرير التدقيق — المشكلة 2)
  if (!window.confirm('تحذير: التحديث يسحب أحدث نسخة من GitHub ويعيد تشغيل الخادم — سيتوقف الموقع لحظات لكل الطلاب. هل تريد المتابعة؟')) return;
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
  // قائمة الصفوف أولًا (تحتاجها خلايا الجدول) ثم بقية البيانات
  try {
    const c = await (await fetch('/api/catalog')).json();
    GRADES = (c.stages || []).map((s) => s.name);
  } catch { /* يبقى الجدول بخيار «بدون صف» */ }
  await Promise.all([loadStats().catch(() => {}), loadUsers(), loadOauth(), loadUpdate()]);
})();


/* ============================================================
   التبويبات + إدارة المحتوى + الرموز + الإعدادات
   ============================================================ */

async function req(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'تعذّر تنفيذ الطلب.');
  return data;
}

/* ---------- نافذة منبثقة ---------- */

function openModal(title, html) {
  $('#modalTitle').textContent = title;
  $('#modalBody').innerHTML = html;
  $('#modalBack').classList.remove('hidden');
}
function closeModal() {
  $('#modalBack').classList.add('hidden');
}
$('#modalClose').addEventListener('click', closeModal);
$('#modalBack').addEventListener('click', (e) => { if (e.target.id === 'modalBack') closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

/* ---------- التبويبات ---------- */

const tabLoaded = { content: false, codes: false, settings: false };

function showTab(name) {
  document.querySelectorAll('.atab').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.apane').forEach((p) => p.classList.toggle('hidden', p.id !== 'pane-' + name));
  if (name === 'content' && !tabLoaded.content) { tabLoaded.content = true; loadContent(); }
  if (name === 'codes' && !tabLoaded.codes) { tabLoaded.codes = true; loadCodes(); }
  if (name === 'settings' && !tabLoaded.settings) { tabLoaded.settings = true; loadSettings(); }
}
document.querySelectorAll('.atab').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

/* ---------- المحتوى: الشجرة ---------- */

let tree = [];
let materials = [];

async function loadContent() {
  try {
    tree = (await api('/api/admin/content')).subjects || [];
    renderTree();
  } catch {
    $('#contentTree').innerHTML = '<div class="empty">تعذّر تحميل المحتوى.</div>';
  }
  try {
    materials = (await api('/api/admin/materials')).materials || [];
    renderMaterials();
  } catch {
    $('#materialsList').innerHTML = '<div class="empty">تعذّر تحميل المواد الإضافية.</div>';
  }
  loadQuizzesAdmin();
}

function renderExportList() {
  const box = $('#exportList');
  if (!box) return;
  box.innerHTML = tree.length
    ? tree
        .map(
          (s) =>
            `<a class="chip" href="/api/admin/content/export?subject_id=${s.id}&download=1" title="تنزيل نسخة JSON من هذه المادة">⬇️ ${esc(s.icon || '📘')} ${esc(s.name)}</a>`
        )
        .join('')
    : '';
}

function renderTree() {
  const box = $('#contentTree');
  if (!tree.length) {
    box.innerHTML = '<div class="card empty">لا توجد مواد بعد — اضغط «+ مادة جديدة» للبدء.</div>';
    renderExportList();
    return;
  }
  box.innerHTML = tree.map(subjectBlock).join('');
  renderExportList();
}

function subjectBlock(s) {
  const units = s.units || [];
  return `
    <div class="card tree-subject">
      <div class="tree-head">
        <h3>
          <span>${esc(s.icon || '📘')}</span>
          <span>${esc(s.name)}</span>
          ${s.stage ? `<span class="badge free">${esc(s.stage)}</span>` : ''}
          ${s.isPublished ? '' : '<span class="badge soon">غير منشور</span>'}
        </h3>
        <div class="tree-actions">
          <button class="btn btn-ghost btn-sm" data-act="add-unit" data-id="${s.id}">+ وحدة</button>
          <button class="btn btn-ghost btn-sm" data-act="edit-subject" data-id="${s.id}">تعديل</button>
          <button class="btn btn-ghost btn-sm" data-act="del-subject" data-id="${s.id}">حذف</button>
        </div>
      </div>
      ${units.length ? units.map(unitBlock).join('') : '<p class="muted" style="margin:10px 0 0">لا توجد وحدات بعد.</p>'}
    </div>`;
}

function unitBlock(u) {
  const lessons = u.lessons || [];
  return `
    <div class="tree-unit">
      <div class="tree-unit-head">
        <h4>${esc(u.title)} ${u.isPublished ? '' : '<span class="badge soon">غير منشورة</span>'}</h4>
        <div class="tree-actions">
          <button class="btn btn-ghost btn-sm" data-act="add-lesson" data-id="${u.id}" data-sid="${u.subject_id}">+ درس</button>
          <button class="btn btn-ghost btn-sm" data-act="edit-unit" data-id="${u.id}" data-sid="${u.subject_id}">تعديل</button>
          <button class="btn btn-ghost btn-sm" data-act="del-unit" data-id="${u.id}">حذف</button>
        </div>
      </div>
      ${lessons.map(lessonRow).join('')}
    </div>`;
}

function lessonRow(l) {
  return `
    <div class="tree-lesson">
      <span class="tt">${esc(l.title)}</span>
      <span class="row" style="gap:6px;flex-wrap:wrap">
        ${l.isFree ? '<span class="badge free">مجاني</span>' : ''}
        ${l.isPublished ? '' : '<span class="badge soon">غير منشور</span>'}
        ${l.hasVideo ? '<span class="badge soon">فيديو</span>' : ''}
        <span class="muted" style="font-size:.8rem">${l.contentChars} حرف</span>
      </span>
      <span class="tree-actions">
        <button class="btn btn-ghost btn-sm" data-act="edit-lesson" data-id="${l.id}" data-sid="${l.unitId}">تعديل</button>
        <button class="btn btn-ghost btn-sm" data-act="del-lesson" data-id="${l.id}">حذف</button>
      </span>
    </div>`;
}

const findSubject = (id) => tree.find((s) => s.id === Number(id));
const findUnit = (id) => tree.flatMap((s) => s.units || []).find((u) => u.id === Number(id));

/* ---------- المحتوى: النماذج ---------- */

let catalogCache = null;
async function loadCatalog() {
  if (!catalogCache) catalogCache = await api('/api/catalog');
  return catalogCache;
}

function subjectFormHtml(s = {}) {
  return `
    <form id="subjectForm" class="form-grid">
      <div><label>المرحلة الدراسية</label>
        <select name="stage" id="sfStage" data-current="${esc(s.stage || '')}"><option value="">— اختر المرحلة —</option></select>
      </div>
      <div><label>المادة</label>
        <select name="subjectPick" id="sfPick"><option value="">— اختر المرحلة أولًا —</option></select>
      </div>
      <div class="full"><label>اسم المادة (يُملأ تلقائيًا ويمكن تعديله) *</label>
        <input type="text" name="name" id="sfName" value="${esc(s.name || '')}" required placeholder="مثال: لغتي" />
      </div>
      <div><label>الأيقونة (إيموجي)</label><input type="text" name="icon" value="${esc(s.icon || '📘')}" /></div>
      <div><label>اللون</label><input type="text" name="color" value="${esc(s.color || '#0e6b50')}" placeholder="#0e6b50" /></div>
      <div class="full"><label>الوصف</label><input type="text" name="description" value="${esc(s.description || '')}" /></div>
      <div class="full check"><input type="checkbox" name="isPublished" ${s.isPublished === false ? '' : 'checked'} /> <span>منشورة (تظهر للطلاب)</span></div>
      <div class="full alert error hidden" id="formErr"></div>
      <div class="full" style="display:flex;gap:8px;justify-content:flex-end">
        <button type="button" class="btn btn-ghost" data-close>إلغاء</button>
        <button type="submit" class="btn btn-primary">حفظ</button>
      </div>
    </form>`;
}

/** تعبئة اختيارات المرحلة والمواد من كتالوج المناهج (المواد تتغيّر حسب المرحلة) */
async function initSubjectFormModal() {
  const stageSel = $('#sfStage');
  const pickSel = $('#sfPick');
  const nameInput = $('#sfName');
  if (!stageSel) return;
  let cat;
  try { cat = await loadCatalog(); } catch { return; }
  if (!$('#sfStage')) return; // أُغلقت النافذة

  stageSel.innerHTML = '<option value="">— اختر المرحلة —</option>' +
    cat.stages.map((st) => `<option value="${esc(st.name)}">${esc(st.name)}</option>`).join('');

  const cur = stageSel.dataset.current || '';
  if (cur && cat.stages.some((st) => st.name === cur)) stageSel.value = cur;
  else if (cur) {
    // مرحلة قديمة غير موجودة في القائمة (نص حر سابق) — نضيفها كخيار
    stageSel.insertAdjacentHTML('beforeend', `<option value="${esc(cur)}">${esc(cur)}</option>`);
    stageSel.value = cur;
  }

  const fillPick = () => {
    const st = cat.stages.find((x) => x.name === stageSel.value);
    const subs = st ? st.subjects : [];
    pickSel.innerHTML = subs.length
      ? '<option value="">— اختر المادة —</option>' + subs.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')
      : '<option value="">— لا توجد مواد لهذه المرحلة —</option>';
    if (subs.includes(nameInput.value)) pickSel.value = nameInput.value;
  };
  fillPick();
  stageSel.addEventListener('change', fillPick);
  pickSel.addEventListener('change', () => { if (pickSel.value) nameInput.value = pickSel.value; });
}

function unitFormHtml(u = {}) {
  return `
    <form id="unitForm" class="form-grid">
      <div class="full"><label>عنوان الوحدة *</label><input type="text" name="title" value="${esc(u.title || '')}" required /></div>
      <div class="full"><label>الوصف</label><input type="text" name="description" value="${esc(u.description || '')}" /></div>
      <div class="full check"><input type="checkbox" name="isPublished" ${u.isPublished === false ? '' : 'checked'} /> <span>منشورة</span></div>
      <div class="full alert error hidden" id="formErr"></div>
      <div class="full" style="display:flex;gap:8px;justify-content:flex-end">
        <button type="button" class="btn btn-ghost" data-close>إلغاء</button>
        <button type="submit" class="btn btn-primary">حفظ</button>
      </div>
    </form>`;
}

function lessonFormHtml(l = {}) {
  return `
    <form id="lessonForm" class="form-grid">
      <div class="full" style="background:#f8fafc;border:1px dashed var(--line);border-radius:12px;padding:12px">
        <label>📥 استيراد نص الدرس من ملف (PDF / Word docx / TXT)</label>
        <input type="file" id="lessonFile" accept=".pdf,.docx,.txt,.md" />
        <span class="prov-msg" id="lessonFileMsg"></span>
      </div>
      <div class="full"><label>عنوان الدرس *</label><input type="text" name="title" value="${esc(l.title || '')}" required /></div>
      <div class="full">
        <label>نص الدرس (يدعم # عنوان، ## عنوان فرعي، - قائمة، **عريض**)</label>
        <textarea name="content" style="min-height:220px">${esc(l.content || '')}</textarea>
      </div>
      <div class="full"><label>رابط فيديو (يوتيوب أو غيره) — اختياري</label><input type="text" name="videoUrl" value="${esc(l.video_url || '')}" placeholder="https://youtu.be/..." /></div>
      <div class="check"><input type="checkbox" name="isFree" ${l.is_free ? 'checked' : ''} /> <span>درس مجاني (متاح حتى بعد انتهاء التجربة)</span></div>
      <div class="check"><input type="checkbox" name="isPublished" ${l.is_published === 0 || l.is_published === false ? '' : 'checked'} /> <span>منشور</span></div>
      <div class="full alert error hidden" id="formErr"></div>
      <div class="full" style="display:flex;gap:8px;justify-content:flex-end">
        <button type="button" class="btn btn-ghost" data-close>إلغاء</button>
        <button type="submit" class="btn btn-primary">حفظ</button>
      </div>
    </form>`;
}

function readForm(form) {
  const out = {};
  for (const el of form.querySelectorAll('input, textarea, select')) {
    if (!el.name) continue;
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else out[el.name] = el.value;
  }
  return out;
}

function formError(form, msg) {
  const box = form.querySelector('#formErr');
  if (box) { box.textContent = msg; box.classList.remove('hidden'); }
}

document.addEventListener('click', (e) => {
  if (e.target.closest('[data-close]')) closeModal();
});

$('#addSubjectBtn').addEventListener('click', () => {
  openModal('إضافة مادة جديدة', subjectFormHtml());
  bindSubjectForm(null);
  initSubjectFormModal();
});

function bindSubjectForm(id) {
  const form = $('#subjectForm');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const body = readForm(form);
    try {
      if (id) await req('PATCH', `/api/admin/subjects/${id}`, body);
      else await req('POST', '/api/admin/subjects', body);
      closeModal();
      loadContent();
    } catch (err) {
      formError(form, err.message);
    }
  });
}

function bindUnitForm(subjectId, unitId) {
  const form = $('#unitForm');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const body = readForm(form);
    try {
      if (unitId) await req('PATCH', `/api/admin/units/${unitId}`, body);
      else await req('POST', '/api/admin/units', { ...body, subjectId });
      closeModal();
      loadContent();
    } catch (err) {
      formError(form, err.message);
    }
  });
}

function bindLessonForm(unitId, lessonId) {
  const form = $('#lessonForm');

  const fileInput = form.querySelector('#lessonFile');
  if (fileInput) {
    fileInput.addEventListener('change', async (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      const msg = form.querySelector('#lessonFileMsg');
      msg.classList.remove('err');
      msg.textContent = 'جارٍ قراءة الملف واستخراج النص…';
      try {
        const fd = new FormData();
        fd.append('file', file);
        const res = await fetch('/api/admin/import/extract', { method: 'POST', body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'تعذّر قراءة الملف.');
        form.querySelector('textarea[name=content]').value = data.text || '';
        const ti = form.querySelector('input[name=title]');
        if (ti && !ti.value.trim()) ti.value = data.title || '';
        msg.textContent = `تم استخراج ${data.chars} حرفًا${data.pages ? ` من ${data.pages} صفحة` : ''} ✓ راجع النص ثم احفظ`;
      } catch (err) {
        msg.classList.add('err');
        msg.textContent = err.message;
      }
    });
  }

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const body = readForm(form);
    try {
      if (lessonId) await req('PATCH', `/api/admin/lessons/${lessonId}`, body);
      else await req('POST', '/api/admin/lessons', { ...body, unitId });
      closeModal();
      loadContent();
    } catch (err) {
      formError(form, err.message);
    }
  });
}

$('#contentTree').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  const id = btn.dataset.id;

  if (act === 'add-subject') return;

  if (act === 'edit-subject') {
    const s = findSubject(id);
    openModal('تعديل المادة', subjectFormHtml(s));
    bindSubjectForm(s.id);
    initSubjectFormModal();
    return;
  }
  if (act === 'del-subject') {
    const s = findSubject(id);
    if (!confirm(`حذف مادة «${s.name}» مع كل وحداتها ودروسها؟ لا يمكن التراجع.`)) return;
    await req('DELETE', `/api/admin/subjects/${id}`);
    return loadContent();
  }
  if (act === 'add-unit') {
    openModal('إضافة وحدة', unitFormHtml());
    bindUnitForm(Number(id), null);
    return;
  }
  if (act === 'edit-unit') {
    const u = findUnit(id);
    openModal('تعديل الوحدة', unitFormHtml(u));
    bindUnitForm(null, u.id);
    return;
  }
  if (act === 'del-unit') {
    if (!confirm('حذف هذه الوحدة مع كل دروسها؟')) return;
    await req('DELETE', `/api/admin/units/${id}`);
    return loadContent();
  }
  if (act === 'add-lesson') {
    openModal('إضافة درس', lessonFormHtml());
    bindLessonForm(Number(id), null);
    return;
  }
  if (act === 'edit-lesson') {
    try {
      const { lesson } = await api('/api/admin/lessons/' + id);
      openModal('تعديل الدرس', lessonFormHtml(lesson));
      bindLessonForm(null, lesson.id);
    } catch (err) {
      alert(err.message);
    }
    return;
  }
  if (act === 'del-lesson') {
    if (!confirm('حذف هذا الدرس؟')) return;
    await req('DELETE', `/api/admin/lessons/${id}`);
    return loadContent();
  }
});

/* ---------- الرموز ---------- */

let codesList = [];

async function loadCodes() {
  try {
    const data = await api('/api/admin/codes');
    codesList = data.codes || [];
    renderCodes();
  } catch {
    $('#codesBody').innerHTML = '<tr><td colspan="6"><div class="empty">تعذّر تحميل الرموز.</div></td></tr>';
  }
}

function codeRow(c) {
  const used = Number(c.usedCount) >= Number(c.maxUses);
  const reds = (c.redemptions || [])
    .map((r) => `${esc(r.userName)} (${fmt(r.redeemedAt)})`)
    .join('، ');
  return `
    <tr>
      <td>
        <span class="code-box">${esc(c.code)}</span>
        <button class="btn btn-ghost btn-sm" data-copy="${esc(c.code)}">نسخ</button>
        ${reds ? `<div class="muted" style="font-size:.78rem;margin-top:4px">استخدمه: ${reds}</div>` : ''}
      </td>
      <td>${c.durationDays} يوم</td>
      <td>${c.usedCount} / ${c.maxUses}</td>
      <td>${!c.active ? '<span class="badge soon">موقوف</span>' : used ? '<span class="badge admin">مستنفد</span>' : '<span class="badge free">فعّال</span>'}</td>
      <td>${fmt(c.createdAt)}</td>
      <td>
        <button class="btn btn-ghost btn-sm" data-code-act="${c.active ? 'revoke' : 'activate'}" data-id="${c.id}">${c.active ? 'إيقاف' : 'تفعيل'}</button>
        <button class="btn btn-ghost btn-sm" data-code-act="del" data-id="${c.id}">حذف</button>
      </td>
    </tr>`;
}

function renderCodes() {
  $('#codesCount').textContent = `${codesList.length} رمز`;
  $('#codesBody').innerHTML = codesList.length
    ? codesList.map(codeRow).join('')
    : '<tr><td colspan="6"><div class="empty">لا توجد رموز بعد — ولّد أول رمز من الأعلى.</div></td></tr>';
}

$('#genBtn').addEventListener('click', async () => {
  const btn = $('#genBtn');
  btn.disabled = true;
  $('#genResult').innerHTML = '';
  try {
    const r = await req('POST', '/api/admin/codes', {
      count: Number($('#genCount').value),
      durationDays: Number($('#genDays').value),
      maxUses: Number($('#genMax').value),
    });
    $('#genResult').innerHTML =
      `<p class="muted" style="margin:12px 0 4px">تم توليد ${r.created.length} رمز — انسخها الآن وسلّمها للمشتركين:</p>
       <div class="code-new">${r.created.map((c) => `<span class="code-box">${esc(c)}</span>`).join('')}</div>`;
    await loadCodes();
  } catch (err) {
    $('#genResult').innerHTML = `<div class="alert error" style="margin-top:10px">${esc(err.message)}</div>`;
  } finally {
    btn.disabled = false;
  }
});

$('#codesBody').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-code-act]');
  if (!btn) return;
  const act = btn.dataset.codeAct;
  const id = btn.dataset.id;
  try {
    if (act === 'revoke') await req('POST', `/api/admin/codes/${id}/revoke`);
    else if (act === 'activate') await req('POST', `/api/admin/codes/${id}/activate`);
    else if (act === 'del') {
      if (!confirm('حذف هذا الرمز نهائيًا؟')) return;
      await req('DELETE', `/api/admin/codes/${id}`);
    }
    await loadCodes();
  } catch (err) {
    alert(err.message);
  }
});

/* ---------- الإعدادات ---------- */

async function loadSettings() {
  try {
    const s = await api('/api/admin/settings');
    $('#trialDays').value = s.trialDays;
  } catch {
    $('#trialMsg').textContent = 'تعذّر التحميل';
  }
  loadAssistant();
}

/* ---------- المساعد الذكي (إعدادات) ---------- */

function asMsg(text, isErr) {
  const el = $('#asMsg');
  if (!el) return;
  el.className = 'prov-msg' + (isErr ? ' err' : '');
  el.textContent = text;
}

async function loadAssistant() {
  try {
    const a = await api('/api/admin/assistant');
    $('#asModel').value = a.model || 'deepseek-chat';
    $('#asEnabled').checked = !!a.enabled;
    $('#asProOnly').checked = !!a.proOnly;
    $('#asState').textContent = a.hasKey
      ? `المفتاح محفوظ (${a.keySource === 'env' ? 'من متغيرات البيئة' : 'من الإعدادات'})`
      : 'لا يوجد مفتاح بعد';
  } catch {
    $('#asState').textContent = 'تعذّر التحميل';
  }
}

$('#asSave').addEventListener('click', async () => {
  const key = $('#asKey').value.trim();
  const body = {
    model: $('#asModel').value.trim() || 'deepseek-chat',
    enabled: $('#asEnabled').checked,
    proOnly: $('#asProOnly').checked,
  };
  if (key) body.apiKey = key;
  asMsg('جارٍ الحفظ…');
  try {
    const r = await req('POST', '/api/admin/assistant', body);
    $('#asKey').value = '';
    $('#asState').textContent = r.hasKey ? `المفتاح محفوظ (${r.keySource === 'env' ? 'من متغيرات البيئة' : 'من الإعدادات'})` : 'لا يوجد مفتاح بعد';
    $('#asEnabled').checked = !!r.enabled;
    asMsg('تم الحفظ ✓');
  } catch (err) {
    asMsg(err.message, true);
  }
});

$('#asTest').addEventListener('click', async () => {
  asMsg('جارٍ اختبار الاتصال…');
  const btn = $('#asTest');
  btn.disabled = true;
  try {
    const r = await req('POST', '/api/admin/assistant/test', {});
    asMsg('ردّ المساعد: ' + (r.reply || '✓'), false);
  } catch (err) {
    asMsg(err.message, true);
  } finally {
    btn.disabled = false;
  }
});

$('#asClear').addEventListener('click', async () => {
  if (!confirm('حذف مفتاح DeepSeek المحفوظ؟')) return;
  try {
    await req('POST', '/api/admin/assistant', { clearKey: true });
    await loadAssistant();
    asMsg('تم حذف المفتاح.');
  } catch (err) {
    asMsg(err.message, true);
  }
});

$('#saveTrial').addEventListener('click', async () => {
  const msg = $('#trialMsg');
  msg.classList.remove('err');
  try {
    const r = await req('POST', '/api/admin/settings', { trialDays: Number($('#trialDays').value) });
    $('#trialDays').value = r.trialDays;
    msg.textContent = 'تم الحفظ ✓';
  } catch (err) {
    msg.classList.add('err');
    msg.textContent = err.message;
  }
});


/* ---------- أوراق العمل والملفات والمشاريع (إدارة) ---------- */

const MAT_KINDS = [
  { k: 'worksheet', label: '📄 ورقة عمل' },
  { k: 'file', label: '📎 ملف' },
  { k: 'link', label: '🔗 رابط' },
  { k: 'project', label: '🚀 مشروع' },
];
const matKindLabel = (k) => (MAT_KINDS.find((x) => x.k === k) || { label: k }).label;

function renderMaterials() {
  const box = $('#materialsList');
  if (!box) return;
  if (!materials.length) {
    box.innerHTML = '<div class="card empty">لا توجد عناصر بعد — أضف أول ورقة عمل أو مشروع.</div>';
    return;
  }
  box.innerHTML = materials.map((m) => `
    <div class="tree-lesson" style="margin-top:8px">
      <span class="tt">${matKindLabel(m.kind)} — ${esc(m.title)}</span>
      <span class="row" style="gap:6px;flex-wrap:wrap">
        ${m.is_pro ? '<span class="badge pro">مميز</span>' : ''}
        ${m.is_published ? '' : '<span class="badge soon">غير منشور</span>'}
        ${m.file_id ? `<span class="badge free">📎 ${esc(m.file_name || 'ملف')}</span>` : ''}
        ${m.subject_name ? `<span class="muted" style="font-size:.8rem">${esc(m.subject_name)}</span>` : ''}
      </span>
      <span class="tree-actions">
        <button class="btn btn-ghost btn-sm" data-mat-act="edit" data-id="${m.id}">تعديل</button>
        <button class="btn btn-ghost btn-sm" data-mat-act="del" data-id="${m.id}">حذف</button>
      </span>
    </div>`).join('');
}

function materialFormHtml(m = {}) {
  const subjOpts = ['<option value="">— بدون —</option>']
    .concat(tree.map((s) => `<option value="${s.id}" ${Number(m.subject_id) === s.id ? 'selected' : ''}>${esc(s.icon || '📘')} ${esc(s.name)}${s.stage ? ' — ' + esc(s.stage) : ''}</option>`))
    .join('');
  const lessonOpts = ['<option value="">— بدون —</option>'];
  for (const s of tree) {
    for (const u of s.units || []) {
      for (const l of u.lessons || []) {
        lessonOpts.push(`<option value="${l.id}" ${Number(m.lesson_id) === l.id ? 'selected' : ''}>${esc(s.name)} / ${esc(u.title)} / ${esc(l.title)}</option>`);
      }
    }
  }
  const isEdit = !!m.id;
  return `
    <form id="materialForm" class="form-grid">
      <div class="full"><label>العنوان *</label><input type="text" name="title" value="${esc(m.title || '')}" required /></div>
      <div><label>النوع</label>
        <select name="kind">${MAT_KINDS.map((k) => `<option value="${k.k}" ${m.kind === k.k ? 'selected' : ''}>${k.label}</option>`).join('')}</select>
      </div>
      <div><label>المادة</label><select name="subjectId">${subjOpts}</select></div>
      <div class="full"><label>الدرس (اختياري)</label><select name="lessonId">${lessonOpts.join('')}</select></div>
      <div class="full"><label>الوصف</label><input type="text" name="description" value="${esc(m.description || '')}" /></div>
      <div class="full"><label>رابط خارجي (للنوع «رابط» أو مصدر إضافي)</label><input type="text" name="url" value="${esc(m.url || '')}" placeholder="https://..." /></div>
      <div class="full"><label>خطوات المشروع / محتوى إضافي (يدعم # و - و **عريض**)</label><textarea name="steps" style="min-height:110px">${esc(m.steps || '')}</textarea></div>
      ${isEdit ? '' : `<div class="full" style="background:#f8fafc;border:1px dashed var(--line);border-radius:12px;padding:12px">
        <label>📎 ملف مرفق (PDF / صورة / Word … حتى 25MB)</label>
        <input type="file" name="file" />
      </div>`}
      <div class="check"><input type="checkbox" name="isPro" ${m.is_pro ? 'checked' : ''} /> <span>للمشتركين المميزين فقط</span></div>
      <div class="check"><input type="checkbox" name="isPublished" ${m.is_published === 0 || m.is_published === false ? '' : 'checked'} /> <span>منشور</span></div>
      <div class="full alert error hidden" id="formErr"></div>
      <div class="full" style="display:flex;gap:8px;justify-content:flex-end">
        <button type="button" class="btn btn-ghost" data-close>إلغاء</button>
        <button type="submit" class="btn btn-primary">حفظ</button>
      </div>
    </form>`;
}

function bindMaterialForm(id) {
  const form = $('#materialForm');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const fileInput = form.querySelector('input[type=file]');
    const file = fileInput && fileInput.files && fileInput.files[0];

    try {
      let data;
      if (id) {
        // تعديل: JSON بدون ملف
        data = await req('PATCH', `/api/admin/materials/${id}`, readForm(form));
      } else {
        const fd = new FormData();
        for (const el of form.querySelectorAll('input, select, textarea')) {
          if (!el.name || el.type === 'file') continue;
          if (el.type === 'checkbox') fd.append(el.name, el.checked ? 'true' : 'false');
          else fd.append(el.name, el.value);
        }
        if (file) fd.append('file', file);
        const res = await fetch('/api/admin/materials', { method: 'POST', body: fd });
        data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'تعذّر الحفظ.');
      }
      closeModal();
      loadContent();
    } catch (err) {
      formError(form, err.message);
    }
  });
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-mat-act]');
  if (btn) {
    const id = Number(btn.dataset.id);
    const m = materials.find((x) => x.id === id);
    if (!m) return;
    if (btn.dataset.matAct === 'edit') {
      openModal('تعديل العنصر', materialFormHtml(m));
      bindMaterialForm(m.id);
    } else if (btn.dataset.matAct === 'del') {
      if (!confirm('حذف هذا العنصر؟')) return;
      req('DELETE', `/api/admin/materials/${id}`).then(loadContent).catch((err) => alert(err.message));
    }
    return;
  }
  if (e.target.closest('#addMaterialBtn')) {
    openModal('عنصر جديد', materialFormHtml());
    bindMaterialForm(null);
  }
});


/* ---------- الاختبارات (إدارة) ---------- */

let quizzesAdmin = [];

async function loadQuizzesAdmin() {
  try {
    quizzesAdmin = (await api('/api/admin/quizzes')).quizzes || [];
    const box = $('#quizList');
    if (!box) return;
    if (!quizzesAdmin.length) {
      box.innerHTML = '<div class="card empty">لا توجد اختبارات بعد — أضف أول اختبار.</div>';
      return;
    }
    box.innerHTML = quizzesAdmin.map((q) => `
      <div class="tree-lesson" style="margin-top:8px">
        <span class="tt">📝 ${esc(q.title)}</span>
        <span class="row" style="gap:6px;flex-wrap:wrap">
          <span class="badge admin">${{ practice: 'تدريب', monthly: 'شهري', final: 'نهائي', review: 'نموذج مراجعة' }[q.category] || 'تدريب'}</span>
          <span class="badge free">${q.questions_count} سؤال</span>
          <span class="badge admin">${q.attempts_count} محاولة</span>
          ${q.isPro ? '<span class="badge pro">مميز</span>' : ''}
          ${q.isPublished ? '' : '<span class="badge soon">مخفي</span>'}
          ${q.subject_name ? `<span class="muted" style="font-size:.8rem">${esc(q.subject_name)}</span>` : ''}
        </span>
        <span class="tree-actions">
          <button class="btn btn-ghost btn-sm" data-quiz-act="questions" data-id="${q.id}">الأسئلة (${q.questions_count})</button>
          <button class="btn btn-ghost btn-sm" data-quiz-act="edit" data-id="${q.id}">تعديل</button>
          <button class="btn btn-ghost btn-sm" data-quiz-act="del" data-id="${q.id}">حذف</button>
        </span>
      </div>`).join('');
  } catch {
    const box = $('#quizList');
    if (box) box.innerHTML = '<div class="empty">تعذّر تحميل الاختبارات.</div>';
  }
}

function quizFormHtml(q = {}) {
  const subjOpts = ['<option value="">— بدون —</option>']
    .concat(tree.map((s) => `<option value="${s.id}" ${Number(q.subject_id) === s.id ? 'selected' : ''}>${esc(s.icon || '📘')} ${esc(s.name)}</option>`))
    .join('');
  const lessonOpts = ['<option value="">— بدون —</option>'];
  for (const s of tree) for (const u of s.units || []) for (const l of u.lessons || []) {
    lessonOpts.push(`<option value="${l.id}" ${Number(q.lesson_id) === l.id ? 'selected' : ''}>${esc(s.name)} / ${esc(u.title)} / ${esc(l.title)}</option>`);
  }
  return `
    <form id="quizForm" class="form-grid">
      <div class="full"><label>عنوان الاختبار *</label><input type="text" name="title" value="${esc(q.title || '')}" required /></div>
      <div><label>التصنيف</label>
        <select name="category">
          <option value="practice" ${(q.category || 'practice') === 'practice' ? 'selected' : ''}>تدريب / اختبار درس</option>
          <option value="monthly" ${q.category === 'monthly' ? 'selected' : ''}>شهري</option>
          <option value="final" ${q.category === 'final' ? 'selected' : ''}>نهائي</option>
          <option value="review" ${q.category === 'review' ? 'selected' : ''}>نموذج مراجعة</option>
        </select>
      </div>
      <div><label>المادة</label><select name="subjectId">${subjOpts}</select></div>
      <div class="full"><label>الوصف</label><input type="text" name="description" value="${esc(q.description || '')}" /></div>
      <div><label>الدرس (اختياري)</label><select name="lessonId">${lessonOpts.join('')}</select></div>
      <div><label>حد الزمن (دقائق، 0 = بلا حد)</label><input type="number" name="timeLimitMin" min="0" max="600" value="${q.time_limit_min ?? 0}" /></div>
      <div><label>نسبة النجاح %</label><input type="number" name="passScore" min="0" max="100" value="${q.pass_score ?? 50}" /></div>
      <div class="check"><input type="checkbox" name="isPro" ${q.is_pro ? 'checked' : ''} /> <span>للمشتركين المميزين فقط</span></div>
      <div class="check"><input type="checkbox" name="isPublished" ${q.is_published === 0 || q.is_published === false ? '' : 'checked'} /> <span>منشور</span></div>
      <div class="full alert error hidden" id="formErr"></div>
      <div class="full" style="display:flex;gap:8px;justify-content:flex-end">
        <button type="button" class="btn btn-ghost" data-close>إلغاء</button>
        <button type="submit" class="btn btn-primary">حفظ</button>
      </div>
    </form>`;
}

function bindQuizForm(id) {
  const form = $('#quizForm');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const body = readForm(form);
    try {
      const r = id ? await req('PATCH', `/api/admin/quizzes/${id}`, body) : await req('POST', '/api/admin/quizzes', body);
      await loadQuizzesAdmin();
      if (!id) openQuestionsModal(r.quiz.id, 'الاختبار أُنشئ ✓ — أضف الأسئلة الآن');
      else closeModal();
    } catch (err) {
      formError(form, err.message);
    }
  });
}

/* ---------- إدارة أسئلة اختبار ---------- */

const TYPE_LABELS = { mcq: 'اختيار من متعدد', truefalse: 'صح / خطأ', short: 'إجابة قصيرة' };

function questionFormHtml(qzId, q = null) {
  const isEdit = !!q;
  const type = q?.type || 'mcq';
  return `
    <form id="questionForm" class="form-grid" data-quiz="${qzId}" data-qid="${q?.id || ''}">
      <div><label>نوع السؤال</label>
        <select name="type" id="qType">
          ${Object.entries(TYPE_LABELS).map(([k, v]) => `<option value="${k}" ${type === k ? 'selected' : ''}>${v}</option>`).join('')}
        </select>
      </div>
      <div><label>الدرجة</label><input type="number" name="points" min="1" max="50" value="${q?.points ?? 1}" /></div>
      <div class="full"><label>نص السؤال *</label><textarea name="text" style="min-height:70px" required>${esc(q?.text || '')}</textarea></div>
      <div class="full q-mcq">
        <label>الخيارات (سطر لكل خيار — من 2 إلى 8) *</label>
        <textarea name="options" style="min-height:90px" placeholder="الخيار الأول&#10;الخيار الثاني&#10;الخيار الثالث">${esc((q?.options || []).join('\n'))}</textarea>
        <label style="margin-top:6px">رقم الإجابة الصحيحة (1 = أول خيار)</label>
        <input type="number" name="mcqAnswer" min="1" max="8" value="${q && q.type === 'mcq' ? Number(q.answer?.[0] ?? 0) + 1 : 1}" />
      </div>
      <div class="full q-tf">
        <label>الإجابة الصحيحة</label>
        <select name="tfAnswer">
          <option value="0" ${q && q.type === 'truefalse' && Number(q.answer?.[0]) === 0 ? 'selected' : ''}>صح</option>
          <option value="1" ${q && q.type === 'truefalse' && Number(q.answer?.[0]) === 1 ? 'selected' : ''}>خطأ</option>
        </select>
      </div>
      <div class="full q-short">
        <label>الإجابة الصحيحة (افصل البدائل بـ |) *</label>
        <input type="text" name="shortAnswer" value="${esc(q && q.type === 'short' ? (q.answer || []).join(' | ') : '')}" placeholder="مثال: 42 | اثنان وأربعون" />
      </div>
      <div class="full"><label>الشرح (يظهر للطالب بعد التصحيح)</label><input type="text" name="explanation" value="${esc(q?.explanation || '')}" /></div>
      <div class="full alert error hidden" id="formErr"></div>
      <div class="full" style="display:flex;gap:8px;justify-content:flex-end">
        <button type="button" class="btn btn-ghost" data-qcancel>إلغاء</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'حفظ التعديل' : 'إضافة السؤال'}</button>
      </div>
    </form>`;
}

function wireQuestionForm() {
  const form = $('#questionForm');
  if (!form) return;
  const typeSel = form.querySelector('#qType');
  const sync = () => {
    const t = typeSel.value;
    form.querySelector('.q-mcq').style.display = t === 'mcq' ? '' : 'none';
    form.querySelector('.q-tf').style.display = t === 'truefalse' ? '' : 'none';
    form.querySelector('.q-short').style.display = t === 'short' ? '' : 'none';
  };
  sync();
  typeSel.addEventListener('change', sync);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const quizId = form.dataset.quiz;
    const qid = form.dataset.qid;
    const t = typeSel.value;
    const body = {
      type: t,
      text: form.querySelector('[name=text]').value,
      explanation: form.querySelector('[name=explanation]').value,
      points: Number(form.querySelector('[name=points]').value) || 1,
    };
    if (t === 'mcq') {
      body.options = form.querySelector('[name=options]').value.split('\n').map((x) => x.trim()).filter(Boolean);
      body.answer = Number(form.querySelector('[name=mcqAnswer]').value) - 1;
      if (!Number.isInteger(body.answer) || body.answer < 0) body.answer = null;
    } else if (t === 'truefalse') {
      body.answer = Number(form.querySelector('[name=tfAnswer]').value);
    } else {
      body.answer = form.querySelector('[name=shortAnswer]').value;
    }
    try {
      if (qid) await req('PATCH', `/api/admin/questions/${qid}`, body);
      else await req('POST', `/api/admin/quizzes/${quizId}/questions`, body);
      openQuestionsModal(Number(quizId));
    } catch (err) {
      formError(form, err.message);
    }
  });
}

async function openQuestionsModal(quizId, note) {
  let data;
  try {
    data = await api('/api/admin/quizzes/' + quizId);
  } catch (err) {
    alert(err.message);
    return;
  }
  const qz = data.quiz;
  const qs = data.questions;
  openModal(
    `أسئلة: ${qz.title}`,
    `${note ? `<div class="alert ok">${esc(note)}</div>` : ''}
     <div id="qList">${
       qs.length
         ? qs.map((q, i) => `
            <div class="tree-lesson" style="margin-top:8px">
              <span class="tt" style="flex:1">${i + 1}. ${esc(q.text)}</span>
              <span class="badge free">${TYPE_LABELS[q.type] || q.type}</span>
              <span class="muted" style="font-size:.8rem">${q.points} درجة</span>
              <span class="tree-actions">
                <button class="btn btn-ghost btn-sm" data-q-act="edit" data-qid="${q.id}">تعديل</button>
                <button class="btn btn-ghost btn-sm" data-q-act="del" data-qid="${q.id}">حذف</button>
              </span>
            </div>`).join('')
         : '<div class="empty">لا توجد أسئلة بعد — أضف أول سؤال.</div>'
     }</div>
     <div class="section-title" style="margin-top:18px"><h2>إضافة سؤال</h2></div>
     ${questionFormHtml(quizId)}
     <div style="margin-top:10px"><button class="btn btn-ghost btn-sm" data-q-done>✓ تم</button></div>`
  );
  wireQuestionForm();

  const body = $('#modalBody');
  body.querySelectorAll('[data-q-act]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const qid = Number(btn.dataset.qid);
      const q = qs.find((x) => x.id === qid);
      if (!q) return;
      if (btn.dataset.qAct === 'edit') {
        openModal(
          `تعديل سؤال — ${qz.title}`,
          questionFormHtml(quizId, q) + '<div style="margin-top:10px"><button class="btn btn-ghost btn-sm" id="qBackBtn">→ رجوع للأسئلة</button></div>'
        );
        wireQuestionForm();
        $('#qBackBtn').addEventListener('click', () => openQuestionsModal(quizId));
      } else if (btn.dataset.qAct === 'del') {
        if (!confirm('حذف هذا السؤال؟')) return;
        try {
          await req('DELETE', `/api/admin/questions/${qid}`);
          await loadQuizzesAdmin();
          openQuestionsModal(quizId);
        } catch (err) { alert(err.message); }
      }
    });
  });

  body.querySelector('[data-q-done]')?.addEventListener('click', async () => {
    await loadQuizzesAdmin();
    closeModal();
  });
  body.querySelectorAll('[data-qcancel]').forEach((b) => b.addEventListener('click', () => {
    if (Number(body.querySelector('#questionForm')?.dataset.qid || 0)) openQuestionsModal(quizId);
    else body.querySelector('#questionForm')?.reset();
  }));
}

document.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-quiz-act]');
  if (btn) {
    const id = Number(btn.dataset.id);
    if (btn.dataset.quizAct === 'questions') return openQuestionsModal(id);
    if (btn.dataset.quizAct === 'edit') {
      const q = quizzesAdmin.find((x) => x.id === id);
      openModal('تعديل الاختبار', quizFormHtml(q));
      bindQuizForm(id);
      return;
    }
    if (btn.dataset.quizAct === 'del') {
      if (!confirm('حذف هذا الاختبار مع كل أسئلته ومحاولاته؟')) return;
      req('DELETE', `/api/admin/quizzes/${id}`).then(loadQuizzesAdmin).catch((err) => alert(err.message));
      return;
    }
  }
  if (e.target.closest('#addQuizBtn')) {
    openModal('اختبار جديد', quizFormHtml());
    bindQuizForm(null);
  }
});


/* ---------- إجراءات المستخدمين (إيقاف/تفعيل · مميز/مجاني · كلمة المرور) ---------- */

// نافذة اختيار مدة «مميز»: 7/14/30/90 يومًا أو حقل مخصص (تقرير التدقيق 013)
function openProDaysModal(id, name) {
  openModal('ترقية إلى مميّز', `
    <p class="muted" style="margin:0 0 12px;font-size:.88rem">اختيار مدة الاشتراك المميّز لـ «${esc(name)}»:</p>
    <form id="proDaysForm">
      <div class="chips" style="gap:8px;margin-bottom:12px">
        ${[7, 14, 30, 90].map((d, i) => `
          <label class="switch" style="display:inline-flex;gap:6px;align-items:center;padding:6px 10px;border:1px solid #ddd;border-radius:10px;cursor:pointer">
            <input type="radio" name="proDays" value="${d}" ${i === 2 ? 'checked' : ''} /> <span>${d} يومًا</span>
          </label>`).join('')}
      </div>
      <div class="field">
        <label for="proCustomDays">مدة مخصصة (أيام — تتجاوز الاختيار أعلاه)</label>
        <input id="proCustomDays" type="number" min="1" max="3650" placeholder="مثال: 120" />
      </div>
      <button class="btn btn-primary btn-block" type="submit">ترقية الآن</button>
    </form>`);
  $('#proDaysForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const custom = Number($('#proCustomDays').value);
    const picked = Number(document.querySelector('input[name="proDays"]:checked')?.value || 30);
    const days = Number.isFinite(custom) && custom > 0 ? custom : picked;
    try {
      await req('POST', `/api/admin/users/${id}/plan`, { plan: 'pro', days });
      closeModal();
      loadStats().catch(() => {});
      loadUsers();
    } catch (err) {
      alert(err.message);
    }
  });
}

// نافذة إعادة تعيين كلمة المرور: كلمة يحددها المدير أو مؤقتة مولّدة — تُعرض مرة واحدة
function openResetPwModal(id, name) {
  openModal('إعادة تعيين كلمة المرور', `
    <p class="muted" style="margin:0 0 12px;font-size:.88rem">لكلمة المرور الجديدة لـ «${esc(name)}». اترك الحقل فارغًا لتوليد كلمة مؤقتة تلقائيًا.</p>
    <form id="resetPwForm">
      <div class="field">
        <label for="resetPwInput">كلمة مرور جديدة (8 أحرف على الأقل مع أرقام) — اختياري</label>
        <input id="resetPwInput" type="text" autocomplete="off" placeholder="اتركه فارغًا للتوليد التلقائي" />
      </div>
      <div class="alert error hidden" id="resetPwMsg"></div>
      <button class="btn btn-primary btn-block" type="submit">إعادة التعيين</button>
    </form>`);
  $('#resetPwForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#resetPwMsg');
    msg.classList.add('hidden');
    try {
      const r = await req('POST', `/api/admin/users/${id}/password`, { password: $('#resetPwInput').value });
      const pw = r.temporaryPassword || $('#resetPwInput').value;
      openModal('كلمة المرور الجديدة — تُعرض الآن فقط', `
        <p class="muted" style="margin:0 0 10px;font-size:.88rem">احفظها وأبلغ المستخدم بها عبر وسيلتك المعتادة (واتساب مثلًا). لن تُعرض مرة أخرى.</p>
        <div class="cb">
          <code id="oneTimePw" dir="ltr" style="font-size:1.05rem;font-weight:700">${esc(pw)}</code>
          <button type="button" class="btn btn-ghost btn-sm" id="copyPwBtn">نسخ</button>
        </div>
        ${r.generated ? '' : '<p class="muted" style="margin-top:10px;font-size:.82rem">كلمة محددة يدويًا من المدير.</p>'}`);
      $('#copyPwBtn').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(pw); $('#copyPwBtn').textContent = 'تم النسخ ✓'; } catch {}
      });
    } catch (err) {
      msg.textContent = err.message;
      msg.classList.remove('hidden');
    }
  });
}

document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-user-act]');
  if (!btn) return;
  const id = btn.dataset.id;
  const act = btn.dataset.userAct;
  if (act === 'password') return openResetPwModal(id, btn.dataset.name || `#${id}`);
  if (act === 'pro') return openProDaysModal(id, btn.dataset.name || `#${id}`);
  btn.disabled = true;
  try {
    if (act === 'status') {
      const makeActive = btn.dataset.active === '1';
      await req('POST', `/api/admin/users/${id}/status`, { isActive: makeActive });
    } else if (act === 'free') {
      await req('POST', `/api/admin/users/${id}/plan`, { plan: 'free' });
    }
    loadStats().catch(() => {});
    loadUsers();
  } catch (err) {
    alert(err.message);
  } finally {
    btn.disabled = false;
  }
});

/* ---------- استيراد محتوى JSON من الواجهة ---------- */

(function bindImport() {
  const btn = document.getElementById('importBtn');
  if (!btn) return;
  const msg = document.getElementById('importMsg');
  btn.addEventListener('click', async () => {
    const fileInput = document.getElementById('importFile');
    const file = fileInput && fileInput.files && fileInput.files[0];
    msg.textContent = '';
    if (!file) { msg.textContent = 'اختر ملف JSON أولًا.'; return; }
    if (file.size > 900 * 1024) { msg.textContent = 'الملف أكبر من 900 كيلوبايت — استخدم سكربت seed-content من الطرفية.'; return; }
    btn.disabled = true;
    msg.textContent = 'جارٍ الاستيراد…';
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const content = parsed.content || parsed;
      const keep = !!document.getElementById('importKeep').checked;
      // تأكيد صريح قبل الاستيراد الاستبدادي: المادة الموجودة ستُعاد بناها ويُمحى تقدم الطلاب فيها (تقرير التدقيق — المشكلة 3)
      if (!keep) {
        const subjName = content?.subject?.name || content?.subject?.title || 'غير معروفة';
        const unitsCount = Array.isArray(content?.units) ? content.units.length : 0;
        const lessonsCount = Array.isArray(content?.units) ? content.units.reduce((n, u) => n + (Array.isArray(u?.lessons) ? u.lessons.length : 0), 0) : 0;
        if (!window.confirm(`تنبيه: الاستيراد بدون «إضافة دون حذف الموجود» سيستبدل مادة «${subjName}» الموجودة (${unitsCount} وحدة، ${lessonsCount} درس في الملف) مع كل وحداتها ودروسها واختباراتها — وسيُمحى تقدم الطلاب المسجّل عليها. هل تريد المتابعة؟`)) {
          btn.disabled = false;
          msg.textContent = 'أُلغي الاستيراد.';
          return;
        }
      }
      const r = await req('POST', '/api/admin/content/import', { content, keep });
      msg.textContent = `تم ✓ ${r.subject}: ${r.units} وحدة · ${r.lessons} درس · ${r.quizzes} اختبار · ${r.questions} سؤال` + ((r.errors || []).length ? ` — تحذيرات: ${r.errors.length}` : '');
      fileInput.value = '';
      loadContent();
      loadStats().catch(() => {});
    } catch (err) {
      msg.textContent = 'خطأ: ' + err.message;
    } finally {
      btn.disabled = false;
    }
  });
})();
