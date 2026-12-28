'use strict';
/*
 * إصلاح فهارس اللغة الإنجليزية: كتبي لا يعرض دروسًا لمادة الإنجليزية (صفحات شرح فقط)،
 * فنستخرج عنوان الوحدة من رابط الصفحة (الوحدة-الاولى-my-friends) ونولّد درسين لكل وحدة
 * حسب المرحلة: ابتدائي (المفردات والاستماع / الحروف والأصوات والكتابة) — متوسط وثانوي (المفردات والقراءة / القواعد واستعمال اللغة).
 *   node scripts/studio/fix-toc-english.js
 */
const fs = require('fs');
const path = require('path');
const TOC = 'C:/Users/abdullah/kottby-books/toc';
const norm = (s) => String(s || '').replace(/[أإآل]/g, (c) => ({ 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ل': 'ل' }[c])).replace(/[ىة]/g, (c) => (c === 'ى' ? 'ي' : 'ه')).replace(/\s+/g, ' ').trim();
const dec = (u) => { try { return decodeURIComponent(u); } catch { return u; } };

let changed = 0;
for (const f of fs.readdirSync(TOC).filter((x) => x.endsWith('.json'))) {
  const p = path.join(TOC, f);
  let j;
  try { j = JSON.parse(fs.readFileSync(p, 'utf8')); } catch { continue; }
  const isEng = /انجليزي|الانجليزيه|الإنجليزية|الانجليزية/i.test(norm(j.subject || ''));
  if (!isEng) continue;
  const totalLessons = (j.units || []).reduce((a, u) => a + (u.lessons || []).length, 0);
  const unitCountEng = (j.units || []).filter((u) => /الوحدة/.test(u.title)).length;
  if (totalLessons > 2 * unitCountEng && totalLessons > 0) continue;
  const elementary = /^s/.test(f);
  const units = (j.units || []).filter((u) => /الوحدة/.test(u.title));
  const outUnits = [];
  for (const u of units) {
    const d = dec(u.url || '');
    let theme = '';
    const mi = d.search(/الوحدة-[^-]+-/);
    if (mi >= 0) {
      const rest = d.slice(mi).replace(/^الوحدة-[^-]+-/, '');
      let words = rest.split('-').map((w) => w.replace(/\/.*$/, '').trim()).filter(Boolean);
      const latin = [];
      for (const w of words) { if (/^[A-Za-z0-9',?!.]+$/.test(w)) latin.push(w); else break; }
      theme = latin.map((w) => (w.length > 2 ? w[0].toUpperCase() + w.slice(1) : w)).join(' ').trim();
    }
    const rawTitle = (u.title || '').trim();
    const ord = rawTitle.includes(':') ? rawTitle.slice(0, rawTitle.indexOf(':')).trim() : rawTitle;
    const title = theme ? `${ord}: ${theme}` : ord;
    const lessons = elementary ? ['المفردات والاستماع', 'الحروف والأصوات والكتابة'] : ['المفردات والقراءة', 'القواعد واستعمال اللغة'];
    outUnits.push({ title, url: u.url, lessons, synthesized: true });
  }
  if (!outUnits.length) continue;
  j.units = outUnits;
  fs.writeFileSync(p, JSON.stringify(j, null, 1));
  changed++;
  console.log('fixed', f, '→', outUnits.map((u) => u.title + ' (' + u.lessons.length + ')').join(' | '));
}
console.log('changed', changed);
