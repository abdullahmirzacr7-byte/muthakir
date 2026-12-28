'use strict';
/*
 * إصلاح الفهارس التي بلا دروس (كتبي يوفّر للفصل الثاني صفحات «حل الوحدة» فقط بلا قائمة دروس):
 *   - يجلب صفحة كل وحدة، يقرأ <h1> لاستخراج عنوان الوحدة وموضوعها
 *     (مثال: «حل الوحدة الخامسة العابي وهواياتي لغتي اول ابتدائي ف2 1447» → «الوحدة الخامسة: العابي وهواياتي»)
 *   - يجعل للوحدة درسًا واحدًا شاملًا بعنوان الموضوع (lessons = [الموضوع], unitOnly = true)
 *   - يتجاهل الوحدات التي عنوانها «كتاب …» (تحتاج مصدرًا أدق) ويتركها كما هي.
 *   node scripts/studio/fix-toc-units.js [--limit N]
 */
const fs = require('fs');
const path = require('path');
const TOC = 'C:/Users/abdullah/kottby-books/toc';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dec = (u) => { try { return decodeURIComponent(u); } catch { return u; } };

const STOP = new Set(['ف1', 'ف2', '1447', '1448', '1446', 'ابتدائي', 'متوسط', 'ثانوي', 'اول', 'أول', 'الأول', 'ثاني', 'الثاني', 'ثالث', 'الثالث', 'رابع', 'الرابع', 'خامس', 'الخامس', 'سادس', 'السادس', 'الابتدائي', 'المتوسط', 'الثانوي', 'الدراسي', 'لغتي', 'رياضيات', 'الرياضيات', 'علوم', 'العلوم', 'انجليزي', 'الانجليزي', 'الإنجليزي', 'إنجليزي', 'دراسات', 'الاسلامية', 'الإسلامية', 'الاجتماعية', 'الاجتماعيات', 'تجويد', 'التجويد', 'القرآن', 'الكريم', 'تلاوة', 'وتجويده', 'الفقه', 'التوحيد', 'الحديث', 'التفسير', 'القراءات', 'الفيزياء', 'الكيمياء', 'الأحياء', 'الاحياء', 'التاريخ', 'الجغرافيا', 'اللغة', 'الكفايات', 'اللغوية', 'التقنية', 'الرقمية', 'الحياتية', 'والاسرية', 'والأسرية', 'الدراسات', 'التربية', 'الفنية', 'البدنية', 'المهنية', 'الصحية', 'الفنون', 'الجغرافيا', 'الوطنية', 'الاجتماعيات', 'والمساندة', 'اللغوية']);

async function get(url, tries = 4) {
  await sleep(400 + Math.random() * 300);
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'ar' }, signal: AbortSignal.timeout(30000) });
      const t = await r.text();
      if (!r.ok || t.length < 4000) throw new Error('bad body ' + r.status + ' ' + t.length);
      return t;
    } catch (e) { if (i === tries - 1) throw e; await sleep(3000 * (i + 1)); }
  }
}

function cleanH1(h) {
  let t = String(h || '').replace(/\s+/g, ' ').trim();
  t = t.replace(/^(حل|شرح)\s+/, '').replace(/[\u0660-\u0669]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  t = t.replace(/\s+(?:اول|أول|ثاني|ثالث|رابع|خامس|سادس|سابع|ثامن|تاسع)\s+(?:ثانوي|متوسط|ابتدائي).*$/, '');
  t = t.replace(/\s+(?:مسارات|كفايات لغوية|كفايات|لغوية|اجتماعيات|مهارات رقمية|مهارات|رقمية|فيزياء|كيمياء|أحياء|احياء|رياضيات|علوم|لغتي|انجليزي|تفسير|توحيد|فقه|حديث|دراسات|اسلامية|تجويد|قرآن|تلاوة|حياتية|أسرية|اسرية|تقنية|ناقد|تفكير|فنية|بدنية|فنون)(?:\s.*)?$/, '');
  let toks = t.split(' ');
  while (toks.length > 2 && STOP.has(toks[toks.length - 1])) toks.pop();
  return toks.join(' ').trim();
}

(async () => {
  const files = fs.readdirSync(TOC).filter((f) => f.endsWith('.json') && !f.startsWith('_')).filter((f) => {
    const a = process.argv[2];
    return !a || a.startsWith('--') ? true : f.includes(a);
  });
  let changed = 0, skipped = 0, failed = [];
  const limit = process.argv.includes('--limit') ? Number(process.argv[process.argv.indexOf('--limit') + 1]) : 999;
  let done = 0;
  for (const f of files) {
    if (done >= limit) break;
    const p = path.join(TOC, f);
    let j;
    try { j = JSON.parse(fs.readFileSync(p, 'utf8')); } catch { continue; }
    const total = (j.units || []).reduce((a, u) => a + (u.lessons || []).length, 0);
    const unitCount = (j.units || []).filter((u) => u.url).length;
    if (/البدنية|الفنية|الحياتية|المهنية|الصحية|الفنون/.test(j.subject || '')) { skipped++; continue; }
    if (total >= 2 * unitCount && total > 0) continue;
    const units = (j.units || []).filter((u) => u.url && !/^https:\/\/www\.kottby\.net\/s\d+\/?$/.test(u.url) && !/^https:\/\/www\.kottby\.net\/s\d+\/[^/]+\/?$/.test(u.url) && !/^الفصل\s*(الدراسي|الاول|الأول|الثاني)?$/.test((u.title || '').trim()));
    if (!units.length) { skipped++; continue; }
    const outUnits = [];
    let ok = false;
    for (const u of units) {
      const url = u.url;
      const shortTitle = (u.title || '').trim();
      // وحدات على مستوى الكتاب (الدراسات الإسلامية ف2) → نحتاج مصدرًا أدق
      if (/^كتاب\s/.test(shortTitle)) { outUnits.push(u); continue; }
      try {
        const html = await get(url);
        const m = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
        const h1 = m ? m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() : '';
        let title = cleanH1(h1) || shortTitle;
        // نظّم: «الوحدة الخامسة العابي وهواياتي» → «الوحدة الخامسة: العابي وهواياتي»
        let theme = '';
        const mm = title.match(/^(الوحدة|الفصل|الدرس|الموضوع)\s+(\S+)\s+(.+)$/);
        if (mm) { title = `${mm[1]} ${mm[2]}: ${mm[3]}`; theme = mm[3].trim(); }
        else if (/^الوحدة\s+\S+$/.test(title)) { theme = ''; }
        else { theme = title; }
        if (theme) {
          outUnits.push({ title, url, lessons: [theme], unitOnly: true });
          ok = true;
        } else {
          outUnits.push({ title, url, lessons: [], unitOnly: true });
        }
      } catch (err) {
        failed.push(f + ' :: ' + (err.message || err));
        outUnits.push(u);
      }
      done++;
    }
    if (ok) {
      j.units = outUnits;
      fs.writeFileSync(p, JSON.stringify(j, null, 1));
      changed++;
      console.log('fixed', f, '→', outUnits.map((u) => u.title + ' [' + u.lessons.length + ']').join(' | ').slice(0, 200));
    } else skipped++;
  }
  console.log(JSON.stringify({ changed, skipped, failed: failed.length }, null, 1));
  if (failed.length) console.log(failed.slice(0, 15).join('\n'));
})();
