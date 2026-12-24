'use strict';

/* ============================================================
   مُذاكِر — لوحة الطالب (SPA صغير بمسارات hash)
   #/            الرئيسية (حالة الاشتراك + المواد)
   #/subject/:id المادة (الوحدات والدروس)
   #/lesson/:id  الدرس
   #/materials   أوراق العمل · الملفات · المشاريع
   ============================================================ */

const $ = (s) => document.querySelector(s);

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const fmtDate = (iso) => {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-gregory', { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(iso));
  } catch {
    return String(iso).slice(0, 10);
  }
};

const fmtSize = (n) => {
  const b = Number(n) || 0;
  if (b < 1024) return `${b} بايت`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} كيلوبايت`;
  return `${(b / 1024 / 1024).toFixed(1)} ميجابايت`;
};

let me = null;

/* ---------- API ---------- */

async function api(url, opts = {}) {
  const res = await fetch(url, {
    method: opts.method || 'GET',
    headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch {}
  if (res.status === 401) { location.href = '/'; throw new Error('unauthenticated'); }
  if (!res.ok) {
    const err = new Error(data?.error || 'تعذّر تنفيذ الطلب.');
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

/* ---------- الحالة ---------- */

function statusInfo(st) {
  if (!st) return { cls: 'free', text: '…' };
  if (st.isAdmin) return { cls: 'admin', text: '🛡️ مدير — وصول كامل' };
  if (st.access === 'full') return { cls: 'pro', text: st.daysLeft ? `⭐ مميز — متبقٍ ${st.daysLeft} يوم` : '⭐ مميز — دائم' };
  if (st.access === 'trial') return { cls: 'free', text: `🎁 تجربة مجانية — متبقٍ ${st.daysLeft} يوم` };
  return { cls: 'soon', text: '🔒 انتهت التجربة — بحاجة لتفعيل' };
}

function renderChrome() {
  if (!me) return;
  $('#chipName').textContent = me.name;
  $('#chipAvatar').textContent = (me.name || '؟').trim()[0] || '؟';
  const si = statusInfo(me.status);
  const pill = $('#planPill');
  pill.className = 'pill ' + si.cls;
  pill.textContent = si.text;
  $('#adminLink').classList.toggle('hidden', me.role !== 'admin');
}

/* ---------- تنزيل/عرض المحتوى ---------- */

function inline(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`(.+?)`/g, '<code>$1</code>');
}

function renderContent(text) {
  const lines = String(text || '').split(/\r?\n/);
  let html = '';
  let inList = false;
  for (const raw of lines) {
    const line = raw.trimEnd();
    const li = line.match(/^\s*[-*]\s+(.*)$/);
    if (li) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${inline(li[1])}</li>`;
      continue;
    }
    if (inList) { html += '</ul>'; inList = false; }
    if (!line.trim()) continue;
    if (/^###\s+/.test(line)) html += `<h4>${inline(line.replace(/^###\s+/, ''))}</h4>`;
    else if (/^##\s+/.test(line)) html += `<h3>${inline(line.replace(/^##\s+/, ''))}</h3>`;
    else if (/^#\s+/.test(line)) html += `<h2>${inline(line.replace(/^#\s+/, ''))}</h2>`;
    else html += `<p>${inline(line)}</p>`;
  }
  if (inList) html += '</ul>';
  return html || '<p class="muted">لا يوجد نص لهذا الدرس بعد.</p>';
}

function youtubeId(url) {
  const m = String(url || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([A-Za-z0-9_-]{6,})/);
  return m ? m[1] : null;
}

function videoBlock(url) {
  if (!url) return '';
  const id = youtubeId(url);
  if (id) {
    return `<div class="video-wrap"><iframe src="https://www.youtube.com/embed/${esc(id)}" title="فيديو الدرس" allowfullscreen loading="lazy"></iframe></div>`;
  }
  return `<p><a class="btn btn-ghost btn-sm" href="${esc(url)}" target="_blank" rel="noopener">🎬 مشاهدة الفيديو</a></p>`;
}

const KIND_LABEL = { worksheet: 'ورقة عمل', file: 'ملف', link: 'رابط', project: 'مشروع' };
const KIND_ICON = { worksheet: '📄', file: '📎', link: '🔗', project: '🚀' };

function materialCard(m) {
  let body = '';
  if (m.description) body += `<p>${esc(m.description)}</p>`;

  if (m.locked) {
    body += `<div class="lockline">🔒 هذا العنصر متاح للمشتركين المميّزين.</div>`;
  } else {
    if (m.kind === 'project' && m.steps) {
      body += `<div class="steps">${renderContent(m.steps)}</div>`;
    }
    const actions = [];
    if (m.fileId) actions.push(`<a class="btn btn-primary btn-sm" href="/api/files/${m.fileId}" target="_blank" rel="noopener">⬇️ تحميل ${esc(m.fileName || 'الملف')}${m.fileSize ? ` (${fmtSize(m.fileSize)})` : ''}</a>`);
    if (m.url) actions.push(`<a class="btn btn-ghost btn-sm" href="${esc(m.url)}" target="_blank" rel="noopener">🔗 فتح الرابط</a>`);
    if (actions.length) body += `<div class="card-foot" style="flex-wrap:wrap">${actions.join('')}</div>`;
  }

  return `
    <article class="card mat-card">
      <div class="mat-head">
        <span class="mat-icon">${KIND_ICON[m.kind] || '📄'}</span>
        <div>
          <h3>${esc(m.title)}</h3>
          <span class="mat-kind">${KIND_LABEL[m.kind] || m.kind}${m.isPro ? ' · ⭐ مميز' : ''}</span>
        </div>
      </div>
      ${body}
    </article>`;
}

/* ---------- تفعيل الرمز (نافذة) ---------- */

function openRedeem() {
  $('#modalTitle').textContent = 'تفعيل رمز الاشتراك';
  $('#modalBody').innerHTML = `
    <p class="muted" style="margin-bottom:14px">أدخل رمز التفعيل الذي حصلت عليه (يبدأ بـ MZK-).</p>
    <form id="redeemForm">
      <div class="field">
        <label for="redeemCode">رمز التفعيل</label>
        <input id="redeemCode" name="code" placeholder="MZK-XXXX-XXXX-XXXX" autocomplete="off" required style="text-align:center;letter-spacing:2px;font-weight:700" />
      </div>
      <div class="alert error hidden" id="redeemMsg"></div>
      <button class="btn btn-primary" type="submit" style="width:100%">تفعيل</button>
    </form>`;
  $('#modalBack').classList.remove('hidden');
  setTimeout(() => $('#redeemCode')?.focus(), 50);

  $('#redeemForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#redeemMsg');
    msg.classList.add('hidden');
    const btn = e.submitter || e.target.querySelector('button[type=submit]');
    if (btn) btn.disabled = true;
    try {
      const r = await api('/api/subscription/redeem', { method: 'POST', body: { code: $('#redeemCode').value } });
      me = { ...me, ...r.user };
      renderChrome();
      closeModal();
      toast(`تم التفعيل ✓ أُضيف ${r.addedDays} يومًا لاشتراكك.`);
      route();
    } catch (err) {
      msg.textContent = err.message;
      msg.classList.remove('hidden');
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

function closeModal() { $('#modalBack').classList.add('hidden'); }

let toastTimer = null;
function toast(text) {
  let t = document.getElementById('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.className = 'toast';
    document.body.appendChild(t);
  }
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

/* ---------- عرض الصفحات ---------- */

function bannerHtml(st) {
  if (st.access === 'expired') {
    return `
      <div class="banner warn">
        <div>
          <strong>⏳ انتهت فترتك المجانية</strong>
          <span>يمكنك قراءة الدروس المجانية فقط. فعّل رمز الاشتراك لمتابعة كل المحتوى.</span>
        </div>
        <button class="btn btn-primary btn-sm" data-action="redeem">تفعيل رمز</button>
      </div>`;
  }
  if (st.access === 'trial') {
    return `
      <div class="banner info">
        <div>
          <strong>🎁 فترتك المجانية فعّالة</strong>
          <span>متبقٍ لك <b>${st.daysLeft}</b> يومًا من الوصول الكامل لكل المحتوى${st.trialEndsAt ? ` (تنتهي في ${fmtDate(st.trialEndsAt)})` : ''}.</span>
        </div>
        <button class="btn btn-ghost btn-sm" data-action="redeem">لدي رمز تفعيل</button>
      </div>`;
  }
  if (st.isAdmin) return '';
  return `
    <div class="banner ok">
      <div>
        <strong>⭐ اشتراكك المميّز فعّال</strong>
        <span>${st.daysLeft ? `متبقٍ <b>${st.daysLeft}</b> يومًا${st.expiresAt ? ` — حتى ${fmtDate(st.expiresAt)}` : ''}` : 'وصول كامل دائم'}.</span>
      </div>
      <button class="btn btn-ghost btn-sm" data-action="redeem">تمديد برمز</button>
    </div>`;
}

let stageFilter = '';

async function viewHome() {
  const app = $('#app');
  const qs = stageFilter ? `?stage=${encodeURIComponent(stageFilter)}` : '';
  const [overview, subj] = await Promise.all([api('/api/overview'), api('/api/subjects' + qs)]);
  me.status = overview.status;
  renderChrome();

  const { stats } = overview;
  app.innerHTML = `
    <section class="hero" style="text-align:right">
      <h1>أهلًا ${esc(me.name.split(' ')[0])} 👋</h1>
      <p>جاهز للمذاكرة؟ اختر مادة وابدأ من أول درس.</p>
    </section>

    ${bannerHtml(overview.status)}

    <div class="stats" style="margin-bottom:26px">
      <div class="stat"><div class="n">${stats.subjects}</div><div class="l">مواد متاحة</div></div>
      <div class="stat"><div class="n">${stats.lessons}</div><div class="l">دروس منشورة</div></div>
      <div class="stat"><div class="n">${stats.done}</div><div class="l">دروس أكملتها</div></div>
    </div>

    <div class="section-title">
      <h2>المواد الدراسية</h2>
      <a class="btn btn-ghost btn-sm" href="#/materials">📚 أوراق العمل والمشاريع</a>
    </div>

    ${
      (subj.stages || []).length > 1
        ? `<div class="chips">${['', ...subj.stages]
            .map((st) => `<button type="button" class="chip ${st === stageFilter ? 'active' : ''}" data-stage="${esc(st)}">${st ? esc(st) : 'كل المراحل'}</button>`)
            .join('')}</div>`
        : ''
    }

    ${
      subj.subjects.length
        ? `<div class="subjects-grid">${subj.subjects
            .map(
              (s) => `
          <a class="card subj-card" href="#/subject/${s.id}" style="--c:${esc(s.color || '#4f46e5')}">
            <div class="subj-icon">${esc(s.icon || '📘')}</div>
            <div class="subj-body">
              <h3>${esc(s.name)}</h3>
              ${s.stage ? `<span class="subj-stage">${esc(s.stage)}</span>` : ''}
              ${s.description ? `<p>${esc(s.description)}</p>` : ''}
              <span class="subj-meta">${s.unitsCount} وحدة · ${s.lessonsCount} درس</span>
            </div>
          </a>`
            )
            .join('')}</div>`
        : `<div class="card empty">لا توجد مواد منشورة بعد — المدير يضيفها من لوحة التحكم قريبًا.</div>`
    }
  `;
}

async function viewSubject(id) {
  const app = $('#app');
  const data = await api(`/api/subjects/${id}`);
  me.status = data.status;
  renderChrome();
  const s = data.subject;

  app.innerHTML = `
    <a class="btn btn-ghost btn-sm" href="#/">→ كل المواد</a>
    <section class="hero" style="text-align:right;margin-top:14px">
      <h1>${esc(s.icon || '📘')} ${esc(s.name)}</h1>
      <p>${esc(s.description || '')}${s.stage ? ` · ${esc(s.stage)}` : ''}</p>
    </section>

    ${data.status.access === 'expired' ? bannerHtml(data.status) : ''}

    ${
      data.units.length
        ? data.units
            .map(
              (u) => `
        <div class="section-title"><h2>${esc(u.title)}</h2><span>${u.lessons.length} درس</span></div>
        ${u.description ? `<p class="muted" style="margin-bottom:10px">${esc(u.description)}</p>` : ''}
        <div class="lessons-list">
          ${u.lessons
            .map(
              (l) => `
            <a class="lesson-row ${l.locked ? 'locked' : ''} ${l.done ? 'done' : ''}" href="${l.locked ? '#/' : '#/lesson/' + l.id}" ${l.locked ? 'data-locked="1"' : ''}>
              <span class="lesson-state">${l.locked ? '🔒' : l.done ? '✅' : '▶️'}</span>
              <span class="lesson-title">${esc(l.title)}</span>
              <span class="lesson-tags">
                ${l.isFree ? '<span class="badge free">مجاني</span>' : ''}
                ${l.hasVideo ? '<span class="badge soon">فيديو</span>' : ''}
              </span>
            </a>`
            )
            .join('')}
        </div>`
            )
            .join('')
        : '<div class="card empty">لا توجد وحدات بعد.</div>'
    }
  `;
}

async function viewLesson(id) {
  const app = $('#app');
  let data;
  try {
    data = await api(`/api/lessons/${id}`);
  } catch (err) {
    if (err.data?.code === 'paywall') {
      me.status = err.data.status;
      renderChrome();
      app.innerHTML = `
        <a class="btn btn-ghost btn-sm" href="#/">→ الرئيسية</a>
        <div class="card paywall" style="margin-top:16px">
          <div class="big-ic">🔒</div>
          <h2>هذا الدرس للمشتركين</h2>
          <p>انتهت فترتك المجانية. فعّل رمز الاشتراك لمتابعة الدراسة.</p>
          <button class="btn btn-primary" data-action="redeem">تفعيل رمز الاشتراك</button>
        </div>`;
      return;
    }
    throw err;
  }

  me.status = data.status;
  renderChrome();
  const l = data.lesson;

  app.innerHTML = `
    <div class="row" style="gap:8px;flex-wrap:wrap">
      <a class="btn btn-ghost btn-sm" href="#/subject/${l.subjectId}">→ ${esc(l.subjectName)}</a>
      <span class="muted" style="align-self:center">/ ${esc(l.unitTitle)}</span>
    </div>

    <article class="card lesson-card" style="margin-top:14px">
      <div class="lesson-head">
        <h1>${esc(l.title)}</h1>
        <div class="row" style="gap:6px">
          ${l.isFree ? '<span class="badge free">مجاني</span>' : ''}
          ${l.done ? '<span class="badge ok">مكتمل ✅</span>' : ''}
        </div>
      </div>
      ${videoBlock(l.videoUrl)}
      <div class="lesson-content">${renderContent(l.content)}</div>
    </article>

    ${
      data.materials.length
        ? `<div class="section-title"><h2>مواد الدرس</h2></div>
           <div class="grid">${data.materials.map(materialCard).join('')}</div>`
        : ''
    }

    <div class="lesson-foot">
      <button class="btn ${l.done ? 'btn-ghost' : 'btn-primary'}" data-action="complete" data-id="${l.id}" data-done="${l.done ? '1' : ''}">
        ${l.done ? 'إلغاء علامة الإكمال' : 'أتممت الدرس ✓'}
      </button>
      <div class="row" style="gap:8px">
        ${data.prev ? `<a class="btn btn-ghost btn-sm" href="#/lesson/${data.prev.id}" title="${esc(data.prev.title)}">→ السابق</a>` : ''}
        ${data.next ? `<a class="btn btn-ghost btn-sm" href="#/lesson/${data.next.id}" title="${esc(data.next.title)}">التالي ←</a>` : ''}
      </div>
    </div>
  `;
  window.scrollTo({ top: 0 });
}

const MAT_FILTERS = [
  { k: '', label: 'الكل' },
  { k: 'worksheet', label: 'أوراق عمل' },
  { k: 'project', label: 'مشاريع' },
  { k: 'file', label: 'ملفات' },
  { k: 'link', label: 'روابط' },
];

async function viewMaterials(kind) {
  const app = $('#app');
  const data = await api('/api/materials' + (kind ? `?kind=${encodeURIComponent(kind)}` : ''));
  me.status = data.status;
  renderChrome();

  app.innerHTML = `
    <a class="btn btn-ghost btn-sm" href="#/">→ الرئيسية</a>
    <section class="hero" style="text-align:right;margin-top:14px">
      <h1>📚 أوراق العمل والمشاريع</h1>
      <p>ملفات وروابط ومشاريع تعليمية جاهزة للاستفادة منها.</p>
    </section>
    ${data.status.access === 'expired' ? bannerHtml(data.status) : ''}
    <div class="chips">
      ${MAT_FILTERS.map((f) => `<a class="chip ${f.k === kind ? 'active' : ''}" href="#/materials${f.k ? '/' + f.k : ''}">${f.label}</a>`).join('')}
    </div>
    ${
      data.materials.length
        ? `<div class="grid">${data.materials.map(materialCard).join('')}</div>`
        : '<div class="card empty">لا توجد عناصر في هذا التصنيف بعد.</div>'
    }
  `;
}

/* ---------- التوجيه ---------- */

async function route() {
  const app = $('#app');
  const hash = location.hash.replace(/^#\/?/, '');
  const [view, arg, arg2] = hash.split('/');
  try {
    if (!view) await viewHome();
    else if (view === 'subject' && arg) await viewSubject(arg);
    else if (view === 'lesson' && arg) await viewLesson(arg);
    else if (view === 'materials') await viewMaterials(arg || '');
    else await viewHome();
  } catch (err) {
    if (err.message !== 'unauthenticated') {
      app.innerHTML = `<div class="alert error">${esc(err.message)}</div>`;
    }
  }
  renderChrome();
}

/* ---------- الأحداث ---------- */

document.addEventListener('click', async (e) => {
  const t = e.target;

  const stageChip = t.closest('.chip[data-stage]');
  if (stageChip) {
    e.preventDefault();
    stageFilter = stageChip.dataset.stage || '';
    viewHome();
    return;
  }

  const locked = t.closest('[data-locked]');
  if (locked) {
    e.preventDefault();
    toast('🔒 هذا الدرس للمشتركين — فعّل رمز الاشتراك للوصول إليه.');
    return;
  }

  const act = t.closest('[data-action]');
  if (act) {
    e.preventDefault();
    const action = act.dataset.action;
    if (action === 'redeem') return openRedeem();
    if (action === 'complete') {
      const id = act.dataset.id;
      const done = act.dataset.done === '1';
      act.disabled = true;
      try {
        if (done) await api(`/api/lessons/${id}/complete`, { method: 'DELETE' });
        else await api(`/api/lessons/${id}/complete`, { method: 'POST' });
        toast(done ? 'أُلغيت علامة الإكمال.' : 'أحسنت! تم حفظ إكمال الدرس ✅');
        route();
      } catch (err) {
        if (err.data?.code === 'paywall') { toast(err.message); route(); } else toast(err.message);
      } finally {
        act.disabled = false;
      }
    }
  }
});

$('#modalClose').addEventListener('click', closeModal);
$('#modalBack').addEventListener('click', (e) => { if (e.target === $('#modalBack')) closeModal(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });

$('#logoutBtn').addEventListener('click', async () => {
  try { await fetch('/api/auth/logout', { method: 'POST' }); } catch {}
  location.href = '/';
});

window.addEventListener('hashchange', route);

/* ---------- بدء التشغيل ---------- */

(async () => {
  try {
    const r = await api('/api/auth/me');
    if (!r.user) { location.href = '/'; return; }
    me = r.user;
    renderChrome();
    await route();
  } catch (err) {
    if (err.message !== 'unauthenticated') $('#app').innerHTML = '<div class="alert error">تعذّر تحميل الحساب.</div>';
  }
})();
