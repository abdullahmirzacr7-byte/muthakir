'use strict';
/*
 * خطة المحتوى: يقرأ فهرس كتبي (index.json) + الفهارس المقروءة (toc/) + ملفات المحتوى القائمة
 * ويخرج: docs/content-plan.json + docs/content-plan.md (حالة كل مادة/فصل في كل صف)
 *   node scripts/studio/plan.js
 */
const fs = require('fs');
const path = require('path');
const REPO = 'C:/Users/abdullah/study-hub';
const IDX = 'C:/Users/abdullah/kottby-books/index.json';
const TOC = 'C:/Users/abdullah/kottby-books/toc';
const CONTENT = path.join(REPO, 'scripts/content');

const normAr = (s) => String(s || '').replace(/[أإآا]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\u064B-\u0652\u0640]/g, '').replace(/\s+/g, ' ').trim();
const slugOf = (s) => normAr(s).replace(/[^\u0621-\u064Aa-z0-9]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');

const BAN = [/التربية البدنية/, /التربية الفنية/, /المهارات الحياتية/, /المهارات المهنية/, /التربية الصحية/, /اللياقة والثقافة الصحية/, /^الفنون$/, /التربية الصحية والبدنية/];
const ALIAS = { 'الانجليزي': 'اللغة الإنجليزية', 'الإنجليزي': 'اللغة الإنجليزية', 'الأنجليزي': 'اللغة الإنجليزية', 'الدراسات الاسلامية': 'الدراسات الإسلامية', 'تلاوة القرآن الكريم وتجويده': 'تلاوة القرآن وتجويده', 'الدراسات الاجتماعية': 'الدراسات الاجتماعية' };
const canonical = (name) => {
  const clean = String(name || '').replace(/\s+/g, ' ').trim();
  for (const k of Object.keys(ALIAS)) if (normAr(k) === normAr(clean)) return ALIAS[k];
  return clean;
};

const idx = JSON.parse(fs.readFileSync(IDX, 'utf8'));
const entries = [];
for (const st of idx.stages) {
  const semOf = new Map();
  for (const subj of st.subjects) {
    const key = subj.semester || '';
    if (!semOf.has(key)) semOf.set(key, semOf.size === 0 ? 1 : 2);
    const name = canonical(subj.name);
    if (BAN.some((r) => r.test(name))) continue;
    const sem = semOf.get(key);
    entries.push({ stageCode: st.code, stageName: st.name, stageKind: st.stage, sem, kottbyName: subj.name, name, pageUrl: subj.pageUrl });
  }
}

// dedupe by stage+sem+name
const uniq = [];
const seen = new Set();
for (const e of entries) {
  const k = `${e.stageCode}|${e.sem}|${normAr(e.name)}`;
  if (seen.has(k)) continue;
  seen.add(k); uniq.push(e);
}

const out = [];
// المواد الموجودة فعلًا في scripts/content (المصدر: subject.name + subject.stage داخل الملف)
const existing = [];
for (const f of fs.readdirSync(CONTENT).filter((x) => x.endsWith('.json'))) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(CONTENT, f), 'utf8'));
    if (j.subject) existing.push({ file: f, name: j.subject.name || '', stage: j.subject.stage || '' });
  } catch {}
}
const existsBy = (stageName, name) => existing.find((x) => normAr(x.stage) === normAr(stageName) && normAr(x.name) === normAr(name));

for (const e of uniq) {
  const displayName = /\d/.test(e.name) ? e.name : `${e.name} (ف${e.sem})`;
  const targetFile = `scripts/content/${e.stageCode}-f${e.sem}-${slugOf(displayName)}.json`;
  const tocPath = path.join(TOC, `${e.stageCode}_s${e.sem}_${slugOf(e.kottbyName)}.json`);
  let tocOk = false, units = 0, lessons = 0;
  if (fs.existsSync(tocPath)) {
    try {
      const t = JSON.parse(fs.readFileSync(tocPath, 'utf8'));
      const us = (t.units || []).filter((u) => (u.lessons || []).length > 0);
      units = us.length; lessons = us.reduce((a, u) => a + u.lessons.length, 0);
      tocOk = lessons > 0;
    } catch {}
  }
  const doneFile = existsBy(e.stageName, displayName) || (e.sem === 1 ? existsBy(e.stageName, e.name) : null);
  out.push({ stageCode: e.stageCode, stageName: e.stageName, stageKind: e.stageKind, sem: e.sem, name: e.name, displayName, targetFile, kottbyName: e.kottbyName, tocOk, units, lessons, doneFile: doneFile ? 'scripts/content/' + doneFile.file : null, status: doneFile ? 'done' : tocOk ? 'ready' : 'no-toc' });
}

const stages = [...new Set(out.map((x) => x.stageCode))];
const summary = stages.map((sc) => {
  const rows = out.filter((x) => x.stageCode === sc);
  return { stageCode: sc, stageName: rows[0].stageName, total: rows.length, done: rows.filter((r) => r.status === 'done').length, ready: rows.filter((r) => r.status === 'ready').length, noToc: rows.filter((r) => r.status === 'no-toc').length };
});

fs.mkdirSync(path.join(REPO, 'docs'), { recursive: true });
fs.writeFileSync(path.join(REPO, 'docs/content-plan.json'), JSON.stringify({ generatedAt: new Date().toISOString(), total: out.length, summary, entries: out }, null, 1));

let md = `# خطة محتوى المناهج — كل الصفوف والفصلين\n\n> مُولَّد آليًا بـ \`node scripts/studio/plan.js\` — لا تُحرّره يدويًا (حدّثه بإعادة التوليد).\n> الحالة: ✅ مكتمل · 🟡 الفهرس جاهز وينتظر التأليف · ⬜ لا فهرس بعد\n> إجمالي المواد المطلوبة (بعد استثناء البدنية والفنية والحياتية والمهنية والصحية): **${out.length}** مادة/فصل.\n\n| الصف | المطلوب | مكتمل | جاهز للتأليف | بلا فهرس |\n|---|---|---|---|---|\n`;
for (const s of summary) md += `| ${s.stageName} | ${s.total} | ${s.done} | ${s.ready} | ${s.noToc} |\n`;
md += `| **المجموع** | **${summary.reduce((a, s) => a + s.total, 0)}** | **${summary.reduce((a, s) => a + s.done, 0)}** | **${summary.reduce((a, s) => a + s.ready, 0)}** | **${summary.reduce((a, s) => a + s.noToc, 0)}** |\n`;

const curStage = [...new Set(out.map((x) => x.stageCode))];
for (const sc of curStage) {
  const rows = out.filter((x) => x.stageCode === sc);
  md += `\n## ${rows[0].stageName} (${sc} — ${rows[0].stageKind})\n\n| الفصل | المادة | الوحدات | الدروس | الحالة | الملف |\n|---|---|---|---|---|---|\n`;
  for (const r of rows.sort((a, b) => a.sem - b.sem || a.name.localeCompare(b.name, 'ar'))) {
    const icon = r.status === 'done' ? '✅ مكتمل' : r.status === 'ready' ? '🟡 جاهز' : '⬜ بلا فهرس';
    md += `| ${r.sem} | ${r.displayName} | ${r.units} | ${r.lessons} | ${icon} | \`${r.targetFile}\` |\n`;
  }
}
fs.writeFileSync(path.join(REPO, 'docs/content-plan.md'), md);

console.log(JSON.stringify(summary, null, 1));
console.log('TOTAL', out.length, 'done', out.filter((x) => x.status === 'done').length, 'ready', out.filter((x) => x.status === 'ready').length, 'no-toc', out.filter((x) => x.status === 'no-toc').length);
