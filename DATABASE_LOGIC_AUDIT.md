# تدقيق منطق قاعدة البيانات — مُذاكِر (study-hub)

> **نطاق التدقيق:** مراجعة قراءة فقط (بدون تعديل أي ملف، وبدون أي استعلام كتابة على أي قاعدة بيانات).
> المصادر: `src/db.js` (395 سطرًا)، `migrations/001–004.sql`، `src/routes/*`، `src/access.js`، `src/quiz.js`، `src/content-import.js`، `server.js`، `src/catalog.js + catalog.json`.
> فُحصت قاعدة SQLite المحلية `data/muthakir.db` **بقراءة فقط** عبر `node:sqlite` بوضع `readOnly` (استعلامات SELECT فقط)، ونتائجها موثّقة أدناه كأدلة.

---

## 1) مخطط الجداول وعلاقاتها

### 1.1 الجداول (16 جدولًا + `sqlite_sequence`)

| الجدول | الغرض | المفاتيح الرئيسية |
|---|---|---|
| `users` | المستخدمون (طالب/أدمن) | `id` PK، `email` UNIQUE |
| `sessions` | جلسات الكوكي | `token_hash` PK |
| `codes` | رموز الاشتراك MZK- | `code` UNIQUE |
| `code_redemptions` | سجل تفعيل الرموز | UNIQUE(code_id, user_id) |
| `oauth_accounts` | حسابات الدخول الاجتماعي | UNIQUE(provider, provider_user_id) |
| `settings` | إعدادات key/value | `key` PK |
| `subjects` | المواد الدراسية (المرحلة حقل نص فيها) | `id` PK |
| `units` | الوحدات | FK → subjects |
| `lessons` | الدروس | FK → units |
| `files` | الملفات المرفوعة (BLOB داخل القاعدة) | FK → users (uploaded_by) |
| `materials` | أوراق عمل/ملفات/روابط/مشاريع | FK → subjects، lessons، files |
| `quizzes` | الاختبارات (بتصنيفات) | FK → subjects، lessons (كلاهما قابلان لـ NULL) |
| `questions` | بنك الأسئلة | FK → quizzes |
| `quiz_attempts` | محاولات الطلاب | FK → quizzes، users |
| `lesson_progress` | إتمام الدروس | UNIQUE(user_id, lesson_id) |

### 1.2 شجرة العلاقات (ON DELETE)

```
users ─┬─< sessions            ON DELETE CASCADE
       ├─< oauth_accounts      CASCADE
       ├─< code_redemptions    CASCADE
       ├─< quiz_attempts       CASCADE
       ├─< lesson_progress     CASCADE
       └─< files.uploaded_by   SET NULL

subjects ─┬─< units              CASCADE ──< lessons  CASCADE
          ├─< materials          CASCADE          └─< lesson_progress CASCADE
          ├─< quizzes.subject_id SET NULL
          └─< questions → quizzes → quiz_attempts  CASCADE (سلسلة)

lessons ─┬─< materials.lesson_id  SET NULL
         └─< quizzes.lesson_id    SET NULL

codes ─┬─< code_redemptions  CASCADE
       └─ created_by → users  SET NULL

files ──< materials.file_id   SET NULL
```

سلسلة الحذف الأخطر: **حذف `subjects`** ← CASCADE للوحدات والدروس و`lesson_progress` و`materials`، وSET NULL لـ `subject_id` في الاختبارات. و**حذف `quizzes`** ← CASCADE للأسئلة **وللمحاولات `quiz_attempts`** (فقدان سجل الطلاب — انظر §5).

### 1.3 الجداول الناقصة (فجوات تصميمية)

1. **لا يوجد جدول `stages`/`grades`**: المرحلة مخزّنة كنص حر `subjects.stage`، بينما الكتالوج (`catalog.json`: 12 مرحلة، 171 مدخل مادة) موجود في ملف JSON منفصل بلا أي ارتباط قاعدي (لا FK، لا code مخزّن). أي حرف مخالف يفصل المادة عن مجموعتها (دليل حي في §7).
2. **لا يوجد تخزين للفصل الدراسي إطلاقًا**: لا عمود `semester/term` في أي جدول. أقرب بديل هو `quizzes.category` (monthly/final) لكنه تصنيف اختبار لا فصل دراسي.
3. **لا يوجد ربط المستخدم بصفّه**: `users` بلا عمود `grade/stage`، فالطالب يرى كل المراحل ويصفّيها يدويًا، و`/api/me/insights` يحسب التقدم عبر **كل** المواد في كل المراحل.
4. **لا قيد UNIQUE(subjects.name, stage)**: تكرار المادة بالخطأ ممكن من لوحة المدير (`POST /subjects` لا يفحص التكرار)؛ استيراد المحتوى يطابق بالضبط على (name, stage) فينشئ مادة ثانية إن اختلفت التسمية.
5. `units` و`subjects` بلا `updated_at` (الدروس فقط لديه).

### 1.4 حقول مكررة/زائدة

- `quiz_attempts.started_at`: يُخزَّن دائمًا بنفس قيمة `finished_at` في `/quizzes/:id/submit` (`src/routes/quizzes.js:143-148`) — حقل بلا معنى فعلي، وقد يوحي زورًا بمدة محاولة.
- `quiz_attempts.passed`: قيمة مشتقة (percent ≥ pass_score) مخزّنة إنسانيًا (denormalized)؛ مقبول لأن `pass_score` قد يتغير لاحقًا، لكن يلزم إعادة احتسابه يدويًا عند تعديل `pass_score` — لا يوجد أي كود يفعل ذلك.
- `subjects.stage` يكرر معلومة الكتالوج نصًا حرًا بدل مفتاح مرجعي (انظر §7).

---

## 2) الاتساق بين مساري PostgreSQL وSQLite

### 2.1 اختلافات سليمة (معالَجة صحيحة في `db.js`)

- تحويل `? → $n` مع تجاهل علامات الاقتباس (`toPgSql`) وصح.
- تحويل boolean→1/0 للمعاملات في SQLite (`norm`) وصح.
- `BIGINT` type parser لتحويل COUNT/ids إلى أرقام في PG (توحيد مع SQLite) — صحيح.
- `insertIgnore`: `ON CONFLICT (cols) DO NOTHING` في PG مقابل `INSERT OR IGNORE` في SQLite — متسقة وظيفيًا لقيد الفريد.
- `is_published = TRUE` / `active = TRUE`: SQLite يفهم TRUE/FALSE كـ 1/0 (منذ 3.23) — يعمل على المسارين.

### 2.2 فروقات قد تنكسر فعليًا

| # | الموضع | المشكلة |
|---|---|---|
| 1 | `src/routes/billing.js:181` — `ORDER BY plan_expires_at DESC NULLS LAST` | `NULLS LAST` غير مدعوم في SQLite قبل 3.30 (2019). `node:sqlite` في Node الحديثة سليم، لكن أي بيئة SQLite أقدم تنكسر هنا فقط. لا مقابل في SQLite schema — اعتماد على إصدار المحرك. |
| 2 | `db.insert` — `RETURNING id` | يتطلب SQLite ≥ 3.35. سليم مع `node:sqlite` الحديث، لكنه شرط صامت على الإصدار. |
| 3 | معرّفات المسارات غير الرقمية (`req.params.id` تُمرَّر نصًا) | في PG: `WHERE id = $1` بقيمة `'abc'` → خطأ `22P02 invalid input syntax for bigint` → **HTTP 500**. في SQLite: لا تطابق → **HTTP 404**. سلوك مختلف بين المسارين لذات الطلب (موجود في كل راوترات `/subjects/:id`، `/lessons/:id`، `/quizzes/:id`…). |
| 4 | `Number(req.query.subject_id)` في `content.js:257` و`quizzes.js:39` | قيمة غير رقمية تعطي `NaN` يُمرَّر كمعامل → خطأ 500 في PG (وسلوك غير محدد في SQLite). لا يوجد تحقق `Number.isFinite`. |
| 5 | `initDb` منفلق تمامًا | PG يطبق ملفات `migrations/*.sql`؛ SQLite ينشئ مخططًا داخليًا `SQLITE_SCHEMA` مختلف المصدر. **الانحراف واقع بالفعل:** فهرس `idx_quizzes_category` (migration 004) غير موجود في `SQLITE_SCHEMA`، فجدول `quizzes` في SQLite بلا فهرس على `category`. كل migration مستقبلية يجب نسخها يدويًا للمخطط الداخلي — نقطة انجراف دائمة. |
| 6 | `insertIgnore` (SQLite) | `INSERT OR IGNORE` يبتلع **أي** خطأ قيد (NOT NULL، CHECK…) وليس تعارض الفريد فقط؛ في PG يُتجاهل تعارض الأعمدة المحددة فقط. اختلاف دلالات عند بيانات تالفة. |
| 7 | `files.data` BYTEA مقابل BLOB | المعالجة `Buffer.from(f.data \|\| [])` سليمة على المسارين — لا مشكلة، تُذكر للتوثيق. |

### 2.3 استعلامات متطابقة صحيحة على المسارين

استعلامات الطالب كلها (subjects/lessons/quizzes/insights/search) تستخدم JOINs و`LOWER(... LIKE ... ESCAPE '\')` و`COALESCE` — كلها متوافقة مع المحركين، مع ملاحظة أن `LOWER()` في PG لا يُنزِل أحرفًا عربية (لا أثر عمليًا هنا لأن البحث عن نص عربي يقارن بنفس الدالة على الطرفين).

---

## 3) ترتيب الإنشاء في migrations

الترتيب المعتمد هو الفرز المعجمي لأسماء الملفات (`fs.readdirSync().sort()` في `db.js:330`):

1. `001_init.sql` — users, sessions, codes, code_redemptions, oauth_accounts, settings (لا يعتمد على شيء).
2. `002_content.sql` — ALTER users + trial_ends_at، ثم subjects → units → lessons → files → materials → lesson_progress (الترتيب الداخلي صحيح لسلسلة FK).
3. `003_quizzes.sql` — quizzes (يعتمد subjects+lessons من 002 ✓) → questions → quiz_attempts.
4. `004_quiz_categories.sql` — ALTER quizzes + category + فهرس.

**النتيجة: الترتيب سليم**، وكل ملف يُطبَّق داخل معاملة (`BEGIN/COMMIT`) مع جدول تتبع `schema_migrations`. ملاحظات:

- `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` صيغة PG فقط — لا مشكلة لأن الملفات لا تُنفَّذ على SQLite أصلًا (لكنها تعني أن مساري الترحيل منفصلان كليًا، انظر §2.2-5).
- استخدام `CREATE TABLE IF NOT EXISTS` يعني أن جدولًا قديمًا بنموذج أقدم (قبل `trial_ends_at` مثلا) يمرّ بصمت؛ الحل موجود فقط لمسار SQLite عبر ALTERات مجرّبة-خطأ في `initDb` — لا يوجد ما يقابلها لمسار PG (إن وُجد إنتاج PG أقدم من 002 فسيضيفها 002 نفسه، فالوضع مقبول).
- في SQLite (بدون migrations) تُضاف الأعمدة `trial_ends_at` و`category` عبر `ALTER` مع تجاهل الفشل — سليم، لكن `SQLITE_SCHEMA` للقاعدة الجديدة يتضمنهما أصلًا فلا يُنفَّذ الـ ALTER (مقبول).

---

## 4) سلامة البيانات (ON DELETE، orphan rows، NULLs)

### 4.1 حذوفات متتالية تمسح سجلًا (فقدان بيانات بتصميم)

1. **حذف اختبار يمسح محاولات الطلاب**: `DELETE /api/admin/quizzes/:id` (admin-quizzes.js:110) → CASCADE إلى `quiz_attempts`. مع 575 اختبارًا و5072 سؤالًا محليًا، أي حذف اختبار يمحو تاريخ الطلاب نهائيًا. يُنصح بـ soft-delete (`is_published=0` فقط) أو فصل أرشيف المحاولات.
2. **إعادة استيراد مادة تمسح محاولاتها**: `importContent` مع `keep=false` (`content-import.js:74`) ينفذ `DELETE FROM quizzes WHERE subject_id = ?` → نفس الـ CASCADE يمحو محاولات كل الطلاب على اختبارات تلك المادة. عملية "تحديث محتوى" عادية تؤدي إلى فقدان تاريخ كامل.
3. **حذف رمز يمسح سجل تفعيلاته**: `DELETE /api/admin/codes/:id` (billing.js:154) → CASCADE إلى `code_redemptions` — فقدان أثر مالي/تدقيقي لمن فعّل الاشتراك.
4. **حذف material يحذف ملفه الفعلي**: `DELETE /api/admin/materials/:id` (admin-content.js:498) يحذف صف `files` مباشرة؛ المخطط يسمح لمادة أو أكثر بمشاركة `file_id` نفسه — الحذف يجعل `file_id` في بقية المواد NULL بصمت (فقدان الملف لها).

### 4.2 orphan rows محتملة — وأدلة من القاعدة المحلية (قراءة فقط)

فحوصات SELECT على `data/muthakir.db` (359 درسًا، 575 اختبارًا، 18 مادة، 89 مستخدمًا، 18 محاولة):

| الفحص | النتيجة |
|---|---|
| دروس بلا وحدة | 0 |
| اختبارات بلا مادة (`subject_id` NULL) | **1** — الصف id=5 «اختبار الدوال — تجريبي» بلا subject بلا lesson (اختبار تجريبي؛ يظهر في قائمة `/api/quizzes` غير المفلترة بلا مادة، ويختفي من أي فلترة) |
| اختلاف subject_id بين quiz ودرسه | 0 |
| اختلاف subject_id بين material ودرسه | 0 |
| مواد بلا subject بلا lesson | 0 |
| ملفات مشارَكة بين عدة materials | 0 (حاليًا؛ المخطط يسمح بالمشاركة والحذف خطر كما في §4.1-4) |
| جلسات منتهية متراكمة | 0 حاليًا، لكن **لا توجد أي مهمة تنظيف** لـ `sessions` المنتهية (الحذف فقط عند logout/دخول جديد) — ستنمو بلا حدود |

**البنية تسمح بهذه اليتامى رغم سلامة الوضع الحالي:**

- `quizzes.subject_id` و`quizzes.lesson_id` قابلان لـ NULL (ON DELETE SET NULL) → اختبار يتيم بعد حذف مادته أو درسه، لا يوجد أي كود يعيد ربطه أو يحذفه.
- `materials.lesson_id` SET NULL بعد حذف الدرس → ورقة عمل يتيمة تظل تُعرض في `/api/materials` بـ `lessonId: null`.
- **لا قيد اتساق بين `quizzes.subject_id` و`quizzes.lesson_id`** (أن يكون درس الاختبار داخل المادة نفسها): لا FK مركّب ولا تحقق في التطبيق (`POST /quizzes` وPATCH يقبلان أي تركيبة). نفس الشيء لـ `materials.subject_id` مقابل مادة درس `lesson_id`. أي اختبار/مادة قد تُربط بدرس من مادة أخرى بلا تحذير.
- `materials.subject_id` و`lesson_id` كلاهما NULL معًا → عنصر كفّي بالكامل (مسموح بهيكلًا).

### 4.3 قيم NULL غير المتوقعة / دلالات ضمنية

- `users.plan_expires_at = NULL` مع `plan='pro'` تعني «اشتراك دائم» (`access.computeStatus`) — دلالة صحيحة لكنها ضمنية؛ أخطاء الإدخال (نص تاريخ غير ISO) تُفسَّر في JS عبر `Date.parse` ويعامل كـ «انتهى» بصمت.
- `codes.created_by` NULL بعد حذف المدير المنشئ — مقصود (SET NULL).
- `questions.options/answer` JSON نصي بلا تحقق على مستوى القاعدة؛ الاعتماد كليًا على `quiz.buildQuestion` في مسار الإنشاء (سليم هناك)، لكن `content-import` نفسه يمر عبرها فالوضع متسق.
- `quiz_attempts.answers` يُقتطع عند 50,000 حرف (`slice`) — احتمال تخزين JSON مقطوع غير صالح؛ `insights.js` يعيد `JSON.parse` داخل try/catch فيتعامل معه كـ `{}` (يُفسد إحصاء الأسئلة الخاطئة لتلك المحاولة).

### 4.4 سباقات (race conditions) في `POST /subscription/redeem`

- الحجز الذرّي للعداد (`UPDATE ... WHERE used_count < max_uses`) ممتاز، لكن التعويض عند فشل إدراج `code_redemptions` (خصم `used_count`) ليس داخل معاملة: انهيار بين الخطوتين يسرّب استخدامًا من الرمز.
- تحديث `plan_expires_at` يُحسب في JS من `req.user` القديم (قراءة-ثم-كتابة بلا معاملة): تفعيل رمزين متزامنين من نفس الحساب قد يفقد أيام أحدهما.
- `extendExpiry`/`computeStatus` تُبقي `plan='pro'` بعد انتهاء الصلاحية (لا يُرجَّع إلى 'free' في القاعدة) — الاشتراك يُقيَّد في الكود فقط؛ مقبول لكنه يعني أن أي استعلام SQL يفلتَر على `plan='pro'` (مثل `/admin/subscribers`) يعرض منتهي الصلاحية كمشتركين (الترتيب `DESC NULLS LAST` لا يخفيهم).

---

## 5) التحقق من صحة المدخلات في الاستعلامات

**الإيجابيات:**

- كل الاستعلامات Parameterized (`?`/`$n`) — لم يُعثر على أي SQL injection. الأجزاء الديناميكية الوحيدة (`patchRow`/`findRow` في admin-content.js) تبني أسماء الأعمدة/الجداول من قوائم ثابتة داخل الكود وليس من المستخدم.
- LIKE آمن في بحث الطالب (`escapeLike` يهرّب `% _ \` مع `ESCAPE '\'` في insights وassistant).
- حدود طول واضحة (`str` مع slice، محتوى الدرس 200k، الإجابات 50k، رفع الملف 25MB).
- `category` و`kind` و`type` مفحوصة ضد قوائم مسموحة، و`pass_score`/`time_limit_min` مقيّدة بنطاق.

**الثغرات:**

1. **بحث المدير في الرموز** (`billing.js:89`): `code LIKE '%${q}%'` بلا تهريب — إدخال `%` يكسر/يوسّع البحث (تأثير منخفض: مسار أدمن فقط، ولا يخرج عن LIKE).
2. **معاملات id خام**: `req.params.id` يمر نصًا كما شرح §2.2-3 (500 في PG / 404 في SQLite)؛ و`Number()` قد ينتج NaN (§2.2-4).
3. **subjectId/lessonId في إنشاء وتعديل الاختبارات والمواد**: يُحوَّل إلى int بلا فحص وجود → مفتاح أجنبي غير موجود يرمي خطأ غير معالج → 500 بدل 400 على المسارين (SQLite مع `PRAGMA foreign_keys = ON` يرمي أيضًا).
4. `int()` يقبل `'12abc'` كـ 12 (parseInt متسامح) — تسامح مقبول لكنه غير موثّق.
5. لا يوجد تحقق من تطابق `stage` المُدخلة يدويًا مع الكتالوج (`POST /subjects` يقبل أي نص حتى 80 حرفًا) — انظر §7.

---

## 6) مشاكل الاتساق بين مساري PG وSQLite — الخلاصة التنفيذية

أخطر ثلاث نقاط عمليًا:

1. **انفعال مخطط SQLite عن migrations** (فهرس `category` مفقود محليًا، وخطر انجراف دائم مع كل migration جديدة).
2. **سلوك 500/404 المختلف للمعرفات غير الرقمية** بين المحركين.
3. **`NULLS LAST` و`RETURNING`** مرتبطان بإصدار SQLite — آمنان مع `node:sqlite` الحديث فقط.

---

## 7) ربط الدروس/الاختبارات بالمرحلة/الصف/الفصل

**كيف يعمل الربط حاليًا:** `lessons → units → subjects.stage (نص حر)` — لا يوجد أي ربط مباشر بين الدرس أو الاختبار والمرحلة. الاختبارات ترتبط بالمرحلة **بشكل غير مباشر فقط** عبر `quizzes.subject_id`، و`GET /api/quizzes` لا يفلتر بالمرحلة أصلًا (الفلاتر: subject_id، lesson_id، category فقط) — الطالب يرى اختبارات كل المراحل.

**الدليل القاعدي على الخطر (من `data/muthakir.db` قراءة فقط):** قيم `subjects.stage` الفعلية هي:

- `'أول ثانوي'` (مادة واحدة) ← **بدون «ال» التعريف**
- `'الأول الثانوي'` (8 مواد)
- `'الثاني الثانوي'` (9 مواد)

فلتر المرحلة مساواة نصية صارمة (`content.js:89` — `AND s.stage = ?`)، وقيم لوحة المدير تُبنى من أسماء الكتالوج (`admin.js` يستخدم `st.name`). النتيجة: المادة المخزّنة بـ «أول ثانوي» **لن تظهر أبدًا** عند اختيار «الأول الثانوي» من فلاتر الطالب، وستُحسب مرحلة مستقلة في قائمة المراحل (`SELECT DISTINCT stage`). هذا انجراف حقيقي وقع بالفعل، وسيقع مع كل إدخال يدوي.

**الفصل الدراسي:** غير مخزّن إطلاقًا (لا عمود ولا جدول) — انظر §1.3-2. عمود «الصف» مقابل «المرحلة الإشرافية» (ابتدائي/متوسط/ثانوي) مختلط في الحقل نفسه: `subjects.stage` يخزّن اسم الصف الكامل («الثاني الثانوي») وليس المرحلة، بينما `catalog.json` يملك الحقلين (`stage` و`name`) — تضييق معلوماتي يمنع أي تجميع على مستوى المرحلة من القاعدة.

**الاستيراد:** `importContent` يطابق المادة على (name, stage) النصيين بالضبط؛ أي اختلاف طفيف في تسمية المرحلة بين ملف الاستيراد والقاعدة ينشئ **مادة مكررة** بنفس الاسم في صف ظاهريًا مختلف.

**خلاصة الربط:** الدروس ترتبط بالصف صحيحًا هيكليًا (سلسلة FK سليمة، ولا يوجد أي درس يتيم محليًا)، لكن الربط قائم على نص حر قابل للانجراف بدل مفتاح مرجعي، والاختبارات بلا ارتباط مرحلي مباشر، والفصل الدراسي غير موجود، والمستخدم بلا صف مسجّل.

---

## 8) ملخص التوصيات (بأولوية، دون تنفيذ)

1. **فوري:** منع حذف `quizzes`/`codes` المؤدي إلى CASCADE لسجلات الطلاب — استخدم نشر/أرشفة (soft delete) أو انقل `quiz_attempts` إلى جدول أرشيف بلا FK قابل للحذف.
2. **فوري:** لا تحذف صف `files` عند حذف material واحد إلا بعد التأكد أنه غير مشارك (`SELECT COUNT(*) FROM materials WHERE file_id = ?`).
3. جدول `stages (code, name, level)` + `subjects.stage_code` FK بدل النص الحر، وترحيل القيم الشاذة («أول ثانوي»).
4. قيد `UNIQUE(subjects.name, stage)` وربط اختياري `users.grade_code`.
5. إضافة `idx_quizzes_category` إلى `SQLITE_SCHEMA` (أو توليد المخطط الداخلي من ملفات الـ migrations نفسها لإنهاء الازدواج).
6. توحيد سلوك المعرفات: تحويل `Number.isInteger(Number(id))` قبل الاستعلام على المسارين، وفحص وجود subjectId/lessonId قبل الإدخال (400 بدل 500).
7. معاملة (transaction) لعملية تفعيل الرمز، وتنظيف دوري لـ `sessions` المنتهية.
8. إما إسقاط `quiz_attempts.started_at` أو تسجيل زمن البدء الفعلي.
