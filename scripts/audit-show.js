'use strict';
// يطبع عيّنات من ملاحظات التدقيق حسب النوع (للتحقق من الإيجابيات الكاذبة)
process.argv = process.argv.concat(['--samples']);
const origLog = console.log;
const out = [];
console.log = (...a) => out.push(a.join(' '));
require('./audit-content.js');
console.log = origLog;
const type = process.env.TYPE;
const n = Number(process.env.N || 10);
const lines = out.join('\n').split('\n');
let shown = 0;
for (let i = 0; i < lines.length; i++) {
  if (type && lines[i].startsWith('[' + type + ']')) {
    console.log(lines[i]);
    if (lines[i + 1] && lines[i + 1].startsWith('    ')) console.log(lines[i + 1]);
    if (++shown >= n) break;
  }
}
if (!type) console.log(out.join('\n'));
