#!/usr/bin/env node
'use strict';

/**
 * يبني src/catalog.json من فهرس كتبي (C:/Users/abdullah/kottby-books/index.json).
 * الاستخدام: node scripts/build-catalog.js [--index <path>] [--out <path>]
 */

const fs = require('node:fs');
const path = require('node:path');

const args = process.argv.slice(2);
const argOf = (flag, def) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : def);

const INDEX = argOf('--index', process.env.KOTTSY_DIR ? path.join(process.env.KOTTSY_DIR, 'index.json') : 'C:/Users/abdullah/kottby-books/index.json');
const OUT = argOf('--out', path.join(__dirname, '..', 'src', 'catalog.json'));

const ALIASES = {
  'انجليزي': 'اللغة الإنجليزية',
  'الانجليزي': 'اللغة الإنجليزية',
  'لغتي': 'لغتي',
  'دراسات اسلاميه': 'الدراسات الإسلامية',
  'الدراسات الاسلاميه': 'الدراسات الإسلامية',
  'المهارات الحياتيه والاسريه': 'المهارات الحياتية والأسرية',
  'المهارات الحياتيه': 'المهارات الحياتية والأسرية',
  'التربيه الفنيه': 'التربية الفنية',
  'التربيه البدنيه': 'التربية البدنية',
  'التربيه الصحيه والبدنيه': 'التربية الصحية والبدنية',
  'القران الكريم': 'القرآن الكريم',
  'القران الكريم وتفسيره': 'القرآن الكريم وتفسيره',
  'رياضيات': 'الرياضيات',
  'الرياضيات': 'الرياضيات',
  'علوم': 'العلوم',
  'العلوم': 'العلوم',
  'فيزياء': 'الفيزياء',
  'الفيزياء': 'الفيزياء',
  'كيمياء': 'الكيمياء',
  'الكيمياء': 'الكيمياء',
  'احياء': 'الأحياء',
  'الاحياء': 'الأحياء',
  'تقنيه رقميه': 'التقنية الرقمية',
  'التقنيه الرقميه': 'التقنية الرقمية',
  'تفكير ناقد': 'التفكير الناقد',
  'التفكير الناقد': 'التفكير الناقد',
  'دراسات اجتماعيه': 'الدراسات الاجتماعية',
  'الدراسات الاجتماعيه': 'الدراسات الاجتماعية',
  'لغه انجليزيه': 'اللغة الإنجليزية',
  'اللغه الانجليزيه': 'اللغة الإنجليزية',
  'حديث': 'الحديث',
  'الحديث': 'الحديث',
  'فقه': 'الفقه',
  'الفقه': 'الفقه',
  'توحيد': 'التوحيد',
  'التوحيد': 'التوحيد',
  'تجويد': 'التجويد',
  'التجويد': 'التجويد',
  'قران': 'القرآن الكريم',
};

const norm = (s) =>
  String(s || '')
    .replace(/[\u064B-\u0652\u0640]/g, '') // تشكيل وتطويل
    .replace(/[إأآا]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();

function canonical(name) {
  const n = norm(name);
  if (ALIASES[n]) return ALIASES[n];
  // اسم مثل "الكفايات اللغوية 1-1" → "الكفايات اللغوية"
  const base = name.replace(/\s*\d+(\s*[-–]\s*\d+)?\s*$/, '').trim();
  const nb = norm(base);
  if (ALIASES[nb]) return ALIASES[nb];
  return base || name;
}

function main() {
  const idx = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
  const stages = [];

  // أولوية العرض: الإملاء الأصح (همزات/تاء مربوطة) ثم الأكثر تكرارًا
  const score = (v) => (/[أإآةى]/.test(v) ? 2 : 0) + (/^ال/.test(v) ? 1 : 0);

  for (const st of idx.stages) {
    const groups = new Map(); // normKey → Map(variant → count)
    for (const sub of st.subjects || []) {
      const c = canonical(sub.name);
      if (!c) continue;
      const k = norm(c);
      if (!groups.has(k)) groups.set(k, new Map());
      const g = groups.get(k);
      g.set(c, (g.get(c) || 0) + 1);
    }
    const subjects = [...groups.entries()]
      .map(([, variants]) => {
        const list = [...variants.entries()];
        list.sort((a, b) => b[1] - a[1] || score(b[0]) - score(a[0]) || a[0].localeCompare(b[0], 'ar'));
        return { name: list[0][0], count: list.reduce((n, [, c]) => n + c, 0) };
      })
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ar'))
      .map((x) => x.name);

    stages.push({ code: st.code, name: st.name, stage: st.stage, grade: st.grade, subjects });
  }
  const out = { generatedAt: new Date().toISOString(), source: 'kottby.net', stages };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
  console.log('catalog →', OUT);
  for (const s of stages) console.log(`  ${s.code} ${s.name}: ${s.subjects.length} مادة — ${s.subjects.slice(0, 6).join(' · ')}${s.subjects.length > 6 ? ' …' : ''}`);
}

main();
