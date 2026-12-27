# مُذاكِر — ملف المشروع الكامل (خارطة المستقبل وما تبقّى)

> نسخة قابلة للإرسال لأي شخص أو وكيل ذكاء اصطناعي · آخر تحديث: 27 ديسمبر 2026
> هذا الملف يشرح المشروع، حالته الحالية، ما تبقّى، القرارات المطلوبة، وكيفية الإكمال دون معرفة مسبقة.

---

## 1) ما هو مُذاكِر؟

**مُذاكِر** منصة عربية (RTL) لمراجعة المناهج السعودية للطلاب:
- **ملخصات دروس** (وسط الطول) لكل مادة.
- **بنك أسئلة** لكل درس + **اختبارات**: تدريب على الدرس، **شهري (20 سؤالًا)**، **نهائي (40 سؤالًا)**، و**نماذج مراجعة** متعددة.
- **أوراق عمل PDF ومشاريع** (ميزة جاهزة في المنصة، ينقص المحتوى).
- **مساعد ذكي** (DeepSeek) يشرح ويولّد أسئلة، ملتزم بالمناهج وبنك الأسئلة الموجود في قاعدة البيانات.
- **نموذج الربح:** كل حساب جديد يحصل على **تجربة مجانية ٧ أيام بكل الميزات**، وبعدها يُقفل المحتوى المدفوع (تبقى الدروس المعلّمة «مجاني») حتى يُفعّل الطالب **رمز اشتراك (MZK-XXXX-XXXX-XXXX)**.
- **البيع:** رموز تُباع عبر **واتساب 0565985516** (لاحقًا: متجر ببوابة دفع). الأسعار تُعرض «عند التواصل».

**المستبعد نهائيًا من المحتوى:** التربية البدنية، التربية الفنية، المهارات الحياتية، التربية المهنية، التربية الصحية — حسب قرار صاحب المشروع.

---

## 2) الروابط والملفات المهمة

| العنصر | المكان |
|---|---|
| المشروع محليًا | `C:\Users\abdullah\study-hub` |
| المستودع (GitHub عام) | `https://github.com/abdullahmirzacr7-byte/muthakir` |
| الموقع المنشور (Render) | `https://muthakir.onrender.com` (PostgreSQL) |
| خارطة HTML | `docs/roadmap.html` و `Desktop\MUTHKIR-ROADMAP.html` |
| كتب المناهج (PDF) | `C:\Users\abdullah\kottby-books\` (فهرس `index.json` + 27 كتابًا منزّلًا حتى الآن) |
| محتوى الرياضيات 1-1 ف1 | `scripts/content/t1-math-1-1.json` |
| محتوى الرياضيات 1-2 (ثاني ثانوي ف1) | `scripts/content/t2-math-1-2.json` |
| محتوى الكيمياء 1-2 (ثاني ثانوي ف1) | `scripts/content/t2-chem-1-2.json` |
| محتوى الأحياء 1-2 (ثاني ثانوي ف1) | `scripts/content/t2-bio-1-2.json` |
| أسرار محلية (لا تُرسل/تُرفع) | `Desktop\render-env.txt` (Google/ADMIN) و `C:\Users\abdullah\render-env.txt` (يحتوي مفتاح DeepSeek باسم `DEEPSEEK`) |

> ⚠️ **لا تُرسل أي مفاتيح أو كلمات مرور** في المحادثات أو الملفات المُرسلة. عند الحاجة تُضاف من لوحة المدير → الإعدادات، أو من Render → Environment.

---

## 3) حالة المشروع الآن

| الجانب | الحالة | التفاصيل |
|---|---|---|
| الأساس التقني | ✅ | Node 26 + Express 5 · PostgreSQL على Render (`DATABASE_URL`) أو SQLite محليًا · 4 Migrations · CI على GitHub (SQLite + PostgreSQL + اختبار الترحيل) |
| الحسابات والجلسات | ✅ | تسجيل/دخول (scrypt) · جلسات 30 يومًا · **تسجيل Google (OAuth)** يعمل على الموقع |
| لوحة المدير (`/admin`) | ✅ | نظرة عامة وإحصاءات · المستخدمون (بحث + **إيقاف/تفعيل** + **مميز 30 يوم/إلغاء**) · **المحتوى** (مواد/وحدات/دروس + أوراق عمل/ملفات/مشاريع) · **الاختبارات** (إنشاء + محرر أسئلة) · **الرموز** (توليد/إيقاف/حذف) · الإعدادات (مدة التجربة + **المساعد الذكي**) |
| تجربة/اشتراك | ✅ | 7 أيام (`trialDays` قابل للتغيير) · paywall للدروس غير المجانية بعد الانتهاء · تفعيل الرمز يمدّد فوق المتبقي |
| المحتوى | 🟢 أول ثانوي ف1 مكتمل + ثاني ثانوي (3 مواد) | **11 مادة كاملة**: أول ثانوي ف1 (8 مواد) + **الرياضيات 1-2** (26 درسًا · 264 سؤالًا) + **الكيمياء 1-2** (28 درسًا · 362 سؤالًا) + **الأحياء 1-2** (9 فصول · 20 درسًا · 390 سؤالًا) — الإجمالي **229 درسًا · 374 اختبارًا · 3,326 سؤالًا** — كلها منشورة على Render |
| تجربة الطالب | ✅ | تقدمي (نسبة إكمال + تحليل نقاط الضعف) · بحث داخلي · وضع ليلي · PWA · تنبيه انتهاء الاشتراك · بطاقات الدروس بجداول مساندة |
| لوحة المدير (إضافات) | ✅ | استيراد JSON من الواجهة + تصدير نسخة لكل مادة/لكل المحتوى + إحصاءات محتوى ومحاولات |
| صفحات قانونية وSEO | ✅ | `/terms` · `/privacy` · `robots.txt` · `sitemap.xml` · ترويسات أمان |
| الاختبارات | ✅ | 3 أنواع (اختيار متعدد · صح/خطأ · إجابة قصيرة بتصحيح ذكي يطبّع العربي) · شرح لكل سؤال · مؤقّت · تصنيفات: `practice` تدريب · `monthly` شهري · `final` نهائي · `review` نموذج مراجعة · محاولات + صفحة «نتائجي» |
| المساعد الذكي | ✅ مفعّل | DeepSeek — المفتاح محفوظ في إعدادات الموقع (Render + محلي) · **للمشتركين المميزين افتراضيًا** (`proOnly`) · محادثة قصيرة (آخر 6 رسائل) · حد 25 رسالة/5 دقائق · سياق: مواد المنصة + الدرس + أسئلة الدرس |
| كتب المناهج | 🟡 | فهرس كتبي: 12 مرحلة · 302 كتاب · 148 PDF مباشر · **27 كتابًا منزّلًا (3.4GB)** منها كل كتب أول ثانوي ف1 · الباقي قيد التحميل (سكربت) |
| صفحة الأسعار | ✅ | `/pricing` عامة: التجربة + المميز + واتساب **0565985516** + «الأسعار عند التواصل» |
| الاختبارات الآلية | ✅ | `smoke` 19 · `test-content` 30 · `test-quiz` 25 · `test-users` 17 · `test-insights` 31 · CI أخضر |

---

## 4) البنية التقنية

```
study-hub/
├─ server.js                الخادم (Express): الجلسات، auth، OAuth، إدارة، المسارات العامة
├─ src/
│  ├─ db.js                 طبقة بيانات مزدوجة: PostgreSQL (pg pool) أو SQLite (node:sqlite) — استعلامات ? تُحوَّل إلى $n
│  ├─ auth.js               scrypt + جلسات (كوكي HttpOnly) + userFromToken (يجلب trial_ends_at)
│  ├─ oauth.js              Google/Apple/Microsoft/GitHub
│  ├─ access.js             منطق الاشتراك: trial / full / expired · extendExpiry
│  ├─ settings.js           جدول settings (key/value)
│  ├─ catalog.js + catalog.json   كتالوج 12 مرحلة و71 مادة (للاختيارات في لوحة المدير)
│  ├─ quiz.js               بناء الأسئلة + التصحيح + تطبيع النص العربي
│  ├─ assistant.js          DeepSeek client + system prompt + platformContext
│  ├─ content-import.js     استيراد محتوى JSON (مادة → وحدات → دروس → اختبارات → أسئلة)
│  ├─ update.js             تحديث تلقائي محليًا من GitHub (معطّل على Render)
│  └─ routes/
│     ├─ content.js         للطالب: overview · subjects · lessons · complete · materials · files/:id · me/attempts
│     ├─ admin-content.js   للمدير: subjects/units/lessons/materials CRUD + import/extract (PDF/Word) + content/import (JSON)
│     ├─ quizzes.js         للطالب: قائمة (بالتصنيف/المادة/الدرس) · تفاصيل (بدون إجابات) · submit · attempts
│     ├─ admin-quizzes.js   للمدير: quizzes/questions CRUD
│     ├─ billing.js         redeem (طالب) + codes CRUD + settings + subscribers (مدير)
│     └─ assistant.js       status · chat (طالب) · admin assistant settings/test
├─ migrations/              001_init · 002_content · 003_quizzes · 004_quiz_categories (PostgreSQL)
├─ public/                  index.html (دخول) · app.html (طالب) · admin.html (مدير) · pricing.html + css/style.css + js/{auth,app,admin}.js
├─ scripts/
│  ├─ smoke.js · test-content.js · test-quiz.js · test-users.js   اختبارات API
│  ├─ seed-content.js       استيراد محتوى JSON من الطرفية
│  ├─ fetch-kottby-books.js زاحف كتبي + تحميل PDF (--index / --download / --download-only / DL_ONLY=t1 DL_CONC=4)
│  ├─ build-catalog.js      يبني src/catalog.json من index.json
│  ├─ create-admin.js · migrate-sqlite-to-pg.js · restart.js · self-update.js
│  └─ content/t1-math-1-1.json   محتوى الرياضيات 1-1 ف1 (القالب المرجعي)
└─ docs/                    PROJECT_PROGRESS.md · POSTGRES.md · BOOKS.md · ROADMAP.md · roadmap.html
```

**الجداول:** `users` (role, plan, plan_expires_at, trial_ends_at, is_active) · `sessions` · `codes` · `code_redemptions` · `oauth_accounts` · `settings` · `subjects` · `units` · `lessons` · `files` (BYTEA) · `materials` (worksheet/file/link/project, is_pro, steps) · `lesson_progress` · `quizzes` (category, time_limit_min, pass_score, is_pro) · `questions` (type, options JSON, answer JSON, explanation, points) · `quiz_attempts` (answers JSON, percent, passed).

**متغيرات البيئة:** `DATABASE_URL` (PostgreSQL) · `BASE_URL` (اختياري) · `ADMIN_EMAIL`/`ADMIN_PASSWORD`/`ADMIN_NAME` · `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` · `DEEPSEEK_API_KEY` · `PGSSL` · `AUTO_UPDATE` · `ASSISTANT_BASE_URL` (للاختبار).

---

## 5) التشغيل والاختبار

```bash
cd C:\Users\abdullah\study-hub
npm start                                  # محليًا على SQLite: http://localhost:3000
ADMIN_EMAIL=admin@muthakir.app ADMIN_PASSWORD=... npm run smoke
npm run test:content && npm run test:quiz && npm run test:users
node scripts/seed-content.js scripts/content/t1-math-1-1.json   # استيراد محتوى (محليًا)
node scripts/fetch-kottby-books.js --download-only              # إكمال تحميل الكتب
node scripts/build-catalog.js                                   # تحديث كتالوج المراحل/المواد
```

- **Android/iOS غير موجود؛** الواجهة ويب (RTL) — تأكد من تجربة الجوال.
- **النشر:** Push إلى `main` → GitHub Actions (CI) → Render ينشر تلقائيًا.
- **استيراد محتوى للإنتاج:** `POST https://muthakir.onrender.com/api/admin/content/import` (جلسة مدير) بالجسم `{ "content": <ملف JSON>, "keep": false }` — يستبدل محتوى المادة المذكورة فقط.

---

## 6) صيغة محتوى JSON (القالب المرجعي)

```jsonc
{
  "subject": { "name": "الرياضيات 1-1", "stage": "الأول الثانوي", "icon": "📐", "color": "#4f46e5", "description": "..." },
  "units": [
    { "title": "الفصل الأول: التبرير والبرهان", "description": "...",
      "lessons": [
        { "title": "التبرير الاستقرائي والتخمين", "isFree": true,
          "content": "# عنوان\n## عنوان فرعي\n- نقطة\n**عريض**\nنص...",
          "quiz": { "title": "اختبار درس: ...", "questions": [
            { "type": "mcq", "text": "...", "options": ["أ","ب","ج","د"], "answer": 0, "explanation": "..." },
            { "type": "truefalse", "text": "...", "answer": true, "explanation": "..." },
            { "type": "short", "text": "...", "answer": "بديل1|بديل2", "explanation": "..." }
          ] } } ] } ],
  "exams": [
    { "title": "الاختبار الشهري الأول — ...", "category": "monthly", "passScore": 50, "timeLimitMin": 30, "questions": [ /* 20 */ ] },
    { "title": "الاختبار النهائي — ...", "category": "final", "passScore": 60, "timeLimitMin": 60, "questions": [ /* 40 */ ] },
    { "title": "نموذج مراجعة 1 — ...", "category": "review", "passScore": 50, "timeLimitMin": 20, "questions": [ /* 10 */ ] }
  ]
}
```

- `answer` للاختيار المتعدد = **فهرس الخيار الصحيح (0-based)** · لصح/خطأ = `true/false` · للإجابة القصيرة = نص (بدائل مفصولة بـ `|`).
- التصحيح يطبّع النص العربي (همزات/تاء مربوطة/تشكيل/مسافات) قبل المقارنة.
- **الدرس الأول في كل مادة `isFree: true`** (معاينة مجانية).

---

## 7) ما تبقّى (خارطة الطريق)

### أ) المحتوى — **الأولوية الأولى** 🟡
| # | البند | ملاحظات |
|---|---|---|
| أ1 | ~~بقية فصول الرياضيات 1-1~~ ✅ **مكتمل**: الفصل 2 «التوازي والتعامد» (6) · 3 «المثلثات المتطابقة» (7) · 4 «العلاقات في المثلث» (6) + شهري لكل فصل + مراجعة لكل فصل + نهائي 40 للفصول الأربعة | 27 درسًا · 288 سؤالًا في `scripts/content/t1-math-1-1.json` |
| أ2 | ~~بقية مواد أول ثانوي (ف1)~~ ✅ **مكتمل**: الكيمياء 1 (18 درسًا · 262 سؤالًا) · الأحياء 1 (20 · 360) · الكفايات اللغوية 1-1 (12 · 238) · القرآن الكريم وتفسيره (25 · 440) · اللغة الإنجليزية 1-1 (24 · 376) · التقنية الرقمية 1 (13 · 182) · التفكير الناقد (16 · 164) | ملفات المصدر: `scripts/content/t1-*.json` — كلها منشورة على Render ومستوردة عبر الـ API |
| أ2-ب | ~~الرياضيات 1-2 (الثاني الثانوي — ف1)~~ ✅ **مكتمل** | الفصول 1–4: الدوال والمتباينات (6) · المصفوفات (5) · كثيرات الحدود ودوالها (8) · العلاقات والدوال العكسية والجذرية (7) — 26 درسًا · 4 شهري · 4 نماذج مراجعة · نهائي 40 (264 سؤالًا) · `scripts/content/t2-math-1-2.json` · منشورة على Render |
| أ2-ج | ~~الكيمياء 1-2 (الثاني الثانوي — ف1)~~ ✅ **مكتمل** | الفصول 1–7: الإلكترونات في الذرات (3) · الجدول الدوري والتدرج (3) · المركبات الأيونية والفلزات (4) · الروابط التساهمية (5) · الحسابات الكيميائية (6) · حالات المادة (4) · الغازات (3) — 28 درسًا · 7 شهري · 7 مراجعات · نهائي 40 (362 سؤالًا) · `scripts/content/t2-chem-1-2.json` · منشورة على Render |
| أ2-د | ~~الأحياء 1-2 (الثاني الثانوي — ف1)~~ ✅ **مكتمل** | الفصول 1–9: شوكيات الجلد واللافقاريات الحبلية (2) · الأسماك والبرمائيات (2) · الزواحف والطيور (2) · الثدييات (2) · مقدمة في النباتات (3) · تركيب النبات (2) · التكاثر في النباتات الزهرية (2) · تركيب الخلية (2) · الطاقة الخلوية (3) — 20 درسًا · 9 شهري · 9 مراجعات · نهائي 40 (390 سؤالًا) · `scripts/content/t2-bio-1-2.json` · منشورة على Render |
| أ2-هـ | بقية مواد الثاني الثانوي (ف1) | الفيزياء 2 (6 فصول · 13 درسًا — قيد التوليد) · الكفايات اللغوية 2-1 (5 وحدات · 13 درسًا) · التقنية الرقمية 2 · التوحيد 1 · الحديث 2 · التاريخ · القراءات 1 — كتبها منزّلة في `kottby-books/t2` |
| أ3 | الفصل الدراسي الثاني | كتب ف2 في كتبي **بلا PDF مباشر** (تحيل لعين/مدرستي) → يحتاج مصدرًا بديلًا أو توليدًا من المنهج |
| أ4 | المراحل التالية | ثاني ثانوي ← ثالث ثانوي ← المتوسط ← الابتدائي (كتبها تُحمَّل بنفس السكربت) |
| أ5 | أوراق عمل PDF + مشاريع | الميزة جاهزة في الموقع (رفع ملف/رابط/مشروع بخطوات) — ينقص إعداد المحتوى |
| أ6 | نماذج المراجعة | ✅ لكل وحدة/فصل نموذج مراجعة (10 أسئلة): 6 رياضيات · 5 كيمياء · 8 أحياء · 5 كفايات · 10 قرآن · 12 إنجليزي · 3 تقنية · 2 تفكير ناقد = **51 نموذجًا** + 45 اختبارًا شهريًا |

**ملاحظة تقنية عن الكتب:** PDF كتب المناهج ضخم (60–240MB/كتاب) وغالبًا **نصوصه المستخرجة مشوّهة** (ligatures عربية) — التحقق من النص قبل الاعتماد عليه؛ الاعتماد الأفضل على معرفة المنهج + الفهرس (فصول/دروس) من صفحات كتبي.

### ب) المساعد الذكي (مفعّل ✅ — تحسينات)
- ربطه بكل بنك الأسئلة عبر بحث/استرجاع (حاليًا: أسئلة الدرس + قائمة المواد).
- مراجعة جودة الردود على عيّنة وضبط الطول/الأسلوب.
- إحصاءات استخدام + حد يومي/شهري (تحكم بالتكلفة).

### ج) الاشتراكات والبيع 🟡
- تحديد الأسعار والمدد (شهر/فصل/سنة) إن أردت عرضها.
- تنبيه قبل انتهاء الاشتراك داخل لوحة الطالب.
- مستقبلًا: **متجر إلكتروني** ببوابة دفع (مدى/Apple Pay) يصدر الرموز تلقائيًا · تقارير مشتركين وتصدير CSV.
- نموذج طلب رمز (اسم/صف/مادة) يُرسل عبر واتساب.

### د) تجربة الطالب
- نسبة إكمال لكل مادة/درس · تحليل نقاط الضعف (أقل الأسئلة درجة) · المفضلة · **بطاقات مراجعة Flashcards** · وضع ليلي · تحسين الجوال + **PWA** · بحث داخلي.

### هـ) لوحة المدير
- زر رفع JSON للاستيراد من الواجهة (الـ API موجود) · إحصائيات أعمق (تسجيلات/محاولات/أكثر المواد) · تصدير بنك الأسئلة JSON · سجل نشاط.

### و) الجودة والأمان
- **نسخة احتياطية دورية** لقاعدة Render (`pg_dump`) + خطة استعادة · مراجعة أمنية أخيرة (rate-limit، صلاحيات، XSS) · مراقبة أخطاء · مراجعة لغوية/علمية للمحتوى.

### ز) الهوية والنشر (اختياري)
- دومين مخصص · شعار وهوية · صفحة هبوط تسويقية · شروط الاستخدام وسياسة الخصوصية · SEO (title/description/sitemap).

### ح) أفكار مستقبلية
- تطبيق أندرويد/iOS · لوحات معلمين/مدارس · نقاط وشهادات ومسابقات · بطاقات مطبوعة وتقارير PDF للطالب.

---

## 8) القرارات المطلوبة من صاحب المشروع

| # | السؤال | اقتراح |
|---|---|---|
| 1 | المادة التالية بعد الرياضيات 1-1؟ | الكيمياء 1 ثم الأحياء 1 |
| 2 | هل نعرض أسعارًا وماهي؟ (شهر/فصل/سنة) | «تواصل معنا» حاليًا، أو أرقام محددة |
| 3 | عدد نماذج المراجعة لكل مادة؟ | 5 نماذج × 10–15 سؤالًا |
| 4 | دومين خاص؟ | نعم للاحتراف |
| 5 | متجر ببوابة دفع أم واتساب كافٍ الآن؟ | واتساب الآن، والدفع لاحقًا |
| 6 | نُبقي الدروس الأولى مجانية للجميع؟ | نعم (معاينة تسويقية) |

---

## 9) قواعد ثابتة (لا تُخالف)

1. **المحتوى بالعربية** وموجّه للمنهج السعودي (مسارات/مراحل).
2. **لا تُضاف** التربية البدنية/الفنية/الحياتية/المهنية/الصحية.
3. الاختبارات: **شهري 20 سؤالًا · نهائي 40 سؤالًا · نماذج مراجعة متعددة** · تصنيف `category` إلزامي.
4. **المساعد الذكي للمشتركين المميزين** (`assistant.proOnly = '1'`)، ملتزم بالمناهج وبنك الأسئلة، محادثة قصيرة.
5. الأسعار تُعرض «عند التواصل» + واتساب 0565985516.
6. **لا مفاتيح/كلمات مرور** في الكود أو المستودع أو الملفات المُرسلة (تُحفظ في settings أو env).
7. أي تعديل: CI يجب أن يبقى أخضر + اختبارات `smoke/test-content/test-quiz/test-users` ناجحة.
8. استيراد المحتوى يستبدل **المادة المذكورة فقط** (`keep=false`) — لا يمس بقية المواد.
9. لا تحذف/تعطّل مزود Google OAuth أو حساب المدير (`admin@muthakir.app`).

---

## 10) جدول زمني مقترح

| المرحلة | المحتوى | الوقت التقديري |
|---|---|---|
| 1 | ~~بقية فصول الرياضيات 1-1 (2–4) + تحديث النهائي~~ ✅ تمّت | — |
| 2 | الكيمياء 1 + الأحياء 1 | جلستان |
| 3 | بقية مواد أول ثانوي ف1 (كفايات، قرآن، إنجليزي، تقنية، تفكير ناقد) | 3–4 جلسات |
| 4 | أوراق عمل/مشاريع + نماذج مراجعة أكثر | جلسة |
| 5 | تحسينات تجربة الطالب (تقدّم، نقاط ضعف، وضع ليلي، PWA) | جلستان |
| 6 | لوحة المدير + نسخ احتياطي + مراجعة أمنية | جلستان |
| 7 | المراحل التالية (ثاني ثانوي ← ثالث ثانوي ← متوسط ← ابتدائي) — **بدأت**: الرياضيات 1-2 ✅ · الكيمياء 1-2 ✅ · الأحياء 1-2 ✅ | بالتتابع |
| 8 | بقية ثاني ثانوي ف1: الفيزياء 2 (قيد التوليد) · الكفايات اللغوية 2-1 · التقنية الرقمية 2 · التوحيد 1 · الحديث 2 · التاريخ · القراءات 1 | جلستان لكل مادة (توليد متوازٍ) |

---

## 11) Agent quick-start (English)

- **Goal:** complete curriculum content (summaries + question banks + monthly 20 / final 40 / review models) and product polish for Muthakir.
- **Repo:** `github.com/abdullahmirzacr7-byte/muthakir` · **Live:** `muthakir.onrender.com` (Render · PostgreSQL via `DATABASE_URL`).
- **To add content:** copy `scripts/content/t1-math-1-1.json`, write a new JSON with the same schema, then run `node scripts/seed-content.js <file>` locally (or POST `{content}` to `/api/admin/content/import` with an admin session on production). `keep:false` rebuilds only that subject.
- **Tests (must pass):** `npm run smoke`, `npm run test:content`, `npm run test:quiz`, `npm run test:users` (env: `SMOKE_BASE`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`).
- **CI:** GitHub Actions on push to `main` → Render auto-deploys.
- **Never:** commit secrets (`data/`, `.env` are gitignored), add PE/art subjects, put prices hardcoded on `/pricing` (keep WhatsApp contact 0565985516), open the AI assistant to non-pro users by default.
- **DB migrations:** `migrations/*.sql` applied automatically at boot (`schema_migrations` table). SQLite dev needs the mirrored schema block in `src/db.js`.
- **Key files:** `src/content-import.js`, `src/quiz.js`, `src/access.js`, `src/assistant.js`, `src/routes/*`, `public/js/app.js` (student SPA with hash routes: `#/`, `#/subject/:id`, `#/lesson/:id`, `#/quizzes`, `#/quiz/:id`, `#/results`, `#/materials`, `#/assistant`), `public/js/admin.js` (admin tabs: overview/content/codes/settings).

---

*آخر تحديث لهذا الملف: 27 ديسمبر 2026 · إضافة الرياضيات 1-2 والكيمياء 1-2 والأحياء 1-2 (ثاني ثانوي ف1) — 11 مادة · 229 درسًا · 3,326 سؤالًا ← (أضِف التزامك الجديد هنا بعد أي عمل)*
