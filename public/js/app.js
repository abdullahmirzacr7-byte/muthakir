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
    .replace(/`(.+?)`/g, '<code>$1</code>')
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>');
}

function renderTable(rows) {
  // rows: مصفوفة أسطر جدول ماركداون تبدأ وتنتهي بـ |
  const cells = (r) => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  const isSep = (r) => /^\s*\|?[\s:|-]+\|?\s*$/.test(r) && r.includes('-');
  const body = rows.filter((r) => !isSep(r));
  if (!body.length) return '';
  const head = cells(body[0]);
  const rest = body.slice(1);
  return (
    '<div class="table-wrap md-table"><table><thead><tr>' +
    head.map((c) => `<th>${inline(c)}</th>`).join('') +
    '</tr></thead><tbody>' +
    rest.map((r) => '<tr>' + cells(r).map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') +
    '</tbody></table></div>'
  );
}

function renderContent(text, opts) {
  if (typeof LessonContent !== 'undefined' && LessonContent && typeof LessonContent.render === 'function') {
    return LessonContent.render(text, opts || {});
  }
  // احتياطي بسيط إن لم يُحمَّل العارض المرئي
  const lines = String(text || '').split(/\r?\n/);
  let html = '';
  let inList = false;
  let tableBuf = [];
  const flushTable = () => {
    if (tableBuf.length) {
      if (inList) { html += '</ul>'; inList = false; }
      html += renderTable(tableBuf);
      tableBuf = [];
    }
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (inList) { html += '</ul>'; inList = false; }
      tableBuf.push(line);
      continue;
    }
    flushTable();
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
  flushTable();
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
    const soon = st.daysLeft !== null && st.daysLeft !== undefined && st.daysLeft <= 2;
    return `
      <div class="banner ${soon ? 'warn' : 'info'}">
        <div>
          <strong>${soon ? '⏰ تجربتك المجانية تنتهي قريبًا' : '🎁 فترتك المجانية فعّالة'}</strong>
          <span>متبقٍ لك <b>${st.daysLeft}</b> يومًا من الوصول الكامل لكل المحتوى${st.trialEndsAt ? ` (تنتهي في ${fmtDate(st.trialEndsAt)})` : ''}.</span>
        </div>
        <button class="btn btn-ghost btn-sm" data-action="redeem">لدي رمز تفعيل</button>
      </div>`;
  }
  if (st.isAdmin) return '';
  const soon = st.daysLeft !== null && st.daysLeft !== undefined && st.daysLeft <= 2;
  return `
    <div class="banner ${soon ? 'warn' : 'ok'}">
      <div>
        <strong>${soon ? '⏰ اشتراكك ينتهي قريبًا' : '⭐ اشتراكك المميّز فعّال'}</strong>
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
      <span class="row" style="gap:8px;flex-wrap:wrap">
        <a class="btn btn-ghost btn-sm" href="#/progress">📈 تقدمي</a>
        <a class="btn btn-ghost btn-sm" href="#/quizzes">📝 الاختبارات</a>
        <a class="btn btn-ghost btn-sm" href="#/results">📊 نتائجي</a>
        <a class="btn btn-ghost btn-sm" href="#/search">🔍 بحث</a>
        <a class="btn btn-ghost btn-sm" href="#/assistant">🤖 المساعد</a>
        <a class="btn btn-ghost btn-sm" href="#/materials">📚 أوراق العمل</a>
      </span>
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

  let lessonQuizzes = [];
  try {
    lessonQuizzes = (await api(`/api/quizzes?lesson_id=${l.id}`)).quizzes || [];
  } catch {}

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
      <div class="lesson-content">${renderContent(l.content, { title: l.title })}</div>
    </article>

    ${
      lessonQuizzes.length
        ? `<div class="section-title"><h2>اختبار الدرس</h2></div>
           <div class="grid">${lessonQuizzes.map(quizCard).join('')}</div>`
        : ''
    }

    ${
      data.materials.length
        ? `<div class="section-title"><h2>مواد الدرس</h2></div>
           <div class="grid">${data.materials.map(materialCard).join('')}</div>`
        : ''
    }

    <div class="lesson-foot">
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <button class="btn ${l.done ? 'btn-ghost' : 'btn-primary'}" data-action="complete" data-id="${l.id}" data-done="${l.done ? '1' : ''}">
          ${l.done ? 'إلغاء علامة الإكمال' : 'أتممت الدرس ✓'}
        </button>
        <a class="btn btn-ghost" href="#/assistant/${l.id}">🤖 اسأل المساعد عن الدرس</a>
      </div>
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


/* ---------- الاختبارات التدريبية ---------- */

let quizState = null;
let quizTimer = null;

const QUIZ_CATS = [
  { k: '', label: 'الكل' },
  { k: 'monthly', label: '🗓️ شهري' },
  { k: 'final', label: '🎓 نهائي' },
  { k: 'review', label: '📝 نماذج مراجعة' },
  { k: 'practice', label: '📚 تدريب' },
];
const QUIZ_CAT_LABEL = { practice: 'تدريب', monthly: 'شهري', final: 'نهائي', review: 'نموذج مراجعة' };

function quizCard(q) {
  return `
  <a class="card subj-card ${q.locked ? 'locked' : ''}" href="#/quiz/${q.id}" ${q.locked ? 'data-locked="1"' : ''} style="--c:#0d9488">
    <div class="subj-icon">${q.category === 'final' ? '🎓' : q.category === 'monthly' ? '🗓️' : q.category === 'review' ? '📝' : '📚'}</div>
    <div class="subj-body">
      <h3>${esc(q.title)}</h3>
      <span class="subj-stage">${esc(QUIZ_CAT_LABEL[q.category] || 'تدريب')}${q.subjectName ? ` · ${esc(q.subjectIcon || '')} ${esc(q.subjectName)}` : ''}</span>
      ${q.description ? `<p>${esc(q.description)}</p>` : ''}
      <span class="subj-meta">${q.questionsCount} سؤال${q.timeLimitMin ? ` · ⏱ ${q.timeLimitMin} د` : ''}${q.myAttempts ? ` · أفضل نتيجة ${Math.round(q.bestPercent)}%` : ''}${q.isPro ? ' · ⭐ مميز' : ''}</span>
    </div>
  </a>`;
}

async function viewQuizzes(cat) {
  const app = $('#app');
  const active = cat || '';
  const data = await api('/api/quizzes' + (active ? `?category=${encodeURIComponent(active)}` : ''));
  me.status = data.status;
  renderChrome();
  app.innerHTML = `
    <a class="btn btn-ghost btn-sm" href="#/">→ الرئيسية</a>
    <section class="hero" style="text-align:right;margin-top:14px">
      <h1>📝 الاختبارات</h1>
      <p>اختبارات شهرية ونهائية ونماذج مراجعة — وشوف النتيجة والشرح فورًا بعد التسليم.</p>
    </section>
    ${data.status.access === 'expired' ? bannerHtml(data.status) : ''}
    <div class="chips">
      ${QUIZ_CATS.map((c) => `<a class="chip ${c.k === active ? 'active' : ''}" href="#/quizzes${c.k ? '/' + c.k : ''}">${c.label}</a>`).join('')}
    </div>
    ${
      data.quizzes.length
        ? `<div class="subjects-grid">${data.quizzes.map(quizCard).join('')}</div>`
        : '<div class="card empty">لا توجد اختبارات في هذا التصنيف بعد.</div>'
    }`;
  window.scrollTo({ top: 0 });
}

function paywallPage(msg) {
  return `
    <a class="btn btn-ghost btn-sm" href="#/">→ الرئيسية</a>
    <div class="card paywall" style="margin-top:16px">
      <div class="big-ic">🔒</div>
      <h2>${esc(msg)}</h2>
      <p>هذا المحتوى متاح للمشتركين المميزين. فعّل رمز الاشتراك للمتابعة.</p>
      <button class="btn btn-primary" data-action="redeem">تفعيل رمز الاشتراك</button>
    </div>`;
}

async function viewQuiz(id) {
  const app = $('#app');
  let data;
  try {
    data = await api('/api/quizzes/' + id);
  } catch (err) {
    if (err.data?.code === 'paywall') {
      me.status = err.data.status;
      renderChrome();
      app.innerHTML = paywallPage('هذا الاختبار للمشتركين');
      return;
    }
    throw err;
  }

  me.status = data.status;
  renderChrome();
  const { quiz: q, questions, attempts } = data;
  quizState = { quiz: q, questions, answers: {} };

  const inputs = questions
    .map((qq, i) => {
      let body = '';
      if (qq.type === 'mcq' || qq.type === 'truefalse') {
        body = `<div class="q-opts">${qq.options
          .map(
            (o, oi) =>
              `<label class="q-opt"><input type="radio" name="q${qq.id}" value="${oi}" data-qid="${qq.id}" /><span>${esc(o)}</span></label>`
          )
          .join('')}</div>`;
      } else {
        body = `<input class="q-short-input" type="text" data-qid="${qq.id}" placeholder="اكتب إجابتك…" autocomplete="off" />`;
      }
      return `<div class="card q-card" data-q="${qq.id}">
        <div class="q-head"><span class="q-num">${i + 1}</span><span class="q-text">${esc(qq.text)}</span><span class="badge free">${qq.points} درجة</span></div>
        ${body}
      </div>`;
    })
    .join('');

  app.innerHTML = `
    <a class="btn btn-ghost btn-sm" href="#/quizzes">→ كل الاختبارات</a>
    <section class="hero" style="text-align:right;margin-top:14px">
      <h1>📝 ${esc(q.title)}</h1>
      <p>${esc(q.description || '')}</p>
      <div class="row" style="gap:8px;flex-wrap:wrap">
        <span class="badge free">${questions.length} سؤال</span>
        <span class="badge free">النجاح: ${q.passScore}%</span>
        ${q.timeLimitMin ? `<span class="badge soon" id="quizTimer">⏱ ${q.timeLimitMin}:00</span>` : ''}
        ${attempts.length ? `<span class="badge admin">محاولاتك: ${attempts.length} · أفضل ${Math.round(Math.max(...attempts.map((x) => x.percent)))}%</span>` : ''}
      </div>
    </section>
    <div id="quizQuestions">${inputs || '<div class="card empty">لا توجد أسئلة في هذا الاختبار.</div>'}</div>
    <div class="lesson-foot">
      <button class="btn btn-primary" type="button" id="quizSubmit">تسليم الاختبار</button>
      <span class="prov-msg" id="quizMsg"></span>
    </div>`;

  const box = app.querySelector('#quizQuestions');
  const onChange = (e) => {
    const el = e.target.closest('[data-qid]');
    if (!el) return;
    quizState.answers[el.dataset.qid] = el.value;
  };
  box.addEventListener('change', onChange);
  box.addEventListener('input', onChange);
  app.querySelector('#quizSubmit').addEventListener('click', () => submitQuiz(id));

  clearInterval(quizTimer);
  if (q.timeLimitMin > 0) {
    let left = q.timeLimitMin * 60;
    const tick = () => {
      const el = document.getElementById('quizTimer');
      if (!el) {
        clearInterval(quizTimer);
        return;
      }
      const m = Math.floor(left / 60);
      const s = left % 60;
      el.textContent = `⏱ ${m}:${String(s).padStart(2, '0')}`;
      if (left <= 0) {
        clearInterval(quizTimer);
        toast('انتهى الوقت — جارٍ التسليم تلقائيًا');
        submitQuiz(id);
      }
      left -= 1;
    };
    tick();
    quizTimer = setInterval(tick, 1000);
  }
  window.scrollTo({ top: 0 });
}

async function submitQuiz(id) {
  clearInterval(quizTimer);
  const btn = document.getElementById('quizSubmit');
  if (btn) btn.disabled = true;
  try {
    const r = await api(`/api/quizzes/${id}/submit`, { method: 'POST', body: { answers: quizState.answers } });
    renderQuizResult(id, r);
  } catch (err) {
    toast(err.message);
    if (err.data?.code === 'paywall') route();
    else if (btn) btn.disabled = false;
  }
}

function renderQuizResult(id, r) {
  const app = $('#app');
  const details = r.details
    .map(
      (d, i) => `
    <div class="card q-card ${d.correct ? 'q-right' : 'q-wrong'}">
      <div class="q-head">
        <span class="q-num">${d.correct ? '✓' : '✗'}</span>
        <span class="q-text">${i + 1}. ${esc(d.text)}</span>
        <span class="badge ${d.correct ? 'ok' : 'admin'}">${d.correct ? `+${d.earned}` : '0'} من ${d.points}</span>
      </div>
      <div class="q-answer">إجابتك: <b>${d.yourAnswer ? esc(d.yourAnswer) : '— لم تُجب —'}</b></div>
      ${!d.correct ? `<div class="q-answer">الإجابة الصحيحة: <b>${esc(d.correctAnswer)}</b></div>` : ''}
      ${d.explanation ? `<div class="q-expl">💡 ${esc(d.explanation)}</div>` : ''}
    </div>`
    )
    .join('');

  app.innerHTML = `
    <a class="btn btn-ghost btn-sm" href="#/quizzes">→ كل الاختبارات</a>
    <section class="hero" style="text-align:right;margin-top:14px">
      <h1>${r.passed ? '🎉 أحسنت! نجحت' : '📚 حاول مرة أخرى'}</h1>
      <p>نتيجتك: ${r.percent}% (${r.score} من ${r.maxScore}) — نسبة النجاح ${r.passScore}%</p>
      <div class="row" style="gap:8px"><span class="pill ${r.passed ? 'pro' : 'soon'}">${r.passed ? 'ناجح ✓' : 'لم تنجح'}</span></div>
    </section>
    ${details}
    <div class="lesson-foot">
      <button class="btn btn-primary" type="button" data-retry="${id}">إعادة المحاولة</button>
      <a class="btn btn-ghost btn-sm" href="#/quizzes">العودة للاختبارات</a>
    </div>`;
  window.scrollTo({ top: 0 });
}


/* ---------- نتائجي ---------- */

async function viewResults() {
  const app = $('#app');
  const [ov, data] = await Promise.all([api('/api/overview'), api('/api/me/attempts')]);
  me.status = ov.status;
  renderChrome();
  const attempts = data.attempts || [];
  const avg = attempts.length ? Math.round(attempts.reduce((n, x) => n + Number(x.percent), 0) / attempts.length) : null;
  const best = attempts.length ? Math.max(...attempts.map((x) => Number(x.percent))) : null;

  app.innerHTML = `
    <a class="btn btn-ghost btn-sm" href="#/">→ الرئيسية</a>
    <section class="hero" style="text-align:right;margin-top:14px">
      <h1>📊 نتائجي</h1>
      <p>آخر محاولاتك في الاختبارات التدريبية.</p>
    </section>
    ${
      attempts.length
        ? `<div class="stats" style="margin-bottom:22px">
            <div class="stat"><div class="n">${attempts.length}</div><div class="l">محاولة</div></div>
            <div class="stat"><div class="n">${avg}%</div><div class="l">متوسط النتائج</div></div>
            <div class="stat"><div class="n">${best}%</div><div class="l">أفضل نتيجة</div></div>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>الاختبار</th><th>النتيجة</th><th>الحالة</th><th>التاريخ</th><th></th></tr></thead>
              <tbody>${attempts
                .map(
                  (x) => `
                <tr>
                  <td>${esc(x.subjectIcon || '')} ${esc(x.quizTitle)}</td>
                  <td><b>${x.percent}%</b> <span class="muted">(${x.score} / ${x.maxScore})</span></td>
                  <td>${x.passed ? '<span class="badge ok">ناجح</span>' : '<span class="badge soon">لم تنجح</span>'}</td>
                  <td>${fmtDate(x.finishedAt)}</td>
                  <td><a class="btn btn-ghost btn-sm" href="#/quiz/${x.quizId}">إعادة</a></td>
                </tr>`
                )
                .join('')}</tbody>
            </table>
          </div>`
        : '<div class="card empty">ما عندك محاولات بعد — جرّب اختبارًا من صفحة الاختبارات.</div>'
    }`;
  window.scrollTo({ top: 0 });
}


/* ---------- المساعد الذكي ---------- */

let chatHistory = [];
let chatLessonId = null;
let chatLessonTitle = '';
let chatBusy = false;

function chatBubble(m) {
  const cls = m.role === 'user' ? 'me' : m.role === 'assistant' ? 'bot' : 'sys';
  const who = m.role === 'user' ? 'أنت' : m.role === 'assistant' ? '🤖 المساعد' : '';
  return `<div class="msg ${cls}">${who ? `<div class="who">${who}</div>` : ''}<div class="body">${esc(m.content).replace(/\n/g, '<br>')}</div></div>`;
}

function renderChat() {
  const box = document.getElementById('chatMsgs');
  if (!box) return;
  box.innerHTML = chatHistory.length
    ? chatHistory.map(chatBubble).join('')
    : '<div class="empty">اكتب سؤالك في الأسفل، أو اختر أحد الاقتراحات.</div>';
  box.scrollTop = box.scrollHeight;
}

async function viewAssistant(lessonId) {
  const app = $('#app');
  const st = await api('/api/assistant/status').catch(() => ({ enabled: false }));
  me.status = me.status || null;

  const newLesson = lessonId ? Number(lessonId) : null;
  if (newLesson !== chatLessonId) {
    chatLessonId = newLesson;
    chatHistory = [];
    chatLessonTitle = '';
    if (chatLessonId) {
      try {
        const ld = await api('/api/lessons/' + chatLessonId);
        chatLessonTitle = ld.lesson.title;
        chatHistory.push({ role: 'assistant', content: `أهلًا! أنا هنا لمساعدتك في درس «${chatLessonTitle}». اسأل عن أي جزء أو اطلب شرحًا أو أسئلة تدريبية.` });
      } catch {}
    }
  }

  app.innerHTML = `
    <a class="btn btn-ghost btn-sm" href="#/">→ الرئيسية</a>
    <section class="hero" style="text-align:right;margin-top:14px">
      <h1>🤖 المساعد الذكي</h1>
      <p>${chatLessonId && chatLessonTitle ? `شرح ومساعدة في درس: <b>${esc(chatLessonTitle)}</b>` : 'اسأل عن أي درس أو مفهوم من مواد المنهج المتاح في المنصة — يشرح لك ويولّد أسئلة تدريبية. لا يشرح مواضيع خارج المنهج.'}</p>
    </section>
    ${
      !st.enabled
        ? '<div class="card empty">المساعد الذكي غير مفعّل حاليًا — المدير يفعّله من إعدادات المنصة.</div>'
        : `<div class="chat-box">
            <div id="chatMsgs" class="chat-msgs"></div>
            <div class="chat-input-row">
              <input id="chatInput" type="text" placeholder="اكتب سؤالك عن المنهج…" autocomplete="off" />
              <button id="chatSend" class="btn btn-primary btn-sm" type="button">إرسال</button>
            </div>
            <div class="chips" id="chatChips">
              ${(chatLessonId
                ? ['اشرح لي هذا الدرس بأسلوب مبسط', 'ولّد لي 5 أسئلة تدريبية على الدرس مع الإجابات', 'لخّص الدرس في نقاط قصيرة']
                : ['اشرح لي التبرير الاستقرائي بمثال', 'أعطني طريقة لحل المعادلات التربيعية', 'ولّد لي 3 أسئلة عن تركيب الذرة مع الإجابات']
              ).map((p) => `<button type="button" class="chip" data-prompt="${esc(p)}">${esc(p)}</button>`).join('')}
            </div>
          </div>`
    }`;

  if (!st.enabled) return;
  renderChat();

  const input = document.getElementById('chatInput');
  const send = () => sendChatMessage(input.value);
  document.getElementById('chatSend').addEventListener('click', send);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); send(); }
  });
  document.getElementById('chatChips').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-prompt]');
    if (chip) sendChatMessage(chip.dataset.prompt);
  });
  window.scrollTo({ top: 0 });
}

async function sendChatMessage(text) {
  const content = String(text || '').trim();
  if (!content || chatBusy) return;
  const input = document.getElementById('chatInput');
  if (input) input.value = '';
  chatBusy = true;
  chatHistory.push({ role: 'user', content });
  chatHistory.push({ role: 'assistant', content: '…' });
  renderChat();
  try {
    const history = chatHistory.filter((m) => m.content !== '…').slice(-16);
    const body = { messages: history };
    if (chatLessonId) body.lessonId = chatLessonId;
    const r = await api('/api/assistant/chat', { method: 'POST', body });
    chatHistory[chatHistory.length - 1] = { role: 'assistant', content: r.reply };
  } catch (err) {
    chatHistory[chatHistory.length - 1] = { role: 'sys', content: '⚠️ ' + (err.message || 'تعذّر الحصول على الرد.') };
  } finally {
    chatBusy = false;
    renderChat();
    const btn = document.getElementById('chatSend');
    if (btn) btn.disabled = false;
    const box = document.getElementById('chatMsgs');
    if (box) box.scrollTop = box.scrollHeight;
  }
}

/* ---------- تقدمي وتحليل نقاط الضعف ---------- */

async function viewProgress() {
  const app = $('#app');
  const d = await api('/api/me/insights');
  me.status = d.status;
  renderChrome();

  const prog = d.progress || [];
  const qz = d.quizzes || {};
  const weak = d.weak || [];

  app.innerHTML = `
    <a class="btn btn-ghost btn-sm" href="#/">→ الرئيسية</a>
    <section class="hero" style="text-align:right;margin-top:14px">
      <h1>📈 تقدمي</h1>
      <p>نسبة إكمالك لكل مادة، وأقوى وأضعف النقاط في الاختبارات.</p>
    </section>

    <div class="stats" style="margin-bottom:22px">
      <div class="stat"><div class="n">${qz.attempts || 0}</div><div class="l">محاولة اختبار</div></div>
      <div class="stat"><div class="n">${qz.avgPercent === null || qz.avgPercent === undefined ? '—' : qz.avgPercent + '%'}</div><div class="l">متوسط النتائج</div></div>
      <div class="stat"><div class="n">${qz.bestPercent === null || qz.bestPercent === undefined ? '—' : qz.bestPercent + '%'}</div><div class="l">أفضل نتيجة</div></div>
    </div>

    <div class="section-title"><h2>نسبة الإكمال حسب المادة</h2></div>
    ${
      prog.length
        ? `<div class="card">${prog
            .map(
              (p) => `
        <a class="prog-row" href="#/subject/${p.id}" style="text-decoration:none;color:inherit">
          <span class="prog-icon">${esc(p.icon || '📘')}</span>
          <span class="prog-main">
            <span class="prog-top"><b>${esc(p.name)}</b><span class="muted">${p.done} / ${p.total} درس</span></span>
            <span class="progress"><span class="progress-fill" style="width:${p.percent}%;--c:${esc(p.color || '#4f46e5')}"></span></span>
          </span>
          <span class="prog-pct">${p.percent}%</span>
        </a>`
            )
            .join('')}</div>`
        : '<div class="card empty">لا توجد مواد منشورة بعد.</div>'
    }

    <div class="section-title"><h2>🔎 نقاط تحتاج مراجعة</h2><span class="muted">أكثر الأسئلة التي أخطأت فيها</span></div>
    ${
      weak.length
        ? `<div class="grid">${weak
            .map(
              (w) => `
        <article class="card weak-card">
          <div class="weak-head">
            <span class="badge soon">أخطأت ${w.wrongs} من ${w.seen}</span>
            <span class="muted">${esc(w.quizTitle || '')}</span>
          </div>
          <p class="weak-q">${esc(w.text)}</p>
          ${w.explanation ? `<p class="q-expl">💡 ${esc(w.explanation)}</p>` : ''}
          <a class="btn btn-ghost btn-sm" href="#/quiz/${w.quizId}">إعادة الاختبار</a>
        </article>`
            )
            .join('')}</div>`
        : '<div class="card empty">ما عندك أخطاء مسجّلة — حلّ اختبارًا وسنحدّد لك نقاط الضعف تلقائيًا.</div>'
    }

    ${
      (d.recent || []).length
        ? `<div class="section-title"><h2>آخر المحاولات</h2></div>
           <div class="table-wrap"><table>
             <thead><tr><th>الاختبار</th><th>النتيجة</th><th>الحالة</th><th>التاريخ</th></tr></thead>
             <tbody>${d.recent
               .map(
                 (a) => `<tr><td>${esc(a.quizTitle)}</td><td><b>${a.percent}%</b></td>
                   <td>${a.passed ? '<span class="badge ok">ناجح</span>' : '<span class="badge soon">لم تنجح</span>'}</td>
                   <td>${fmtDate(a.finishedAt)}</td></tr>`
               )
               .join('')}</tbody>
           </table></div>`
        : ''
    }
  `;
  window.scrollTo({ top: 0 });
}

/* ---------- البحث الداخلي ---------- */

async function viewSearch(q) {
  const app = $('#app');
  const query = String(q || '').trim();
  const d = query.length >= 2 ? await api('/api/search?q=' + encodeURIComponent(query)) : { lessons: [], quizzes: [], subjects: [], q: query };
  me.status = d.status || me.status;
  renderChrome();

  const CAT_LABEL = QUIZ_CAT_LABEL;
  app.innerHTML = `
    <a class="btn btn-ghost btn-sm" href="#/">→ الرئيسية</a>
    <section class="hero" style="text-align:right;margin-top:14px">
      <h1>🔍 بحث</h1>
      <p>ابحث في عناوين الدروس ومحتواها والاختبارات.</p>
    </section>
    <form id="searchForm" class="search-row" style="margin-bottom:20px">
      <input id="searchInput" type="search" placeholder="اكتب كلمة… مثل: التبرير، المول، المعادلات" value="${esc(query)}" autocomplete="off" />
      <button class="btn btn-primary" type="submit">بحث</button>
    </form>
    ${
      query.length < 2
        ? '<div class="card empty">اكتب حرفين على الأقل لبدء البحث.</div>'
        : `${
            d.subjects.length
              ? `<div class="section-title"><h2>المواد</h2></div><div class="chips">${d.subjects
                  .map((s) => `<a class="chip" href="#/subject/${s.id}">${esc(s.icon || '📘')} ${esc(s.name)}</a>`)
                  .join('')}</div>`
              : ''
          }
          <div class="section-title"><h2>الدروس</h2><span class="muted">${d.lessons.length} نتيجة</span></div>
          ${
            d.lessons.length
              ? `<div class="lessons-list">${d.lessons
                  .map(
                    (l) => `<a class="lesson-row ${l.locked ? 'locked' : ''}" href="${l.locked ? '#/' : '#/lesson/' + l.id}" ${l.locked ? 'data-locked="1"' : ''}>
                      <span class="lesson-state">${l.locked ? '🔒' : '📖'}</span>
                      <span class="lesson-title">${esc(l.title)}</span>
                      <span class="lesson-tags"><span class="badge free">${esc(l.subject_icon || '')} ${esc(l.subject_name)}</span></span>
                    </a>`
                  )
                  .join('')}</div>`
              : '<div class="card empty">لا توجد دروس مطابقة.</div>'
          }
          <div class="section-title"><h2>الاختبارات</h2><span class="muted">${d.quizzes.length} نتيجة</span></div>
          ${
            d.quizzes.length
              ? `<div class="subjects-grid">${d.quizzes.map(quizCard).join('')}</div>`
              : '<div class="card empty">لا توجد اختبارات مطابقة.</div>'
          }`
    }`;

  const form = $('#searchForm');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('#searchInput').value.trim();
      if (v.length < 2) return toast('اكتب حرفين على الأقل.');
      location.hash = '#/search/' + encodeURIComponent(v);
    });
  }
  window.scrollTo({ top: 0 });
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
    else if (view === 'quizzes') await viewQuizzes(arg || '');
    else if (view === 'results') await viewResults();
    else if (view === 'assistant') await viewAssistant(arg || null);
    else if (view === 'progress') await viewProgress();
    else if (view === 'search') await viewSearch(arg ? decodeURIComponent(arg) : '');
    else if (view === 'quiz' && arg) await viewQuiz(arg);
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

  const retry = t.closest('[data-retry]');
  if (retry) {
    e.preventDefault();
    viewQuiz(retry.dataset.retry);
    return;
  }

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
