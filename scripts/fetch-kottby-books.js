#!/usr/bin/env node
'use strict';

/**
 * Kottby books crawler: يجمع روابط كتب المناهج السعودية (PDF على iencontent.ien.edu.sa)
 * من موقع kottby.net ويحفظ فهرسًا كاملًا في books/index.json
 *
 * الاستخدام:
 *   node scripts/fetch-kottby-books.js --index     # بناء الفهرس فقط (بدون تحميل الملفات)
 *   node scripts/fetch-kottby-books.js --download  # بناء الفهرس + تحميل كل ملفات PDF
 *   node scripts/fetch-kottby-books.js --stage t1  # مرحلة واحدة (للتجربة)
 */

const fs = require('node:fs');
const path = require('node:path');

const BASE = 'https://www.kottby.net';
const OUT_DIR = process.env.KOTTSY_DIR || 'C:/Users/abdullah/kottby-books';
const INDEX_FILE = path.join(OUT_DIR, 'index.json');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';

const STAGES = [
  { code: 's1', name: 'الأول الابتدائي', stage: 'ابتدائي', grade: 'أول' },
  { code: 's2', name: 'الثاني الابتدائي', stage: 'ابتدائي', grade: 'ثاني' },
  { code: 's3', name: 'الثالث الابتدائي', stage: 'ابتدائي', grade: 'ثالث' },
  { code: 's4', name: 'الرابع الابتدائي', stage: 'ابتدائي', grade: 'رابع' },
  { code: 's5', name: 'الخامس الابتدائي', stage: 'ابتدائي', grade: 'خامس' },
  { code: 's6', name: 'السادس الابتدائي', stage: 'ابتدائي', grade: 'سادس' },
  { code: 'm1', name: 'الأول المتوسط', stage: 'متوسط', grade: 'أول' },
  { code: 'm2', name: 'الثاني المتوسط', stage: 'متوسط', grade: 'ثاني' },
  { code: 'm3', name: 'الثالث المتوسط', stage: 'متوسط', grade: 'ثالث' },
  { code: 't1', name: 'الأول الثانوي', stage: 'ثانوي', grade: 'أول' },
  { code: 't2', name: 'الثاني الثانوي', stage: 'ثانوي', grade: 'ثاني' },
  { code: 't3', name: 'الثالث الثانوي', stage: 'ثانوي', grade: 'ثالث' },
];

const args = process.argv.slice(2);
const DOWNLOAD_ONLY = args.includes('--download-only');
const MODE = args.includes('--download') || DOWNLOAD_ONLY ? 'download' : 'index';
const ONLY_STAGE = (args.includes('--stage') && args[args.indexOf('--stage') + 1]) || null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchText(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ar' } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.text();
    } catch (err) {
      if (i === tries - 1) throw err;
      await sleep(1200 * (i + 1));
    }
  }
}

function decodeHtml(s) {
  return String(s || '')
    .replace(/&amp;/g, '&').replace(/&#038;|&#38;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#8211;/g, '-').replace(/&#8217;/g, "'");
}

function clean(s) {
  return decodeHtml(String(s || '')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

/** يستخرج كل الروابط من HTML مع نصها */
function anchors(html) {
  const out = [];
  const re = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    out.push({ href: decodeHtml(m[1]), text: clean(m[2]) });
  }
  return out;
}

function h1Of(html) {
  const m = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  return m ? clean(m[1]) : '';
}

function titleOf(html) {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? clean(m[1]) : '';
}

function slugify(s) {
  return String(s || '').replace(/[^\u0621-\u064Aa-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'x';
}

/** اسم المادة المبسّط من عنوان صفحة المادة: "مادة لغتي اول ابتدائي الفصل الاول ..." */
function subjectNameFrom(title, h1, stageName) {
  let t = h1 || title;
  t = t.replace(/^(مادة|حلول|حل|كتبي|موقع كتبي)\s+/g, '');
  t = t.replace(/^مادة\s+/g, '');
  t = t.replace(/\s*(اول|أول|ثاني|الثاني|ثالث|الثالث|رابع|الرابع|خامس|الخامس|سادس|السادس)\s+(ابتدائي|متوسط|ثانوي).*$/g, '').trim();
  t = t.replace(/\s*الفصل\s+(الدراسي\s+)?(الاول|الأول|الثاني)\s*\d*.*$/g, '').trim();
  t = t.replace(/\s*f\d+\s*$/i, '').trim();
  return t || title;
}

async function crawlStage(st) {
  const stageUrl = `${BASE}/${st.code}/`;
  const html = await fetchText(stageUrl);
  const links = anchors(html);
  const stagePath = `/${st.code}/`;

  // صفحات المواد: /{stage}/{semester}/{subject}/
  const subjectUrls = [];
  const seen = new Set();
  for (const a of links) {
    try {
      const u = new URL(a.href, BASE);
      if (u.host.replace(/^www\./, '') !== 'kottby.net') continue;
      const p = u.pathname;
      if (!p.startsWith(stagePath)) continue;
      const parts = p.split('/').filter(Boolean);
      if (parts.length !== 3) continue; // [stage, semester, subject]
      if (p === stagePath) continue;
      const key = u.origin + p;
      if (seen.has(key)) continue;
      seen.add(key);
      subjectUrls.push({ url: key, semester: parts[1], slug: parts[2] });
    } catch {}
  }

  const subjects = [];
  for (const su of subjectUrls) {
    try {
      const sHtml = await fetchText(su.url);
      const sName = subjectNameFrom(titleOf(sHtml), h1Of(sHtml), st.name);
      const bookLinks = anchors(sHtml)
        .filter((a) => /^كتاب(\s|$)/.test(a.text) && /^https?:\/\/(www\.)?kottby\.net\//.test(a.href))
        .map((a) => ({ url: a.href.split('#')[0], text: a.text }));

      const uniqBooks = [];
      const seenBook = new Set();
      for (const b of bookLinks) {
        if (seenBook.has(b.url)) continue;
        seenBook.add(b.url);
        uniqBooks.push(b);
      }

      const books = [];
      for (const b of uniqBooks) {
        try {
          const bHtml = await fetchText(b.url);
          const pdfs = [...new Set((bHtml.match(/https?:\/\/[^"'\s<>]+\.pdf(?:\?[^"'\s<>]*)?/gi) || []).map((x) => x.replace(/&amp;/g, '&')))];
          books.push({
            title: clean(b.text) || titleOf(bHtml),
            pageTitle: titleOf(bHtml),
            pageUrl: b.url,
            pdfs: pdfs.map((u) => ({ url: u, file: '' })),
          });
          await sleep(250);
        } catch (err) {
          books.push({ title: clean(b.text), pageUrl: b.url, pdfs: [], error: err.message });
        }
      }

      subjects.push({ slug: su.slug, semester: su.semester, name: sName, pageUrl: su.url, books });
      process.stdout.write(`  · ${st.code} ${su.slug} → ${sName} (${books.length} كتاب, ${books.reduce((n, b) => n + b.pdfs.length, 0)} pdf)\n`);
      await sleep(250);
    } catch (err) {
      subjects.push({ slug: su.slug, semester: su.semester, name: su.slug, pageUrl: su.url, books: [], error: err.message });
    }
  }

  return { code: st.code, name: st.name, stage: st.stage, grade: st.grade, url: stageUrl, subjects };
}

function loadIndex() {
  try {
    return JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
  } catch {
    return { crawledAt: null, stages: [] };
  }
}

function saveIndex(idx) {
  idx.crawledAt = new Date().toISOString();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(INDEX_FILE, JSON.stringify(idx, null, 1));
}

async function downloadFile(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) return { skipped: true, size: 0 };
  const tmp = dest + '.part';
  let start = fs.existsSync(tmp) ? fs.statSync(tmp).size : 0;

  // مؤقّت خمول: إذا توقّف تدفّق البيانات 90 ثانية نُلغي الاتصال (ونُكمل لاحقًا من .part)
  const ctrl = new AbortController();
  let stallTimer = setTimeout(() => ctrl.abort(), 90000);
  const touch = () => {
    clearTimeout(stallTimer);
    stallTimer = setTimeout(() => ctrl.abort(), 90000);
  };

  const headers = { 'User-Agent': UA };
  if (start > 0) headers.Range = `bytes=${start}-`;
  let res;
  try {
    res = await fetch(url, { headers, signal: ctrl.signal });
  } catch (err) {
    clearTimeout(stallTimer);
    throw new Error(err.name === 'AbortError' ? 'توقّف التدفّق (خمول)' : 'تعذّر الاتصال: ' + err.message);
  }

  // 416 = الـ .part مكتمل بالفعل (أو أكبر من الملف) → نعتبره منتهيًا
  if (res.status === 416 && start > 0) {
    clearTimeout(stallTimer);
    fs.renameSync(tmp, dest);
    return { size: 0 };
  }
  if (!res.ok && res.status !== 206) {
    clearTimeout(stallTimer);
    throw new Error('HTTP ' + res.status);
  }
  if (!res.body) {
    clearTimeout(stallTimer);
    throw new Error('no body');
  }
  if (res.status === 200) start = 0; // الخادم أرسل الملف كاملًا (لم يدعم Range) → نكتب من البداية

  const ws = fs.createWriteStream(tmp, { flags: start > 0 ? 'a' : 'w' });
  const reader = res.body.getReader();
  let size = start;
  let lastFlush = Date.now();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      touch();
      size += value.length;
      ws.write(Buffer.from(value));
      // خفض ذاكرة الكتابة عند التحميلات الكبيرة
      if (Date.now() - lastFlush > 4000) {
        lastFlush = Date.now();
        await new Promise((r) => ws.write('', r));
      }
    }
  } catch (err) {
    await new Promise((r) => ws.end(r));
    clearTimeout(stallTimer);
    throw new Error(err.name === 'AbortError' ? 'توقّف التدفّق (خمول)' : 'انقطع التدفّق: ' + err.message);
  }
  clearTimeout(stallTimer);
  await new Promise((r) => ws.end(r));

  // تحقق أن الحجم مطابق Content-Length (إن توفّر) قبل اعتماد الملف مكتملًا
  // ملاحظة: في ردود 206 يكون Content-Length للجزء المتبقي فقط، لذا نجمع مع موضع البداية
  const expect = Number(res.headers.get('content-length') || 0);
  if (expect > 0 && fs.statSync(tmp).size !== start + expect) {
    throw new Error('ملف غير مكتمل');
  }
  fs.renameSync(tmp, dest);
  return { size: 0 };
}

async function downloadAll(idx) {
  const jobs = [];

  // نستبعد نسخ "-v2" المكررة (نفس الكتاب بنفس الحجم) إن كان الأصل موجودًا
  const allUrls = new Set();
  for (const st of idx.stages) for (const sub of st.subjects) for (const book of sub.books) for (const pdf of book.pdfs || []) allUrls.add(pdf.url);
  const isDuplicateV2 = (u) => /-v2\.pdf$/i.test(u) && allUrls.has(u.replace(/-v2\.pdf$/i, '.pdf'));

  // الملفات المُنزَّلة سابقًا تُتخطّى تلقائيًا، والجزئية (.part) تُكمَل من حيث توقفت (Range)
  for (const st of idx.stages) {
    for (const sub of st.subjects) {
      for (const book of sub.books) {
        for (const pdf of book.pdfs || []) {
          if (isDuplicateV2(pdf.url)) { pdf.file = ''; continue; }
          const base = decodeURIComponent(pdf.url.split('/').pop().split('?')[0]).replace(/[^\w.\-]+/g, '_');
          const dir = path.join(OUT_DIR, st.code, `${sub.semester}__${sub.slug}`);
          const dest = path.join(dir, base);
          pdf.file = path.relative(OUT_DIR, dest).replace(/\\/g, '/');
          jobs.push({ url: pdf.url, dest, dir, label: `${st.code}/${sub.slug}/${base}` });
        }
      }
    }
  }
  const only = (process.env.DL_ONLY || '').split(',').map((x) => x.trim()).filter(Boolean);
  let total = jobs.length;
  if (only.length) {
    // DL_ONLY=t1,t2 → تحميل مراحل محددة فقط
    const filtered = jobs.filter((j) => only.includes(j.label.split('/')[0]));
    jobs.length = 0;
    jobs.push(...filtered);
    total = jobs.length;
    console.log(`\nوضع DL_ONLY=${only.join(',')} → ${total} ملف`);
  }
  console.log(`\nتحميل ${total} ملف PDF...\n`);

  // تنظيف ملفات .part الميتة للنسخ المكررة
  for (const st of idx.stages) for (const sub of st.subjects) for (const book of sub.books) for (const pdf of book.pdfs || []) {
    if (isDuplicateV2(pdf.url)) {
      const base = decodeURIComponent(pdf.url.split('/').pop().split('?')[0]).replace(/[^\w.\-]+/g, '_');
      const p = path.join(OUT_DIR, st.code, `${sub.semester}__${sub.slug}`, base + '.part');
      try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch {}
    }
  }

  const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
  const hasFile = (j) => fs.existsSync(j.dest) && fs.statSync(j.dest).size > 1000;
  let pending = jobs.filter((j) => !hasFile(j));
  console.log(`متبقٍ ${pending.length} (منها ${pending.filter((j) => fs.existsSync(j.dest + '.part')).length} جزئية)\n`);

  const baseConc = Number(process.env.DL_CONC) || 4;
  const MAX_PASSES = Number(process.env.DL_PASSES) || 8;

  for (let pass = 1; pass <= MAX_PASSES && pending.length; pass++) {
    const conc = Math.max(2, baseConc - (pass - 1) * 2);
    console.log(`— الجولة ${pass} · ${pending.length} ملف · تزامن ${conc}`);
    const failedThisPass = [];
    let i = 0;
    const worker = async () => {
      while (i < pending.length) {
        const j = pending[i++];
        if (hasFile(j)) continue;
        let ok = false;
        let lastErr = null;
        for (let attempt = 1; attempt <= 2 && !ok; attempt++) {
          try {
            fs.mkdirSync(j.dir, { recursive: true });
            await downloadFile(j.url, j.dest);
            ok = hasFile(j);
            if (!ok) lastErr = new Error('ملف غير مكتمل');
          } catch (err) {
            lastErr = err;
            await sleepMs(attempt * 4000);
          }
        }
        if (ok) {
          console.log(`  ✓ ${j.label}`);
        } else {
          failedThisPass.push(j);
          console.log(`  ✗ ${j.label} — ${lastErr ? lastErr.message : 'فشل'}`);
        }
      }
    };
    await Promise.all(Array.from({ length: conc }, worker));
    pending = failedThisPass;
    if (pending.length) await sleepMs(8000 + pass * 4000);
  }

  // ملخّص نهائي
  const doneCount = jobs.filter(hasFile).length;
  const left = jobs.filter((j) => !hasFile(j));
  saveIndex(idx);
  console.log(`\nانتهى التحميل: مكتمل ${doneCount}/${total} — متبقٍ ${left.length}`);
  if (left.length) console.log('الملفات الناقصة:\n' + left.map((j) => '  - ' + j.label).join('\n'));
  if (left.length) process.exitCode = 2;
}

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const idx = loadIndex();

  if (DOWNLOAD_ONLY) {
    console.log(`تحميل فقط — الفهرس من ${INDEX_FILE}`);
    await downloadAll(idx);
    return;
  }

  const stages = ONLY_STAGE ? STAGES.filter((s) => s.code === ONLY_STAGE) : STAGES;

  for (const st of stages) {
    console.log(`\n== ${st.code} — ${st.name}`);
    try {
      const data = await crawlStage(st);
      idx.stages = idx.stages.filter((x) => x.code !== st.code);
      idx.stages.push(data);
      idx.stages.sort((a, b) => STAGES.findIndex((s) => s.code === a.code) - STAGES.findIndex((s) => s.code === b.code));
      saveIndex(idx);
    } catch (err) {
      console.error(`✗ فشل ${st.code}: ${err.message}`);
    }
  }

  const totalBooks = idx.stages.reduce((n, s) => n + s.subjects.reduce((m, x) => m + x.books.length, 0), 0);
  const totalPdfs = idx.stages.reduce((n, s) => n + s.subjects.reduce((m, x) => m + x.books.reduce((k, b) => k + (b.pdfs || []).length, 0), 0), 0);
  console.log(`\nالفهرس: ${idx.stages.length} مرحلة · ${idx.stages.reduce((n, s) => n + s.subjects.length, 0)} صفحة مادة · ${totalBooks} كتاب · ${totalPdfs} ملف PDF`);
  console.log(`محفوظ في: ${INDEX_FILE}`);

  if (MODE === 'download') await downloadAll(idx);
})();
