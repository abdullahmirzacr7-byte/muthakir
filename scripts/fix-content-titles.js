'use strict';
// توحيد عنوان المحتوى (# ...) مع عنوان الدرس في الحالات المختلفة
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, 'content');
let total = 0;
for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
  const fp = path.join(DIR, f);
  const d = JSON.parse(fs.readFileSync(fp, 'utf8'));
  let n = 0;
  for (const u of d.units) for (const l of u.lessons) {
    const lines = String(l.content || '').split('\n');
    if (!lines.length || !/^#\s+/.test(lines[0])) continue;
    const head = lines[0].replace(/^#\s+/, '').trim();
    if (head === l.title) continue;
    const variants = [
      head.replace(/^\d+-\d+\s+/, ''),
      head.replace(/^(Vocabulary & Reading|Grammar & Language Use)\s+—\s+(.+)$/, '$2 — $1'),
    ];
    if (variants.includes(l.title) || head.includes(l.title) || l.title.includes(head.replace(/^ال/, 'ال'))) {
      lines[0] = '# ' + l.title;
      l.content = lines.join('\n');
      n++;
      console.log(`- ${d.subject.name} › «${head}» → «${l.title}»`);
    }
  }
  if (n) { fs.writeFileSync(fp, JSON.stringify(d, null, 1)); total += n; }
}
console.log('عناوين موحّدة:', total);
