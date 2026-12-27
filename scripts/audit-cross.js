'use strict';
// تكرار الأسئلة بين الاختبارات + اتساق الإجابة القصيرة مع الشرح + اختلال أطوال الخيارات
const fs = require('node:fs');
const path = require('node:path');
const DIR = path.join(__dirname, 'content');
const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const normKey = (s) => norm(s).toLowerCase().replace(/[\p{P}\p{S}]/gu, ' ').replace(/\s+/g, ' ');

const summary = {};
const add = (name, type, detail) => { (summary[name] = summary[name] || {}); (summary[name][type] = summary[name][type] || []); summary[name][type].push(detail); };

for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith('.json')).sort()) {
  const d = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
  const name = d.subject.name;
  const items = [];
  for (const u of d.units) for (const l of u.lessons) for (const q of (l.quiz && l.quiz.questions) || []) items.push({ src: 'درس', where: l.title, q });
  for (const e of d.exams) for (const q of e.questions) items.push({ src: e.category, where: e.title, q });

  // 1) تكرار نص السؤال: أين يتكرر؟
  const map = new Map();
  for (const it of items) {
    const k = normKey(it.q.text);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(it);
  }
  let dupFinal = 0, dupOther = 0;
  for (const [k, list] of map) {
    if (list.length < 2) continue;
    const srcs = [...new Set(list.map((x) => x.src))];
    const hasFinal = srcs.includes('final');
    const detail = `${list[0].q.text.slice(0, 70)} — في: ${list.map((x) => x.src).join(', ')}`;
    if (hasFinal) { dupFinal++; add(name, 'سؤال في النهائي مكرر حرفيًا', detail); }
    else { dupOther++; add(name, 'سؤال مكرر بين اختبارات', detail); }
  }

  // 2) الإجابة القصيرة: هل الشرح يذكر الإجابة؟
  for (const it of items) {
    const q = it.q;
    if (q.type !== 'short' || typeof q.answer !== 'string') continue;
    const first = q.answer.split('|')[0].trim();
    if (!first) continue;
    const ex = normKey(q.explanation);
    const key = normKey(first);
    const tokens = key.split(' ').filter((w) => w.length >= 3);
    if (!tokens.length) continue;
    const hit = tokens.some((t) => ex.includes(t));
    if (!hit) add(name, 'إجابة قصيرة: الشرح لا يذكر الإجابة', `${it.where} › ${q.text.slice(0, 55)} — الإجابة: ${first.slice(0, 40)} — الشرح: ${q.explanation.slice(0, 70)}`);
  }

  // 3) فرق طول الخيار الصحيح عن أقصر خيار (تلميح غير مقصود)
  for (const it of items) {
    const q = it.q;
    if (q.type !== 'mcq' || !Array.isArray(q.options) || q.options.length !== 4) continue;
    const lens = q.options.map((o) => String(o).length);
    const correct = lens[q.answer];
    const others = lens.filter((_, i) => i !== q.answer);
    const avgOther = others.reduce((a, b) => a + b, 0) / 3;
    if (correct >= 45 && correct > avgOther * 2.4) {
      add(name, 'الخيار الصحيح أطول بكثير (تلميح)', `${it.where} › ${q.text.slice(0, 50)} — طول الصحيح ${correct} مقابل متوسط ${Math.round(avgOther)}`);
    }
  }

  const counts = {};
  for (const [t, list] of Object.entries(summary[name] || {})) counts[t] = list.length;
  console.log(`■ ${name}: ${JSON.stringify(counts)}`);
}

console.log('\n--- عيّنات ---');
for (const [name, types] of Object.entries(summary)) {
  for (const [t, list] of Object.entries(types)) {
    console.log(`\n[${t}] ${name} (${list.length})`);
    for (const x of list.slice(0, Number(process.env.N || 3))) console.log('   - ' + x);
  }
}
