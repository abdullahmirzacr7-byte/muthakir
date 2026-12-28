'use strict';

/* ============================================================
   مُذاكِر — لوحة الطالب (SPA صغير بمسارات hash)
   #/            الرئيسية (حالة الاشتراك + المواد)
   #/subject/:id المادة (الوحدات والدروس)
   #/lesson/:id  الدرس
   #/quizzes     الاختبارات
   #/quiz/:id    اختبار
   #/results     نتائجي
   #/progress    تقدمي
   #/materials   أوراق العمل · الملفات · المشاريع
   #/search      البحث
   #/assistant   المساعد الذكي
   ============================================================ */

const $ = (s) => document.querySelector(s);

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* أيقونة من مكتبة SVG في app.html */
const icon = (name, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

const fmtDate = (iso) => {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { year: 'numeric', month: 'long', day: 'numeric' }).format(new Date(iso));
  } catch {
    return String(iso).slice(0, 10);
  }
};

const fmtDay = (d) => {
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
  } catch {
    return '';
  }
};

const fmtSize = (n) => {
  const b = Number(n) || 0;
  if (b < 1024) return `${b} بايت`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} كيلوبايت`;
  return `${(b / 1024 / 1024).toFixed(1)} ميجابايت`;
};

const readMinutes = (text) => Math.max(1, Math.round(String(text || '').length / 900));
const minsLabel = (n) => (n === 1 ? 'دقيقة واحدة للقراءة' : n <= 10 ? `${n} دقائق للقراءة` : `${n} دقيقة للقراءة`);

/* عزل اتجاه الأرقام المختلطة بالعربية (3% لا تُقلب إلى %3) */
const num = (v) => `<bdi dir="ltr">${v}</bdi>`;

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
  if (st.isAdmin) return { cls: 'admin', text: 'مدير — وصول كامل' };
  if (st.access === 'full') return { cls: 'pro', text: st.daysLeft ? `مميز — متبقٍ ${st.daysLeft} يوم` : 'مميز — دائم' };
  if (st.access === 'trial') return { cls: 'free', text: `تجربة مجانية — متبقٍ ${st.daysLeft} يوم` };
  // نفرّق بين انتهاء التجربة المجانية وانتهاء الاشتراك المدفوع (تقرير التدقيق 011)
  return { cls: 'soon', text: st.subscriptionExpired ? 'الاشتراك منتهٍ — بحاجة لتجديد' : 'انتهت التجربة — بحاجة لتفعيل' };
}

function renderChrome() {
  if (!me) return;
  $('#chipName').textContent = me.name;
  $('#chipAvatar').textContent = (me.name || '؟').trim()[0] || '؟';
  const si = statusInfo(me.status);
  const pill = $('#planPill');
  pill.className = 'pill ' + si.cls;
  pill.textContent = si.text;
  pill.title = si.text;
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
    body += `<div class="lockline">${icon('lock')} هذا العنصر متاح للمشتركين المميّزين.</div>`;
  } else {
    if (m.kind === 'project' && m.steps) {
      body += `<div class="steps">${renderContent(m.steps)}</div>`;
    }
    const actions = [];
    if (m.fileId) actions.push(`<a class="btn btn-primary btn-sm" href="/api/files/${m.fileId}" target="_blank" rel="noopener">⬇️ تحميل ${esc(m.fileName || 'الملف')}${m.fileSize ? ` (${fmtSize(m.fileSize)})` : ''}</a>`);
    if (m.url) actions.push(`<a class="btn btn-ghost btn-sm" href="${esc(m.url)}" target="_blank" rel="noopener">فتح الرابط</a>`);
    if (actions.length) body += `<div class="card-foot">${actions.join('')}</div>`;
  }

  return `
    <article class="card mat-card">
      <div class="mat-head">
        <span class="mat-icon">${KIND_ICON[m.kind] || '📄'}</span>
        <div>
          <h3>${esc(m.title)}</h3>
          <span class="mat-kind">${KIND_LABEL[m.kind] || m.kind}${m.isPro ? ' · مميز' : ''}</span>
        </div>
      </div>
      ${body}
    </article>`;
}

/* ---------- تفعيل الرمز (نافذة) ---------- */

function openRedeem() {
  $('#modalTitle').textContent = 'تفعيل رمز الاشتراك';
  $('#modalBody').innerHTML = `
    <p class="muted" style="margin-bottom:14px;font-size:.88rem">أدخل رمز التفعيل الذي حصلت عليه (يبدأ بـ MZK-).</p>
    <form id="redeemForm">
      <div class="field">
        <label for="redeemCode">رمز التفعيل</label>
        <input id="redeemCode" name="code" placeholder="MZK-XXXX-XXXX-XXXX" autocomplete="off" required dir="ltr" style="text-align:center;letter-spacing:2px;font-weight:600" />
      </div>
      <div class="alert error hidden" id="redeemMsg"></div>
      <button class="btn btn-primary btn-block" type="submit">تفعيل</button>
    </form>
    <p class="muted" style="margin-top:12px;font-size:.85rem">لا تملك رمزًا؟ تواصل واتساب للحصول عليه — <a href="/pricing">الخطط والأسعار</a></p>`;
  $('#modalBack').classList.remove('hidden');
  setTimeout(() => $('#redeemCode')?.focus(), 60);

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

/* ---------- تغيير الصف الدراسي من إعدادات الطالب ---------- */

async function openGradeModal() {
  let stages = [];
  try { stages = (await api('/api/catalog')).stages || []; } catch {}
  $('#modalTitle').textContent = 'صفّي الدراسي';
  $('#modalBody').innerHTML = `
    <p class="muted" style="margin-bottom:14px;font-size:.88rem">اختر صفك ليُعرض محتواه افتراضيًا في كل الأقسام. يمكنك دائمًا تصفّح «كل المراحل» من الرئيسية.</p>
    <form id="gradeForm">
      <div class="field">
        <label for="gradeSelect">الصف الدراسي</label>
        <select id="gradeSelect">
          <option value="">— بدون صف (عرض كل الصفوف) —</option>
          ${stages.map((s) => `<option value="${esc(s.name)}" ${me.grade === s.name ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
        </select>
      </div>
      <button class="btn btn-primary btn-block" type="submit">حفظ</button>
    </form>`;
  $('#modalBack').classList.remove('hidden');
  setTimeout(() => $('#gradeSelect')?.focus(), 60);

  $('#gradeForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const r = await api('/api/users/me/grade', { method: 'PATCH', body: { grade: $('#gradeSelect').value } });
      me = { ...me, ...r.user };
      // مزامنة فلتر العرض مع الصف الجديد
      stageFilter = me.grade || '';
      localStorage.setItem(LS_STAGE, stageFilter);
      closeModal();
      toast(me.grade ? `تم تحديد صفك: ${me.grade} ✓` : 'تم إلغاء تحديد الصف — ستشاهد كل الصفوف.');
      route();
    } catch (err) {
      toast(err.message);
    }
  });
}

/* ---------- حسابي: تغيير كلمة المرور من إعدادات الطالب ---------- */

function openAccountModal() {
  $('#modalTitle').textContent = 'حسابي';
  $('#modalBody').innerHTML = `
    <div style="margin-bottom:14px">
      <p style="margin:0 0 4px"><b>${esc(me.name)}</b></p>
      <p class="muted" style="margin:0;font-size:.88rem" dir="ltr">${esc(me.email)}</p>
      <p class="muted" style="margin:6px 0 0;font-size:.85rem">الصف: ${esc(me.grade || 'غير محدد')} · الخطة: ${me.plan === 'pro' ? 'مميّزة' : 'مجانية'}</p>
    </div>
    <form id="pwForm">
      <div class="field">
        <label for="pwCurrent">كلمة المرور الحالية</label>
        <input id="pwCurrent" type="password" autocomplete="current-password" required />
      </div>
      <div class="field">
        <label for="pwNew">كلمة المرور الجديدة (8 أحرف على الأقل مع أرقام)</label>
        <input id="pwNew" type="password" autocomplete="new-password" required minlength="8" />
      </div>
      <div class="field">
        <label for="pwConfirm">تأكيد كلمة المرور الجديدة</label>
        <input id="pwConfirm" type="password" autocomplete="new-password" required minlength="8" />
      </div>
      <div class="alert error hidden" id="pwMsg"></div>
      <button class="btn btn-primary btn-block" type="submit">تغيير كلمة المرور</button>
    </form>`;
  $('#modalBack').classList.remove('hidden');
  setTimeout(() => $('#pwCurrent')?.focus(), 60);

  $('#pwForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#pwMsg');
    msg.classList.add('hidden');
    const cur = $('#pwCurrent').value;
    const nw = $('#pwNew').value;
    if (nw !== $('#pwConfirm').value) {
      msg.textContent = 'كلمتا المرور الجديدتان غير متطابقتين.';
      msg.classList.remove('hidden');
      return;
    }
    const btn = e.submitter || e.target.querySelector('button[type=submit]');
    if (btn) btn.disabled = true;
    try {
      await api('/api/auth/password', { method: 'POST', body: { currentPassword: cur, newPassword: nw } });
      closeModal();
      toast('تم تغيير كلمة المرور ✓ استخدمها في دخولك القادم.');
    } catch (err) {
      msg.textContent = err.message;
      msg.classList.remove('hidden');
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

let toastTimer = null;
function toast(text) {
  let t = document.getElementById('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    t.className = 'toast';
    t.setAttribute('role', 'status');
    document.body.appendChild(t);
  }
  t.textContent = text;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

/* ---------- عرض الصفحات ---------- */

function bannerHtml(st) {
  if (!st) return '';
  if (st.access === 'expired') {
    // رسالة مغايرة لمن انتهى اشتراكه المدفوع (لا يصح قول له «فترتك المجانية» — تقرير التدقيق 011)
    if (st.subscriptionExpired) {
      return `
        <div class="banner warn">
          <div>
            <strong>${icon('clock')}انتهى اشتراكك المميّز</strong>
            <span>انتهت صلاحية اشتراكك المدفوع. جدّده برمز تفعيل جديد لمتابعة كل المحتوى.</span>
          </div>
          <button class="btn btn-primary btn-sm" data-action="redeem">تجديد برمز</button>
          <a class="btn btn-ghost btn-sm" href="/pricing">كيف أحصل على رمز؟</a>
        </div>`;
    }
    return `
      <div class="banner warn">
        <div>
          <strong>${icon('clock')}انتهت فترتك المجانية</strong>
          <span>يمكنك قراءة الدروس المجانية فقط. فعّل رمز الاشتراك لمتابعة كل المحتوى.</span>
        </div>
        <button class="btn btn-primary btn-sm" data-action="redeem">تفعيل رمز</button>
        <a class="btn btn-ghost btn-sm" href="/pricing">كيف أحصل على رمز؟</a>
      </div>`;
  }
  if (st.access === 'trial') {
    const soon = st.daysLeft !== null && st.daysLeft !== undefined && st.daysLeft <= 2;
    return `
      <div class="banner ${soon ? 'warn' : 'info'}">
        <div>
          <strong>${icon('clock')}${soon ? 'تجربتك المجانية تنتهي قريبًا' : 'فترتك المجانية فعّالة'}</strong>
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
        <strong>${icon('check')}${soon ? 'اشتراكك ينتهي قريبًا' : 'اشتراكك المميّز فعّال'}</strong>
        <span>${st.daysLeft ? `متبقٍ <b>${st.daysLeft}</b> يومًا${st.expiresAt ? ` — حتى ${fmtDate(st.expiresAt)}` : ''}` : 'وصول كامل دائم'}.</span>
      </div>
      <button class="btn btn-ghost btn-sm" data-action="redeem">تمديد برمز</button>
    </div>`;
}

// فلتر الصف/المرحلة: يُهيأ من localStorage (أو صف الحساب) و يُحفظ عند التغيير — تقريرا التدقيق 002 و001
const LS_STAGE = 'muthakir.stageFilter';
const LS_QUIZ_SUBJECT = 'muthakir.quizSubject';
const LS_MAT_SUBJECT = 'muthakir.matSubject';
let stageFilter = ''; // '' = «الكل»، أو اسم صف من الكتالوج

// باراميترات الفلتر للطلبات: صف صريح، أو ?all=1 لعرض كل الصفوف
function filterQs(extra = '') {
  const parts = [];
  if (stageFilter) parts.push(`stage=${encodeURIComponent(stageFilter)}`);
  else parts.push('all=1');
  if (extra) parts.push(extra);
  return parts.length ? `?${parts.join('&')}` : '';
}

async function viewHome() {
  const app = $('#app');
  const qs = filterQs();
  const [overview, subj, insights] = await Promise.all([
    api('/api/overview' + qs),
    api('/api/subjects' + qs),
    api('/api/me/insights' + qs).catch(() => null),
  ]);
  me.status = overview.status;
  renderChrome();

  const { stats } = overview;
  const donePct = stats.lessons ? Math.min(100, Math.round((stats.done / stats.lessons) * 100)) : 0;
  const attempts = insights?.quizzes?.attempts || 0;
  const avg = insights?.quizzes?.avgPercent;
  const first = (me.name || '').trim().split(/\s+/)[0] || '';

  // «أكمل من حيث توقفت»: أول مادة بدأت ولم تكتمل
  const prog = (insights?.progress || []).filter((p) => p.total > 0);
  const started = prog.find((p) => p.done > 0 && p.done < p.total) || null;

  app.innerHTML = `
    <section class="page-head">
      <div class="ph-main">
        <span class="kicker">${fmtDay(new Date())}</span>
        <h1>أهلًا${first ? `، ${esc(first)}` : ''}</h1>
        <p>جاهز للمذاكرة؟ اختر مادة وابدأ من أول درس، أو تابع من حيث توقفت.</p>
      </div>
      <div class="page-head-actions">
        ${
          started
            ? `<a class="btn btn-primary" href="#/subject/${started.id}">${icon('arrow')}أكمل ${esc(started.name)}</a>`
            : // زر تمرير حقيقي لقسم المواد بدل الهاش غير المعروف في التوجيه (تقرير التدقيق — المشكلة 1 بواجهة المستخدم)
              `<button class="btn btn-primary" type="button" data-scroll="subjects">${icon('book')}اختر مادة</button>`
        }
        <a class="btn btn-ghost" href="#/progress">${icon('trend')}تقدّمي</a>
        <button class="btn btn-ghost" type="button" data-action="grade" title="تغيير صفّي الدراسي">${icon('settings')}الصف: ${esc(me.grade || 'غير محدد')}</button>
      </div>
    </section>

    ${bannerHtml(overview.status)}

    <div class="stats">
      <div class="stat${stats.done > 0 ? ' primary' : ''}">
        <div class="n" data-count="${stats.done}">0</div>
        <div class="l">دروس أكملتها من ${stats.lessons}</div>
        <div class="spark"><i data-w="${donePct}"></i></div>
      </div>
      <div class="stat">
        <div class="n" data-count="${stats.lessons}">0</div>
        <div class="l">دروس منشورة</div>
      </div>
      <div class="stat">
        <div class="n" data-count="${stats.subjects}">0</div>
        <div class="l">مادة متاحة</div>
      </div>
      <div class="stat">
        <div class="n" data-count="${attempts}">0</div>
        <div class="l">محاولة اختبار${avg === null || avg === undefined ? '' : ` · متوسط ${num(Math.round(avg) + '%')}`}</div>
      </div>
    </div>

    <div class="section-title" id="subjects">
      <h2>المواد الدراسية</h2>
      <span>${subj.subjects.length} مادة${started ? '' : ' · اختر واحدة للبدء'}</span>
    </div>

    ${
      (subj.stages || []).length > 1
        ? `<div class="chips">${['', ...subj.stages]
            .map((st) => `<button type="button" class="chip ${st === stageFilter ? 'active' : ''}" data-stage="${esc(st)}" aria-pressed="${st === stageFilter}">${st ? esc(st) : 'كل المراحل'}</button>`)
            .join('')}</div>`
        : ''
    }

    ${
      subj.subjects.length
        ? `<div class="subjects-grid" data-stagger>${subj.subjects
            .map(
              (s) => `
          <a class="card subj-card" href="#/subject/${s.id}" style="--c:${esc(s.color || '#0e6b50')}">
            <div class="subj-top">
              <span class="subj-icon">${esc(s.icon || '📘')}</span>
              ${s.stage ? `<span class="subj-stage">${esc(s.stage)}</span>` : ''}
            </div>
            <h3>${esc(s.name)}</h3>
            ${s.description ? `<p>${esc(s.description)}</p>` : ''}
            <div class="subj-foot">
              <span class="subj-meta">${s.unitsCount} وحدة · ${s.lessonsCount} درس</span>
              <span class="subj-go">${icon('arrow')}</span>
            </div>
          </a>`
            )
            .join('')}</div>`
        : `<div class="card empty"><div class="empty-ic">${icon('inbox')}</div><strong>لا توجد مواد منشورة بعد</strong><p>المدير يضيفها من لوحة التحكم قريبًا.</p></div>`
    }
  `;
}

async function viewSubject(id) {
  const app = $('#app');
  const data = await api(`/api/subjects/${id}`);
  me.status = data.status;
  renderChrome();
  const s = data.subject;

  let total = 0;
  let done = 0;
  data.units.forEach((u) => u.lessons.forEach((l) => { total += 1; if (l.done) done += 1; }));
  const pct = total ? Math.round((done / total) * 100) : 0;

  app.innerHTML = `
    <nav class="crumbs" aria-label="مسار التنقل">
      <a href="#/">${icon('home')}الرئيسية</a><span class="sep">/</span>
      <span>${esc(s.name)}</span>
    </nav>

    <section class="page-head" style="--c:${esc(s.color || '#0e6b50')}">
      <div class="ph-main">
        <span class="kicker">${esc(s.stage || 'مادة دراسية')}</span>
        <h1><span class="ph-icon">${esc(s.icon || '📘')}</span>${esc(s.name)}</h1>
        <p>${esc(s.description || '')}</p>
      </div>
      <div class="page-head-actions">
        <a class="btn btn-ghost" href="#/quizzes">${icon('quiz')}كل الاختبارات</a>
      </div>
    </section>

    ${data.status.access === 'expired' ? bannerHtml(data.status) : ''}

    ${
      total
        ? `<div class="subject-progress">
            <span class="sp-label">تقدّمك في المادة</span>
            <span class="bar"><i data-w="${pct}" style="--c:${esc(s.color || '#0e6b50')};background:var(--c)"></i></span>
            <span class="sp-num">${num(done)} من ${num(total)} درس · ${num(pct + '%')}</span>
          </div>`
        : ''
    }

    ${
      data.units.length
        ? data.units
            .map(
              (u) => `
        <section class="unit">
          <div class="unit-head">
            <h2>${esc(u.title)}</h2>
            <span class="unit-meta">${u.lessons.length} ${u.lessons.length === 1 ? 'درس' : 'دروس'}</span>
          </div>
          ${u.description ? `<p class="unit-desc">${esc(u.description)}</p>` : ''}
          <div class="lessons-list">
            ${u.lessons
              .map(
                (l, i) => `
              <a class="lesson-row ${l.done ? 'done' : ''} ${l.locked ? 'locked' : ''}" href="${l.locked ? '#' : '#/lesson/' + l.id}"
                 ${l.locked ? 'data-locked="1" aria-disabled="true"' : ''}>
                <span class="lesson-num">${i + 1}</span>
                <span class="lesson-main">
                  <span class="lesson-title">${esc(l.title)}</span>
                  ${
                    l.isFree || l.hasVideo
                      ? `<span class="lesson-tags">
                          ${l.isFree ? '<span class="badge free">مجاني</span>' : ''}
                          ${l.hasVideo ? '<span class="badge soon">فيديو</span>' : ''}
                        </span>`
                      : ''
                  }
                </span>
                <span class="lesson-state">${l.locked ? icon('lock') : l.done ? icon('check') : icon('arrow')}</span>
              </a>`
              )
              .join('')}
          </div>
        </section>`
            )
            .join('')
        : `<div class="card empty"><div class="empty-ic">${icon('book')}</div><strong>لا توجد وحدات بعد</strong><p>سيُضاف محتوى هذه المادة قريبًا.</p></div>`
    }
  `;
}

function completeBtn(l, small) {
  return `<button class="btn ${small ? (l.done ? 'btn-ghost btn-sm' : 'btn-soft btn-sm') : l.done ? 'btn-ghost' : 'btn-primary'}" data-action="complete" data-id="${l.id}" data-done="${l.done ? '1' : ''}">
    ${l.done ? (small ? 'إلغاء الإكمال' : 'إلغاء علامة الإكمال') : (small ? 'أتممت الدرس' : 'أتممت الدرس ✓')}
  </button>`;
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
        <div class="card paywall">
          <div class="big-ic">${icon('lock')}</div>
          <h2>هذا الدرس للمشتركين</h2>
          <p>${err.data.status?.subscriptionExpired
            ? 'انتهى اشتراكك المميّز. جدّده برمز الاشتراك لمتابعة الدراسة.'
            : 'انتهت فترتك المجانية. فعّل رمز الاشتراك لمتابعة الدراسة.'}</p>
          <button class="btn btn-primary" data-action="redeem">تفعيل رمز الاشتراك</button>
          <p class="muted" style="margin-top:10px;font-size:.88rem">لا تملك رمزًا؟ <a href="/pricing">صفحة الخطط والأسعار (واتساب)</a></p>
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

  const mins = readMinutes(l.content);

  app.innerHTML = `
    <nav class="crumbs" aria-label="مسار التنقل">
      <a href="#/">${icon('home')}الرئيسية</a><span class="sep">/</span>
      <a href="#/subject/${l.subjectId}">${esc(l.subjectName)}</a><span class="sep">/</span>
      <span>${esc(l.unitTitle)}</span>
    </nav>

    <article class="card lesson-card">
      <div class="lesson-head">
        <h1>${esc(l.title)}</h1>
        <div class="lh-actions">
          ${l.isFree ? '<span class="badge free">مجاني</span>' : ''}
          ${l.done ? `<span class="badge ok">${icon('check')}مكتمل</span>` : ''}
          ${completeBtn(l, true)}
        </div>
      </div>
      <div class="lesson-meta">
        <span>${icon('clock')}${minsLabel(mins)}</span>
        ${l.isFree ? `<span class="dot"></span><span>متاح للجميع</span>` : ''}
        ${lessonQuizzes.length ? `<span class="dot"></span><span>${lessonQuizzes.length} اختبار على الدرس</span>` : ''}
      </div>
      ${videoBlock(l.videoUrl)}
      <div class="lesson-content">${renderContent(l.content, { title: l.title })}</div>
    </article>

    ${
      lessonQuizzes.length
        ? `<div class="section-title"><h2>اختبار الدرس</h2><span>${lessonQuizzes.length}</span></div>
           <div class="quiz-grid" data-stagger>${lessonQuizzes.map(quizCard).join('')}</div>`
        : ''
    }

    ${
      data.materials.length
        ? `<div class="section-title"><h2>مواد الدرس</h2><span>${data.materials.length}</span></div>
           <div class="grid" data-stagger>${data.materials.map(materialCard).join('')}</div>`
        : ''
    }

    <div class="pager">
      ${
        data.prev
          ? `<a class="prev" href="#/lesson/${data.prev.id}"><span class="dir">${icon('back')}الدرس السابق</span><b>${esc(data.prev.title)}</b></a>`
          : '<span class="ph"></span>'
      }
      ${
        data.next
          ? `<a class="next" href="#/lesson/${data.next.id}"><span class="dir">الدرس التالي${icon('arrow')}</span><b>${esc(data.next.title)}</b></a>`
          : '<span class="ph"></span>'
      }
    </div>

    <div class="lesson-foot">
      <div class="row" style="gap:8px">
        ${completeBtn(l, false)}
        <a class="btn btn-ghost" href="#/assistant/${l.id}">${icon('spark')}اسأل المساعد عن الدرس</a>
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

// فلتر المادة المختار في صفحتَي الاختبارات وأوراق العمل (يُحفظ في localStorage)
let quizSubjectFilter = localStorage.getItem(LS_QUIZ_SUBJECT) || '';
let matSubjectFilter = localStorage.getItem(LS_MAT_SUBJECT) || '';

function subjectSelectHtml(subjects, selected, id) {
  if (!subjects || subjects.length < 2) return '';
  return `
    <select id="${id}" class="chip" aria-label="فلتر المادة" style="cursor:pointer">
      <option value="">كل المواد</option>
      ${subjects
        .map((s) => `<option value="${s.id}" ${String(selected) === String(s.id) ? 'selected' : ''}>${esc(s.stage ? `${s.stage} · ` : '')}${esc(s.name)}</option>`)
        .join('')}
    </select>`;
}

async function viewMaterials(kind) {
  const app = $('#app');
  const params = new URLSearchParams();
  if (kind) params.set('kind', kind);
  if (matSubjectFilter) params.set('subject_id', matSubjectFilter);
  const [data, subjData] = await Promise.all([
    api('/api/materials' + (params.toString() ? `?${params}` : '')),
    api('/api/subjects?all=1').catch(() => ({ subjects: [] })),
  ]);
  me.status = data.status;
  renderChrome();

  app.innerHTML = `
    <section class="page-head">
      <div class="ph-main">
        <span class="kicker">مكتبة الملفات</span>
        <h1>${icon('layers')}أوراق العمل والمشاريع</h1>
        <p>ملفات وروابط ومشاريع تعليمية جاهزة للاستفادة منها.</p>
      </div>
    </section>
    ${data.status.access === 'expired' ? bannerHtml(data.status) : ''}
    <div class="chips">
      ${MAT_FILTERS.map((f) => `<a class="chip ${f.k === kind ? 'active' : ''}" href="#/materials${f.k ? '/' + f.k : ''}">${f.label}</a>`).join('')}
      ${subjectSelectHtml(subjData.subjects, matSubjectFilter, 'matSubjectFilter')}
    </div>
    ${
      data.materials.length
        ? `<div class="grid" data-stagger>${data.materials.map(materialCard).join('')}</div>`
        : `<div class="card empty"><div class="empty-ic">${icon('inbox')}</div><strong>لا توجد عناصر في هذا التصنيف</strong><p>جرّب تصنيفًا آخر من الأعلى.</p></div>`
    }
  `;

  const sel = document.getElementById('matSubjectFilter');
  if (sel)
    sel.addEventListener('change', () => {
      matSubjectFilter = sel.value;
      if (matSubjectFilter) localStorage.setItem(LS_MAT_SUBJECT, matSubjectFilter);
      else localStorage.removeItem(LS_MAT_SUBJECT);
      viewMaterials(kind).then(() => { if (window.Motion) window.Motion.afterRender($('#app')); });
    });
}

/* ---------- الاختبارات التدريبية ---------- */

let quizState = null;
let quizTimer = null;

const QUIZ_CATS = [
  { k: '', label: 'الكل' },
  { k: 'monthly', label: 'شهري' },
  { k: 'final', label: 'نهائي' },
  { k: 'review', label: 'نماذج مراجعة' },
  { k: 'practice', label: 'تدريب' },
];
const QUIZ_CAT_LABEL = { practice: 'تدريب', monthly: 'شهري', final: 'نهائي', review: 'نموذج مراجعة' };
const QUIZ_CAT_ICON = { practice: '📚', monthly: '🗓️', final: '🎓', review: '📝' };
const QUIZ_CAT_COLOR = { practice: '#0e6b50', monthly: '#22509e', final: '#6d28d9', review: '#8a5a12' };

function quizCard(q) {
  const cat = q.category || 'practice';
  return `
  <a class="card subj-card ${q.locked ? 'locked' : ''}" href="#/quiz/${q.id}" ${q.locked ? 'data-locked="1"' : ''} style="--c:${QUIZ_CAT_COLOR[cat] || '#0e6b50'}">
    <div class="subj-top">
      <span class="subj-icon">${QUIZ_CAT_ICON[cat] || '📚'}</span>
      <span class="subj-stage">${esc(QUIZ_CAT_LABEL[cat] || 'تدريب')}${q.subjectName ? ` · ${esc(q.subjectName)}` : ''}</span>
    </div>
    <h3>${esc(q.title)}</h3>
    ${q.description ? `<p>${esc(q.description)}</p>` : ''}
    <div class="subj-foot">
      <span class="subj-meta">${q.questionsCount} سؤال${q.timeLimitMin ? ` · ${q.timeLimitMin} دقيقة` : ''}${q.myAttempts ? ` · أفضل ${num(Math.round(q.bestPercent) + '%')}` : ''}${q.isPro ? ' · مميز' : ''}</span>
      <span class="subj-go">${icon('arrow')}</span>
    </div>
  </a>`;
}

async function viewQuizzes(cat) {
  const app = $('#app');
  const active = cat || '';
  const params = new URLSearchParams();
  if (active) params.set('category', active);
  if (quizSubjectFilter) params.set('subject_id', quizSubjectFilter);
  const [data, subjData] = await Promise.all([
    api('/api/quizzes' + (params.toString() ? `?${params}` : '')),
    api('/api/subjects?all=1').catch(() => ({ subjects: [] })),
  ]);
  me.status = data.status;
  renderChrome();
  app.innerHTML = `
    <section class="page-head">
      <div class="ph-main">
        <span class="kicker">بنك الاختبارات</span>
        <h1>${icon('quiz')}الاختبارات</h1>
        <p>اختبارات شهرية ونهائية ونماذج مراجعة — تعرف نتيجتك والشرح فورًا بعد التسليم.</p>
      </div>
      <div class="page-head-actions">
        <a class="btn btn-ghost" href="#/results">${icon('chart')}نتائجي</a>
      </div>
    </section>
    ${data.status.access === 'expired' ? bannerHtml(data.status) : ''}
    <div class="chips">
      ${QUIZ_CATS.map((c) => `<a class="chip ${c.k === active ? 'active' : ''}" href="#/quizzes${c.k ? '/' + c.k : ''}">${c.label}</a>`).join('')}
      ${subjectSelectHtml(subjData.subjects, quizSubjectFilter, 'quizSubjectFilter')}
    </div>
    ${
      data.quizzes.length
        ? `<div class="quiz-grid" data-stagger>${data.quizzes.map(quizCard).join('')}</div>`
        : `<div class="card empty"><div class="empty-ic">${icon('quiz')}</div><strong>لا توجد اختبارات في هذا التصنيف</strong><p>اختر تصنيفًا آخر من الأعلى.</p></div>`
    }`;

  const sel = document.getElementById('quizSubjectFilter');
  if (sel)
    sel.addEventListener('change', () => {
      quizSubjectFilter = sel.value;
      if (quizSubjectFilter) localStorage.setItem(LS_QUIZ_SUBJECT, quizSubjectFilter);
      else localStorage.removeItem(LS_QUIZ_SUBJECT);
      viewQuizzes(active).then(() => { if (window.Motion) window.Motion.afterRender($('#app')); });
    });
  window.scrollTo({ top: 0 });
}

function paywallPage(msg) {
  return `
    <div class="card paywall">
      <div class="big-ic">${icon('lock')}</div>
      <h2>${esc(msg)}</h2>
      <p>هذا المحتوى متاح للمشتركين المميزين. فعّل رمز الاشتراك للمتابعة.</p>
      <button class="btn btn-primary" data-action="redeem">تفعيل رمز الاشتراك</button>
      <p class="muted" style="margin-top:10px;font-size:.88rem">لا تملك رمزًا؟ <a href="/pricing">الخطط والأسعار — تواصل واتساب للحصول على رمز</a></p>
    </div>`;
}

function updateQuizProgress() {
  if (!quizState) return;
  const total = quizState.questions.length;
  const answered = quizState.questions.filter((q) => {
    const v = quizState.answers[q.id];
    return v !== undefined && String(v).trim() !== '';
  }).length;
  const el = document.getElementById('quizAnswered');
  const fill = document.getElementById('quizBarFill');
  if (el) el.textContent = String(answered);
  if (fill) fill.style.width = (total ? (answered / total) * 100 : 0) + '%';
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
  // بداية المحاولة الفعلية: تُسجَّل عند فتح الاختبار وتُرسل مع التسليم (started_at في quiz_attempts)
  quizState = { quiz: q, questions, answers: {}, startedAt: new Date().toISOString() };
  const cat = q.category || 'practice';
  window.__quizDeadline = null;

  const inputs = questions
    .map((qq, i) => {
      let body = '';
      if (qq.type === 'mcq' || qq.type === 'truefalse') {
        const KEYS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
        body = `<div class="q-opts">${qq.options
          .map(
            (o, oi) =>
              `<label class="q-opt"><input type="radio" name="q${qq.id}" value="${oi}" data-qid="${qq.id}" />${
                qq.type === 'mcq' ? `<span class="opt-key" aria-hidden="true">${KEYS[oi] || oi + 1}</span>` : ''
              }<span>${esc(o)}</span></label>`
          )
          .join('')}</div>`;
      } else {
        body = `<input class="q-short-input" type="text" data-qid="${qq.id}" placeholder="اكتب إجابتك…" autocomplete="off" aria-label="إجابتك" />`;
      }
      return `<div class="card q-card" data-q="${qq.id}" id="q-${qq.id}">
        <div class="q-head"><span class="q-num">${i + 1}</span><span class="q-text">${esc(qq.text)}</span><span class="badge">${qq.points} درجة</span></div>
        ${body}
      </div>`;
    })
    .join('');

  app.innerHTML = `
    <nav class="crumbs" aria-label="مسار التنقل">
      <a href="#/">${icon('home')}الرئيسية</a><span class="sep">/</span>
      <a href="#/quizzes">الاختبارات</a><span class="sep">/</span>
      <span>${esc(QUIZ_CAT_LABEL[cat] || 'اختبار')}</span>
    </nav>
    <section class="page-head" style="--c:${QUIZ_CAT_COLOR[cat] || '#0e6b50'}">
      <div class="ph-main">
        <span class="kicker">${esc(QUIZ_CAT_LABEL[cat] || 'اختبار')}${q.subjectName ? ` · ${esc(q.subjectName)}` : ''}</span>
        <h1>${esc(q.title)}</h1>
        ${q.description ? `<p>${esc(q.description)}</p>` : ''}
      </div>
      <div class="page-head-actions">
        <span class="pill">${questions.length} سؤال</span>
        <span class="pill">النجاح ${num(q.passScore + '%')}</span>
        ${q.timeLimitMin ? `<span class="pill" id="quizTimer">${icon('clock')}<b id="quizTimerTxt" style="font-weight:600">${q.timeLimitMin}:00</b></span>` : ''}
        ${attempts.length ? `<span class="pill">محاولاتك ${attempts.length} · أفضل ${num(Math.round(Math.max(...attempts.map((x) => x.percent))) + '%')}</span>` : ''}
      </div>
    </section>

    <div id="quizQuestions">${inputs || `<div class="card empty"><div class="empty-ic">${icon('quiz')}</div><strong>لا توجد أسئلة في هذا الاختبار</strong></div>`}</div>

    <div class="quiz-bar" id="quizBar">
      <div class="qcount">
        <span>أجبت <b id="quizAnswered">0</b> من ${questions.length}</span>
        <span class="qprog"><i id="quizBarFill"></i></span>
      </div>
      <button class="btn btn-primary" type="button" id="quizSubmit">تسليم الاختبار</button>
    </div>`;

  const box = app.querySelector('#quizQuestions');
  const onChange = (e) => {
    const el = e.target.closest('[data-qid]');
    if (!el) return;
    quizState.answers[el.dataset.qid] = el.value;
    const card = el.closest('.q-card');
    if (card) card.classList.add('answered');
    updateQuizProgress();
  };
  box.addEventListener('change', onChange);
  box.addEventListener('input', onChange);
  const submitBtn = app.querySelector('#quizSubmit');
  if (submitBtn) submitBtn.addEventListener('click', () => submitQuiz(id, { confirm: true }));

  clearInterval(quizTimer);
  if (q.timeLimitMin > 0) {
    let left = q.timeLimitMin * 60;
    const tick = () => {
      const el = document.getElementById('quizTimerTxt');
      if (!el) {
        clearInterval(quizTimer);
        return;
      }
      const m = Math.floor(Math.max(left, 0) / 60);
      const s = Math.max(left, 0) % 60;
      el.textContent = `${m}:${String(s).padStart(2, '0')}`;
      if (left <= 60) document.getElementById('quizTimer')?.classList.add('bad');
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

async function submitQuiz(id, opts = {}) {
  // تأكيد قبل التسليم إن بقي أسئلة بلا إجابة (التسليم التلقائي عند انتهاء الوقت لا يسأل — تقرير التدقيق، المشكلة 5)
  if (opts.confirm && quizState) {
    const total = quizState.questions.length;
    const answered = quizState.questions.filter((qq) => {
      const v = quizState.answers[qq.id];
      return v !== undefined && String(v).trim() !== '';
    }).length;
    const unanswered = total - answered;
    if (unanswered > 0) {
      const msg = unanswered === 1
        ? 'لديك سؤال واحد بلا إجابة — هل تريد تسليم الاختبار الآن؟'
        : `لديك ${unanswered} أسئلة بلا إجابة — هل تريد تسليم الاختبار الآن؟`;
      if (!window.confirm(msg)) return;
    }
  }
  clearInterval(quizTimer);
  const btn = document.getElementById('quizSubmit');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> جارٍ التصحيح…';
  }
  try {
    const r = await api(`/api/quizzes/${id}/submit`, {
      method: 'POST',
      body: { answers: quizState.answers, startedAt: quizState.startedAt || new Date().toISOString() },
    });
    renderQuizResult(id, r);
  } catch (err) {
    toast(err.message);
    if (err.data?.code === 'paywall') route();
    else if (btn) { btn.disabled = false; btn.textContent = 'تسليم الاختبار'; }
  }
}

function renderQuizResult(id, r) {
  const app = $('#app');
  const pct = Math.round(Number(r.percent) || 0);
  const correct = r.details.filter((d) => d.correct).length;
  const wrong = r.details.length - correct;

  const details = r.details
    .map(
      (d, i) => `
    <div class="card q-card ${d.correct ? 'q-right' : 'q-wrong'}">
      <div class="q-head">
        <span class="q-num">${d.correct ? '✓' : '✗'}</span>
        <span class="q-text">${i + 1}. ${esc(d.text)}</span>
        <span class="badge ${d.correct ? 'ok' : 'bad'}">${d.correct ? `+${d.earned}` : '0'} من ${d.points}</span>
      </div>
      <div class="q-answer">إجابتك: <b>${d.yourAnswer ? esc(d.yourAnswer) : '— لم تُجب —'}</b></div>
      ${!d.correct ? `<div class="q-answer">الإجابة الصحيحة: <b>${esc(d.correctAnswer)}</b></div>` : ''}
      ${d.explanation ? `<div class="q-expl">${esc(d.explanation)}</div>` : ''}
    </div>`
    )
    .join('');

  app.innerHTML = `
    <nav class="crumbs" aria-label="مسار التنقل">
      <a href="#/">${icon('home')}الرئيسية</a><span class="sep">/</span>
      <a href="#/quizzes">الاختبارات</a><span class="sep">/</span>
      <span>النتيجة</span>
    </nav>

    <section class="page-head">
      <div class="score-head">
        <div class="ring ${r.passed ? 'pass' : 'fail'}" data-ring="${pct}" role="img" aria-label="النتيجة ${pct} بالمئة">
          <b>0%</b>
        </div>
        <div class="sh-main">
          <span class="kicker">نتيجة الاختبار</span>
          <h1>${r.passed ? 'أحسنت، نجحت في الاختبار' : 'لم تصل لنسبة النجاح بعد'}</h1>
          <p>حصلت على ${r.score} من ${r.maxScore} درجة — ونسبة النجاح ${num(r.passScore + '%')}.</p>
          <div class="row" style="margin-top:12px">
            <span class="pill ${r.passed ? 'pro' : 'soon'}">${r.passed ? 'ناجح' : 'لم تنجح'}</span>
            <span class="pill">${correct} إجابة صحيحة</span>
            <span class="pill">${wrong} خطأ</span>
          </div>
        </div>
      </div>
    </section>

    <div class="section-title"><h2>مراجعة الإجابات</h2><span>${r.details.length} سؤال</span></div>
    <div data-stagger>${details}</div>

    <div class="lesson-foot">
      <div class="row" style="gap:8px">
        <button class="btn btn-primary" type="button" data-retry="${id}">إعادة المحاولة</button>
        <a class="btn btn-ghost" href="#/results">${icon('chart')}كل نتائجي</a>
      </div>
      <a class="btn btn-ghost btn-sm" href="#/quizzes">العودة للاختبارات</a>
    </div>`;
  window.scrollTo({ top: 0 });
  if (window.Motion) window.Motion.afterRender(app);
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
  const passedCount = attempts.filter((x) => x.passed).length;

  app.innerHTML = `
    <section class="page-head">
      <div class="ph-main">
        <span class="kicker">سجل المحاولات</span>
        <h1>${icon('chart')}نتائجي</h1>
        <p>آخر محاولاتك في الاختبارات التدريبية — اضغط «إعادة» لتجربة الاختبار من جديد.</p>
      </div>
      <div class="page-head-actions">
        <a class="btn btn-ghost" href="#/progress">${icon('trend')}تحليل نقاط الضعف</a>
      </div>
    </section>
    ${
      attempts.length
        ? `<div class="stats">
            <div class="stat primary"><div class="n" data-count="${attempts.length}">0</div><div class="l">محاولة</div></div>
            <div class="stat"><div class="n" data-count="${avg ?? 0}" data-suffix="%">0%</div><div class="l">متوسط النتائج</div></div>
            <div class="stat"><div class="n" data-count="${best ?? 0}" data-suffix="%">0%</div><div class="l">أفضل نتيجة</div></div>
            <div class="stat"><div class="n" data-count="${passedCount}">0</div><div class="l">اختبار ناجح</div></div>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>الاختبار</th><th>النتيجة</th><th>الحالة</th><th>التاريخ</th><th></th></tr></thead>
              <tbody>${attempts
                .map(
                  (x) => `
                <tr>
                  <td><b>${esc(x.subjectIcon || '')} ${esc(x.quizTitle)}</b></td>
                  <td><b>${Math.round(x.percent)}%</b> <span class="muted">(${x.score} / ${x.maxScore})</span></td>
                  <td>${x.passed ? '<span class="badge ok">ناجح</span>' : '<span class="badge bad">لم تنجح</span>'}</td>
                  <td class="muted">${fmtDate(x.finishedAt)}</td>
                  <td><a class="btn btn-ghost btn-sm" href="#/quiz/${x.quizId}">إعادة</a></td>
                </tr>`
                )
                .join('')}</tbody>
            </table>
          </div>`
        : `<div class="card empty"><div class="empty-ic">${icon('chart')}</div><strong>ما عندك محاولات بعد</strong><p>جرّب اختبارًا من صفحة الاختبارات وستظهر نتيجتك هنا.</p><a class="btn btn-primary btn-sm" href="#/quizzes">تصفّح الاختبارات</a></div>`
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
  const who = m.role === 'user' ? 'أنت' : m.role === 'assistant' ? 'المساعد' : '';
  const body =
    m.content === '…'
      ? `<span class="typing" aria-label="جارٍ الكتابة"><i></i><i></i><i></i></span>`
      : esc(m.content).replace(/\n/g, '<br>');
  return `<div class="msg ${cls}">${who ? `<div class="who">${who}</div>` : ''}<div class="body">${body}</div></div>`;
}

function renderChat() {
  const box = document.getElementById('chatMsgs');
  if (!box) return;
  box.innerHTML = chatHistory.length
    ? chatHistory.map(chatBubble).join('')
    : `<div class="empty"><div class="empty-ic">${icon('spark')}</div><strong>اسأل عن أي درس في منهجك</strong><p>المساعد يجيب من محتوى مُذاكِر فقط — اختر اقتراحًا بالأسفل أو اكتب سؤالك.</p></div>`;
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
    <section class="page-head">
      <div class="ph-main">
        <span class="kicker">شرح إضافي ضمن المنهج</span>
        <h1>${icon('spark')}المساعد الذكي</h1>
        <p>${chatLessonId && chatLessonTitle ? `شرح ومساعدة في درس: <b>${esc(chatLessonTitle)}</b>` : 'اسأل عن أي درس أو مفهوم من مواد المنهج المتاح في المنصة — يشرح لك ويولّد أسئلة تدريبية. لا يشرح مواضيع خارج المنهج.'}</p>
      </div>
    </section>
    ${
      !st.enabled
        ? `<div class="card empty"><div class="empty-ic">${icon('spark')}</div><strong>المساعد الذكي غير مفعّل حاليًا</strong><p>المدير يفعّله من إعدادات المنصة.</p></div>`
        : `<div class="chat-box">
            <div id="chatMsgs" class="chat-msgs" aria-live="polite"></div>
            <div class="chat-input-row">
              <input id="chatInput" type="text" placeholder="اكتب سؤالك عن المنهج…" autocomplete="off" aria-label="رسالتك" />
              <button id="chatSend" class="btn btn-primary" type="button">إرسال</button>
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
  const sendBtn = document.getElementById('chatSend');
  if (input) input.value = '';
  chatBusy = true;
  if (sendBtn) sendBtn.disabled = true;
  chatHistory.push({ role: 'user', content });
  const placeholder = { role: 'assistant', content: '…' };
  chatHistory.push(placeholder);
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
    if (sendBtn) sendBtn.disabled = false;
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
  const overallPct = prog.length ? Math.round(prog.reduce((n, p) => n + (Number(p.percent) || 0), 0) / prog.length) : 0;

  app.innerHTML = `
    <section class="page-head">
      <div class="ph-main">
        <span class="kicker">تحليل الأداء</span>
        <h1>${icon('trend')}تقدّمي</h1>
        <p>نسبة إكمالك لكل مادة، والأسئلة التي تحتاج مراجعة — محدّثة تلقائيًا من محاولاتك.</p>
      </div>
      <div class="page-head-actions">
        <a class="btn btn-ghost" href="#/results">${icon('chart')}سجل النتائج</a>
      </div>
    </section>

    <div class="stats">
      <div class="stat primary"><div class="n" data-count="${overallPct}" data-suffix="%">0%</div><div class="l">نسبة الإكمال الكلية</div></div>
      <div class="stat"><div class="n" data-count="${qz.attempts || 0}">0</div><div class="l">محاولة اختبار</div></div>
      <div class="stat"><div class="n" data-count="${qz.avgPercent ?? 0}" data-suffix="%">0%</div><div class="l">متوسط النتائج</div></div>
      <div class="stat"><div class="n" data-count="${qz.bestPercent ?? 0}" data-suffix="%">0%</div><div class="l">أفضل نتيجة</div></div>
    </div>

    <div class="section-title"><h2>نسبة الإكمال حسب المادة</h2></div>
    ${
      prog.length
        ? `<div class="card" style="padding:8px 14px">${prog
            .map(
              (p) => `
        <a class="prog-row" href="#/subject/${p.id}" style="--c:${esc(p.color || '#0e6b50')}">
          <span class="prog-icon">${esc(p.icon || '📘')}</span>
          <span class="prog-main">
            <span class="prog-top"><b>${esc(p.name)}</b><span class="muted">${num(p.done)} من ${num(p.total)} درس</span></span>
            <span class="progress"><span class="progress-fill" data-w="${p.percent}"></span></span>
          </span>
          <span class="prog-pct ${p.percent > 0 ? 'on' : ''}">${p.percent}%</span>
        </a>`
            )
            .join('')}</div>`
        : `<div class="card empty"><div class="empty-ic">${icon('book')}</div><strong>لا توجد مواد منشورة بعد</strong></div>`
    }

    <div class="section-title"><h2>نقاط تحتاج مراجعة</h2><span>أكثر الأسئلة التي أخطأت فيها</span></div>
    ${
      weak.length
        ? `<div class="grid" data-stagger>${weak
            .map(
              (w) => `
        <article class="card weak-card">
          <div class="weak-head">
            <span class="badge bad">أخطأت ${w.wrongs} من ${w.seen}</span>
            <span class="muted">${esc(w.quizTitle || '')}</span>
          </div>
          <p class="weak-q">${esc(w.text)}</p>
          ${w.explanation ? `<p class="q-expl">${esc(w.explanation)}</p>` : ''}
          <a class="btn btn-ghost btn-sm" href="#/quiz/${w.quizId}">إعادة الاختبار</a>
        </article>`
            )
            .join('')}</div>`
        : `<div class="card empty"><div class="empty-ic">${icon('check')}</div><strong>ما عندك أخطاء مسجّلة</strong><p>حلّ اختبارًا وسنحدّد لك نقاط الضعف تلقائيًا.</p><a class="btn btn-primary btn-sm" href="#/quizzes">ابدأ اختبارًا</a></div>`
    }

    ${
      (d.recent || []).length
        ? `<div class="section-title"><h2>آخر المحاولات</h2><a class="btn btn-ghost btn-sm" href="#/results">الكل</a></div>
           <div class="table-wrap"><table>
             <thead><tr><th>الاختبار</th><th>النتيجة</th><th>الحالة</th><th>التاريخ</th></tr></thead>
             <tbody>${d.recent
               .map(
                 (a) => `<tr><td>${esc(a.quizTitle)}</td><td><b>${Math.round(a.percent)}%</b></td>
                   <td>${a.passed ? '<span class="badge ok">ناجح</span>' : '<span class="badge bad">لم تنجح</span>'}</td>
                   <td class="muted">${fmtDate(a.finishedAt)}</td></tr>`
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
  // البحث يتبع فلتر الصف الحالي (صف الطالب أو «الكل») — نفس منطق بقية الأقسام
  const fqs = query.length >= 2 ? filterQs() : '';
  const d = query.length >= 2 ? await api('/api/search?q=' + encodeURIComponent(query) + (fqs ? '&' + fqs.slice(1) : '')) : { lessons: [], quizzes: [], subjects: [], q: query };
  me.status = d.status || me.status;
  renderChrome();

  app.innerHTML = `
    <section class="page-head">
      <div class="ph-main">
        <span class="kicker">بحث سريع</span>
        <h1>${icon('search')}بحث</h1>
        <p>ابحث في عناوين الدروس ومحتواها والاختبارات.</p>
      </div>
    </section>
    <form id="searchForm" class="search-row" role="search">
      <input id="searchInput" type="search" placeholder="اكتب كلمة… مثل: التبرير، المول، المعادلات" value="${esc(query)}" autocomplete="off" aria-label="عبارة البحث" />
      <button class="btn btn-primary" type="submit">بحث</button>
    </form>
    ${
      query.length < 2
        ? `<div class="card empty"><div class="empty-ic">${icon('search')}</div><strong>اكتب حرفين على الأقل لبدء البحث</strong></div>`
        : `${
            d.subjects.length
              ? `<div class="section-title"><h2>المواد</h2></div><div class="chips">${d.subjects
                  .map((s) => `<a class="chip" href="#/subject/${s.id}">${esc(s.icon || '📘')} ${esc(s.name)}</a>`)
                  .join('')}</div>`
              : ''
          }
          <div class="section-title"><h2>الدروس</h2><span>${d.lessons.length} نتيجة</span></div>
          ${
            d.lessons.length
              ? `<div class="lessons-list">${d.lessons
                  .map(
                    (l, i) => `<a class="lesson-row ${l.locked ? 'locked' : ''}" href="${l.locked ? '#' : '#/lesson/' + l.id}" ${l.locked ? 'data-locked="1"' : ''}>
                      <span class="lesson-num">${i + 1}</span>
                      <span class="lesson-main"><span class="lesson-title">${esc(l.title)}</span></span>
                      <span class="lesson-tags"><span class="badge">${esc(l.subject_icon || '')} ${esc(l.subject_name)}</span></span>
                      <span class="lesson-state">${l.locked ? icon('lock') : icon('arrow')}</span>
                    </a>`
                  )
                  .join('')}</div>`
              : `<div class="card empty"><div class="empty-ic">${icon('book')}</div><strong>لا توجد دروس مطابقة</strong><p>جرّب كلمة أقصر أو مرادفًا آخر.</p></div>`
          }
          <div class="section-title"><h2>الاختبارات</h2><span>${d.quizzes.length} نتيجة</span></div>
          ${
            d.quizzes.length
              ? `<div class="quiz-grid" data-stagger>${d.quizzes.map(quizCard).join('')}</div>`
              : `<div class="card empty"><div class="empty-ic">${icon('quiz')}</div><strong>لا توجد اختبارات مطابقة</strong></div>`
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

const NAV_MAP = {
  '': 'home', subject: 'home', lesson: 'home',
  quizzes: 'quizzes', quiz: 'quizzes',
  results: 'results', progress: 'progress',
  materials: 'materials', assistant: 'assistant', search: 'search',
};

function setNav(view) {
  const key = NAV_MAP[view] || 'home';
  document.querySelectorAll('#tabbar a').forEach((a) => {
    const on = a.dataset.nav === key;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
}

let lastHash = null;

async function route() {
  const app = $('#app');
  const hash = location.hash.replace(/^#\/?/, '');
  const [view, arg, arg2] = hash.split('/');
  if (location.hash !== lastHash) {
    lastHash = location.hash;
    window.scrollTo({ top: 0 });
  }
  setNav(view);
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
      app.innerHTML = `<div class="card empty"><div class="empty-ic">${icon('inbox')}</div><strong>تعذّر تحميل الصفحة</strong><p>${esc(err.message)}</p></div>`;
    }
  }
  renderChrome();
  if (window.Motion) window.Motion.afterRender(app);
}

/* ---------- الأحداث ---------- */

document.addEventListener('click', async (e) => {
  const t = e.target;

  const retry = t.closest('[data-retry]');
  if (retry) {
    e.preventDefault();
    viewQuiz(retry.dataset.retry).then(() => { if (window.Motion) window.Motion.afterRender($('#app')); });
    return;
  }

  const scrollBtn = t.closest('[data-scroll]');
  if (scrollBtn) {
    e.preventDefault();
    // تمرير سلس لقسم المواد دون تغيير الهاش (إصلاح زر «اختر مادة» المكسور)
    document.getElementById(scrollBtn.dataset.scroll)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }

  const stageChip = t.closest('.chip[data-stage]');
  if (stageChip) {
    e.preventDefault();
    stageFilter = stageChip.dataset.stage || '';
    localStorage.setItem(LS_STAGE, stageFilter); // حفظ الفلتر ينجو من إعادة التحميل (تقرير التدقيق 002)
    viewHome().then(() => { if (window.Motion) window.Motion.afterRender($('#app')); });
    return;
  }

  const locked = t.closest('[data-locked]');
  if (locked) {
    e.preventDefault();
    toast('هذا المحتوى للمشتركين — فعّل رمز الاشتراك للوصول إليه.');
    return;
  }

  const chip = t.closest('.user-chip');
  if (chip) {
    e.preventDefault();
    openAccountModal(); // «حسابي»: بيانات الحساب + تغيير كلمة المرور
    return;
  }

  const act = t.closest('[data-action]');
  if (act) {
    e.preventDefault();
    const action = act.dataset.action;
    if (action === 'redeem') return openRedeem();
    if (action === 'grade') return openGradeModal();
    if (action === 'account') return openAccountModal();
    if (action === 'complete') {
      const id = act.dataset.id;
      const done = act.dataset.done === '1';
      act.disabled = true;
      try {
        if (done) await api(`/api/lessons/${id}/complete`, { method: 'DELETE' });
        else await api(`/api/lessons/${id}/complete`, { method: 'POST' });
        toast(done ? 'أُلغيت علامة الإكمال.' : 'أحسنت! تم حفظ إكمال الدرس ✓');
        route();
      } catch (err) {
        if (err.data?.code === 'paywall') { toast(err.message); route(); } else toast(err.message);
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
    // تهيئة فلتر الصف: المحفوظ في localStorage أولًا، وإلا صف الحساب، وإلا «الكل»
    const saved = localStorage.getItem(LS_STAGE);
    stageFilter = saved !== null && saved !== undefined ? saved : (me.grade || '');
    renderChrome();
    await route();
  } catch (err) {
    if (err.message !== 'unauthenticated') $('#app').innerHTML = '<div class="alert error">تعذّر تحميل الحساب.</div>';
  }
})();
