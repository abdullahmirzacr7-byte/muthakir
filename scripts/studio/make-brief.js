'use strict';
/*
 * استوديو المحتوى — يبني مساحة عمل وكيل لمادة واحدة:
 *   node scripts/studio/make-brief.js <stageCode> <semester 1|2> <kottbySubjectName>
 * يقرأ فهرس الوحدة من C:\Users\abdullah\kottby-books\toc ويُنشئ:
 *   <GEN>/<stageCode>/f<sem>/<slug>/BRIEF.md   — التعليمات الكاملة + الفهرس الحرفي
 *   <GEN>/<stageCode>/f<sem>/<slug>/config.json — إعداد الدمج (merge-subject.js)
 * ثم يطبع مسار المجلد وعدد الوحدات والدروس.
 */
const fs = require('fs');
const path = require('path');

const REPO = 'C:/Users/abdullah/study-hub';
const TOC_DIR = 'C:/Users/abdullah/kottby-books/toc';
const GEN = 'C:/Users/abdullah/AppData/Local/hermes/cache/scratch/gen';
const CATALOG = JSON.parse(fs.readFileSync(path.join(REPO, 'src/catalog.json'), 'utf8'));

const [stageCode, semArg, subjArg, partArg] = process.argv.slice(2);
if (!stageCode || !semArg || !subjArg) {
  console.error('الاستخدام: node scripts/studio/make-brief.js <stageCode> <semester> <kottbySubjectName>');
  process.exit(1);
}
const sem = Number(semArg);
const normAr = (s) => String(s || '').replace(/[أإآا]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\u064B-\u0652\u0640]/g, '').replace(/\s+/g, ' ').trim();
const slugOf = (s) => normAr(s).replace(/[^\u0621-\u064Aa-z0-9]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
const stage = CATALOG.stages.find((s) => s.code === stageCode);
if (!stage) { console.error('مرحلة غير معروفة: ' + stageCode); process.exit(1); }

const tocFile = path.join(TOC_DIR, `${stageCode}_s${sem}_${slugOf(subjArg)}.json`);
if (!fs.existsSync(tocFile)) { console.error('لا فهرس: ' + tocFile); process.exit(1); }
const toc = JSON.parse(fs.readFileSync(tocFile, 'utf8'));

const cleanTitle = (t) => String(t || '').replace(/^(شرح|حل)\s+/, '').replace(/^درس\s+/, '').replace(/\s+/g, ' ').trim();
const units = (toc.units || [])
  .map((u) => ({ title: cleanTitle(u.title), lessons: (u.lessons || []).map(cleanTitle).filter((x) => x.length > 2), unitOnly: !!u.unitOnly }))
  .filter((u) => u.lessons.length > 0);
const unitOnlyMode = units.length > 0 && units.every((u) => u.lessons.length === 1);

const ALIAS = { 'الانجليزي': 'اللغة الإنجليزية', 'الإنجليزي': 'اللغة الإنجليزية', 'الأنجليزي': 'اللغة الإنجليزية', 'الدراسات الاسلامية': 'الدراسات الإسلامية', 'تلاوة القرآن الكريم وتجويده': 'تلاوة القرآن وتجويده' };
const canonicalName = (n) => {
  for (const k of Object.keys(ALIAS)) if (normAr(k) === normAr(n)) return ALIAS[k];
  return String(n || '').replace(/\s+/g, ' ').trim();
};
// اسم المادة على المنصة: اسم كتبي (بعد توحيد الأسماء) حرفيًا إن حمل رقمًا (ثانوي)، وإلا مع لاحقة الفصل
const kottbyName = canonicalName(toc.subject || subjArg);
const hasCode = /\d/.test(kottbyName);
const displayName = hasCode ? kottbyName : `${kottbyName} (ف${sem})`;
const slug = slugOf(displayName);
const dir = path.join(GEN, stageCode, `f${sem}`, slug);
fs.mkdirSync(dir, { recursive: true });
const outFile = path.join(REPO, 'scripts/content', `${stageCode}-f${sem}-${slug}.json`).replace(/\\/g, '/');

const subject = {
  name: displayName,
  stage: stage.name,
  icon: /قرآن|تفسير|تجويد|تلاوة/.test(displayName) ? '📗' : /رياضيات|إحصاء|هندسة/.test(displayName) ? '📐' : /علوم|أحياء|كيمياء|فيزياء/.test(displayName) ? '🔬' : /لغتي|لغوية|أدبية|بلاغ|نقد|كتابة|قراء/.test(displayName) ? '📖' : /إنجليز|اللغة الإنجليزية/.test(displayName) ? '🔤' : /دراسات|تاريخ|جغراف|اجتماع/.test(displayName) ? '🌍' : /تقنية|رقمية|حاسب|ذكاء|برمج|بيانات/.test(displayName) ? '💻' : /إسلام|فقه|توحيد|حديث|عقيد/.test(displayName) ? '🕌' : '📘',
  color: '#0e6b50',
  description: `${displayName} — ${stage.name} مسارات، ${sem === 1 ? 'الفصل الدراسي الأول' : 'الفصل الدراسي الثاني'} (${units.length} ${units.length <= 10 ? 'وحدات' : 'وحدة'}): ملخصات واختبارات.`,
};

const config = {
  out: outFile,
  dir: '.',
  subject,
  units: units.map((_, i) => `unit${i + 1}.json`),
  monthly: units.map((_, i) => `monthly${i + 1}.json`),
  final: 'final.json',
};
fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(config, null, 1));

// جزء محدود لعامل واحد: "1-3" → config-part1-3.json
let partInfo = null;
if (partArg) {
  const mm = String(partArg).match(/^(\d+)-(\d+)$/);
  if (mm) {
    const a = Math.max(1, Number(mm[1])), b = Math.min(units.length, Number(mm[2]));
    const partCfg = {
      out: `${outFile.replace(/\.json$/, '')}-part-${a}-${b}.json`,
      dir: '.',
      subject,
      units: [],
      monthly: [],
    };
    for (let i = a; i <= b; i++) { partCfg.units.push(`unit${i}.json`); partCfg.monthly.push(`monthly${i}.json`); }
    fs.writeFileSync(path.join(dir, `config-part${a}-${b}.json`), JSON.stringify(partCfg, null, 1));
    partInfo = { from: a, to: b, config: `config-part${a}-${b}.json` };
  }
}

const tocText = units.map((u, i) => {
  const ls = u.lessons.map((l, k) => `   ${k + 1}. ${l}`).join('\n');
  return `**${i + 1}) ${u.title}** — ${u.lessons.length} دروسًا\n${ls}`;
}).join('\n\n');

const SAMPLE = `# علامات الترقيم
## الفكرة الأساسية
**علامات الترقيم** رموز تُوضع في الكتابة لتنظيم الكلام وتبيّن مواضع الوقف والوصل، فتُسهّل الفهم وتمنع اللَّبس.

## أهم القواعد
| العلامة | موضعها |
|---|---|
| الفاصلة (،) | بين الجمل القصيرة المترابطة |
| الفاصلة المنقوطة (؛) | بين جملتين إحداهما سبب للأخرى |
| النقطتان (:) | بعد القول وقبل التفصيل |

## مثال محلول
- قال المعلم: «العلم نور». (نقطتان بعد القول، وتنصيص للكلام المنقول) = **صحيحة**

## تنبيه مهم
- لا تُكرَّر علامة الاستفهام «؟؟»، ولا توضع الفاصلة قبل النقطة.

## مخطط الدرس
\`\`\`diagram
{"type":"cards","title":"مواضع علامات الترقيم","items":[{"title":"الفاصلة (،)","text":"بين الجمل القصيرة المتتابعة وبين أقسام الشرط"},{"title":"الفاصلة المنقوطة (؛)","text":"بين جملتين بينهما سبب ونتيجة"},{"title":"النقطتان (:)","text":"بعد القول وقبل التفصيل والتمثيل"}]}
\`\`\`

## أمثلة مشروحة
### مثال 1: ضبط علامة الترقيم
الجملة: رسب الطالب لأنه لم يجتهد
ما بعد «لأن» سبب لما قبله، فنضع فاصلة منقوطة = **رسب الطالب؛ لأنه لم يجتهد**
### مثال 2: الكلام المنقول
الجملة: قال المعلم العلم نور
بعد القول نقطتان، والكلام المنقول يوضع بين تنصيصين = **قال المعلم: «العلم نور»**`;

const unitOnlyNote = unitOnlyMode ? `
> **بنية خاصة — دروس على مستوى الوحدة:** لا تتوفر أسماء دروس فرعية لهذه المادة في هذا الفصل، لذلك **لكل وحدة درس واحد شامل** بعنوان موضوع الوحدة. اجعل محتواه ملخصًا غنيًّا يغطي الوحدة كاملة (1600–3000 حرفًا): فكرة عامة، مفاهيم/قواعد مرقّمة، جدول واحد على الأقل، مثال محلول، ثم \`## تنبيه مهم\`، ثم \`## مخطط الدرس\` و\`## أمثلة مشروحة\`. واختبار الدرس (4 أسئلة) والمراجعة (12) والشهري (20) تغطي محاور الوحدة كلها. لا تخترع عناوين دروس فرعية ولا تقسم الدرس.
` : '';

const brief = `# مهمة وكيل المحتوى — ${displayName} (${stage.name} — الفصل ${sem === 1 ? 'الأول' : 'الثاني'})

أنت وكيل تأليف محتوى لمنصة «مُذاكِر» التعليمية. ستؤلف محتوى مادة **${displayName}** لطلاب **${stage.name}** حسب منهج وزارة التعليم السعودية (مسارات)، بالعربية الفصحى وبأسلوب مبسّط يناسب عمر الطالب.

> **ملاحظة تنسيق مهمة:** قد يكلّفك المنسق بجزء من المادة فقط (وحدات محددة مثل 1–3). في هذه الحالة اكتب ملفات **وحداتك واختباراتها الشهرية فقط** (\`unitN.json\` و\`monthlyN.json\` للأرقام المطلوبة)، ولا تكتب غيرها من الوحدات ولا \`final.json\`، واستعمل للتحقق ملف الإعداد الجزئي \`config-partX-Y.json\` بدل \`config.json\`. أوامر المهمة تعلو على هذا الملف في تحديد النطاق.

## 1) مجلد عملك (اكتب فيه فقط)
\`${dir.replace(/\\/g, '/')}\`
${unitOnlyNote}

لا تعدّل أي ملف في مستودع المشروع ولا تستعمل الإنترنت ولا أي أداة أخرى؛ كل ما تحتاجه في هذا الملف.

## 2) طريقة العمل: ملفات صغيرة ثم تجميع (مهم جدًا)
لا تكتب ملف وحدة ضخمًا في نداء واحد (سيُقطع). اكتب **ملفًا صغيرًا لكل درس** داخل مجلد \`spool\`، ثم شغّل سكربت التجميع.

| الملف | المحتوى |
|---|---|
| \`spool/u1/_unit.json\` | \`{ "title":"عنوان الوحدة من الفهرس", "description":"وصف قصير للوحدة" }\` |
| \`spool/u1/d01.json\` … | كائن الدرس كاملًا: \`{ "title","isFree":false,"content","quiz":{"title","questions":[4]} }\` (D02, D03 … بالترتيب) |
| \`spool/u1/_review.json\` | \`{ "title","category":"review","passScore":50,"timeLimitMin":20,"questions":[12] }\` |
| \`spool/monthly1.json\` | \`{ "exam": { "title","category":"monthly","passScore":50,"timeLimitMin":30,"questions":[20] } }\` |
| \`spool/final.json\` | \`{ "exam": { "title","category":"final","passScore":60,"timeLimitMin":90,"questions":[40] } }\` |

(الوحدة رقم N تستعمل \`spool/uN/\` و\`spool/monthlyN.json\` بنفس رقمها.)

### شكل الدرس في \`spool/uN/dNN.json\`
\`\`\`json
{
 "title": "<عنوان الدرس حرفيًا من الفهرس>",
 "isFree": false,
 "content": "# <العنوان>\\n## الفكرة الأساسية\\n…\\n## مخطط الدرس\\n\`\`\`diagram\\n{…}\\n\`\`\`\\n\\n## أمثلة مشروحة\\n### مثال 1: …\\n…\\n### مثال 2: …",
 "quiz": { "title": "اختبار درس: <العنوان>", "questions": [ /* 4 أسئلة */ ] }
}
\`\`\`

### شكل السؤال
\`\`\`json
{ "type":"mcq", "text":"…", "options":["…","…","…","…"], "answer":1, "explanation":"…", "points":1 }
{ "type":"truefalse", "text":"…", "answer":true, "explanation":"…", "points":1 }
{ "type":"short", "text":"…", "answer":"بديل1|بديل2", "explanation":"…", "points":1 }
\`\`\`
- \`answer\` في \`mcq\` فهرس الخيار الصحيح من 0 إلى 3. نوّع موضع الإجابة الصحيحة بين الأسئلة (لا تجعلها دائمًا 0 أو 2).
- \`answer\` في \`truefalse\` قيمة منطقية true/false (نوّع: نحو الثلث فقط true).
- \`answer\` في \`short\`: إجابة قصيرة أو بدائل مفصولة بـ \`|\` (بلا نقاط أو حركات).
- كل سؤال له \`explanation\` قصيرة (سطر أو سطران) تشرح سبب الإجابة، و\`points: 1\`.

ثم بعد الانتهاء من جميع الملفات:
\`\`\`
node ${REPO.replace(/\\/g, '/')}/scripts/studio/assemble.js "${dir.replace(/\\/g, '/')}"
node ${REPO.replace(/\\/g, '/')}/scripts/studio/merge-subject.js "${dir.replace(/\\/g, '/')}/config.json"
\`\`\`
(إن كنت مكلّفًا بجزء من المادة فاستعمل \`config-partX-Y.json\` في أمر الدمج بدل \`config.json\`.)

## 3) قواعد المحتوى (إلزامية)
1. **العنوان حرفيًا من الفهرس** المرفق أدناه، وبنفس الترتيب، ولا تختلق دروسًا ولا تحذف درسًا. \`content\` يبدأ بـ \`# <عنوان الدرس>\`.
2. **طول \`content\` ${unitOnlyMode ? 'بين 1600 و3000 حرفًا' : 'بين 800 و2400 حرفًا'}** (المخطط والأمثلة المشروحة ضمنها): فكرة أساسية، قواعد/خطوات مرقّمة أو نقاطًا، جدول واحد على الأقل إن ناسب، مثال محلول، ثم \`## تنبيه مهم\` فيه أخطاء شائعة.
3. **في نهاية كل درس قسمان إلزاميان**:
   - \`## مخطط الدرس\` يتلوه كتلة \`\`\`diagram\` فيها **JSON صالح في سطر واحد** بأحد الأشكال: \`{"type":"flow","title":…,"steps":[{"title":…,"text":…},…]}\` أو \`{"type":"steps",…}\` أو \`{"type":"compare","title":…,"left":{"title":…,"points":[…]},"right":{"title":…,"points":[…]}}\` أو \`{"type":"cards","title":…,"items":[{"title":…,"text":…},…]}\` أو \`{"type":"cycle","title":…,"steps":[{"title":…,"text":…},…]}\` أو \`{"type":"timeline","title":…,"items":[{"title":…,"text":…},…]}\`.
   - \`## أمثلة مشروحة\` فيه مثالان: \`### مثال 1: <عنوان>\` و\`### مثال 2: <عنوان>\`، كل خطوة في سطر، وكل سطر حسابي/نتيجة ينتهي بـ \`= **النتيجة**\`.
4. **رياضيات وعلوم**: بلا LaTeX (\`\\\\( \` أو \`$$\` أو \`\\\\frac\` ممنوعة). استعمل رموز يونيكود الشائعة فقط: \`² ³ ⁴ √ ≤ ≥ ≠ ± × ÷ ∞ → ⇌ Δ ° ∠ ∥ ⊥ ≅ △\`. لا تستعمل رموزًا نادرة مثل \`ℝ aᵢⱼ Dₓ Aᵀ ⁿ√ ∛ ∜ bⁿ\` — اكتب \`ح\` و\`a(i,j)\` و\`Dx\` و\`n√\` و\`³√\` و\`b^n\`. في المصفوفات استعمل \`;\` بين الصفوف: \`[1 2; 3 4]\`.
5. **اللغة**: عربية فصحى سليمة، بلا أخطاء إملائية، همزة صحيحة، بلا تطويل (ـ) داخل الكلمة، بلا مسافات مزدوجة، مسافة بعد الفاصلة العربية «،» ولا مسافة قبل علامات الترقيم، وأرقام لاتينية فقط (0-9) بلا خلط مع الهندية (٠-٩).
6. **الأمانة العلمية**: معلومات صحيحة مطابقة للمنهج، ولا تذكر مصادر خارجية ولا تقارن بمناهج أخرى.

## 4) توزيع الأسئلة
- **اختبار الدرس**: 4 أسئلة بالضبط = 2 اختيار من متعدد + 1 صح/خطأ + 1 إجابة قصيرة. \`title\`: \`اختبار درس: <عنوان الدرس>\`.
- **\`review\` داخل ملف الوحدة**: \`{ "title":"نموذج مراجعة <رقم> — ${displayName} (<عنوان الوحدة>)", "category":"review", "passScore":50, "timeLimitMin":20, "questions":[12] }\` → 12 سؤالًا: 5 اختيار من متعدد + 3 صح/خطأ + 4 إجابة قصيرة، موزّعة على دروس الوحدة.
- **\`monthlyN.json\`**: \`{ "title":"الاختبار الشهري <الأول/الثاني/…> — ${displayName} (<عنوان الوحدة>)", "category":"monthly", "passScore":50, "timeLimitMin":30, "questions":[20] }\` → 20 سؤالًا: 10 اختيار من متعدد + 5 صح/خطأ + 5 إجابة قصيرة، من دروس الوحدة نفسها.
- **\`final.json\`**: \`{ "title":"الاختبار النهائي — ${displayName} (الوحدات 1–${units.length})", "category":"final", "passScore":60, "timeLimitMin":90, "questions":[40] }\` → 40 سؤالًا: 20 اختيار من متعدد + 10 صح/خطأ + 10 إجابة قصيرة، موزّعة بالتساوي على الوحدات ومتشابكة (لا تجمع أسئلة وحدة متتابعة).
- **لا تكرار حرفي** لنص أي سؤال بين الاختبارات أو داخل الاختبار نفسه، ولا سؤال يُحل بالنفي الغامض، ولا خيار «جميع ما سبق» ولا «لا شيء مما سبق».
- عند الإجابة القصيرة: لا تطلب أكثر من معلومة واحدة، واجعل الإجابة كلمة أو كلمتين.

## 5) الفهرس الحرفي (العناوين كما هي)
${tocText}

## 6) نموذج للأسلوب فقط (لا تنسخ أسئلته ولا محتواه)
${SAMPLE}

## 7) التحقق قبل الانتهاء (إلزامي)
بعد كتابة جميع الملفات شغّل أمر التجميع ثم أمر الدمج:
\`\`\`
node ${REPO.replace(/\\/g, '/')}/scripts/studio/assemble.js "${dir.replace(/\\/g, '/')}"
node ${REPO.replace(/\\/g, '/')}/scripts/studio/merge-subject.js "${dir.replace(/\\/g, '/')}/config.json"
\`\`\`
إن كنت مكلّفًا بجزء من المادة فاستعمل \`config-partX-Y.json\` في أمر الدمج. إن ظهرت أخطاء فأصلح الملفات ثم أعد التشغيل حتى يظهر \`OK — ${displayName} …\`. بعدها توقّف وأعد تقريرًا مختصرًا: عدد الوحدات والدروس والأسئلة، وأي درس صعب أو مصدر قلق.
`;

fs.writeFileSync(path.join(dir, 'BRIEF.md'), brief);
console.log(JSON.stringify({ dir: dir.replace(/\\/g, '/'), out: outFile, name: displayName, units: units.map((u) => u.title + ':' + u.lessons.length) }, null, 1));
