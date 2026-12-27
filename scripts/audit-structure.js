'use strict';
// ملخص بنية المحتوى: المواد، الوحدات، عناوين الدروس، الاختبارات
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, 'content');
for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  console.log(`\n=== ${d.subject.name} | ${d.subject.stage} | ${d.subject.icon} ${d.subject.color}`);
  console.log('وصف:', d.subject.description);
  d.units.forEach((u, i) => {
    console.log(`  ${i + 1}. ${u.title} — دروس: ${u.lessons.length} | ${u.lessons.map((l) => l.title + (l.isFree ? ' (مجاني)' : '')).join(' · ')}`);
  });
  const cats = {};
  for (const e of d.exams) cats[e.category] = (cats[e.category] || 0) + 1;
  console.log('  الاختبارات:', JSON.stringify(cats), '| النهائي:', (d.exams.find((e) => e.category === 'final') || {}).title);
}
