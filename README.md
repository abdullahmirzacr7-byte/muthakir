# مُذاكِر — منصة مراجعة الاختبارات والمدرسة

منصّة عربية (RTL) لمراجعة الاختبارات: حسابات طلاب، لوحة مدير، تسجيل دخول اجتماعي (Google · Apple · Microsoft · GitHub)، قاعدة بيانات جاهزة لرموز الاشتراك، وتحديث تلقائي من GitHub.

**قاعدة البيانات:** PostgreSQL في الإنتاج (`DATABASE_URL`) أو SQLite محليًا بلا أي إعداد — نفس الكود ونفس الاستعلامات.

> **الحالة:** النسخة الأساسية — الحسابات والدخول ولوحة المدير جاهزة. المحتوى (مراجعات، أوراق عمل، مشاريع) هو الخطوة القادمة.

---

## التشغيل السريع (لأي شخص)

**المتطلبات:** [Node.js 24 أو أحدث](https://nodejs.org) و Git (اختياري، لكن مفضّل ليعمل التحديث التلقائي).

```bash
git clone https://github.com/abdullahmirzacr7-byte/muthakir.git muthakir
cd muthakir
npm install
npm start
```

ثم افتح <http://localhost:3000>. على ويندوز يكفي النقر مرتين على **`start.bat`** (يثبّت الحزم تلقائيًا إن لم تكن موجودة).

أول ما تسوي حساب مدير:

```bash
npm run admin -- --name "اسمك" --email "you@example.com"
# أو حدد كلمة المرور بنفسك:
npm run admin -- --name "اسمك" --email "you@example.com" --password "***"
# بدون --password يولّد السكربت كلمة مرور قوية ويعرضها مرة واحدة
```

الخادم يعمل على المنفذ `3000` في جهازك وشبكتك المحلية (تقدر تفتحه من الجوال على نفس الشبكة).

---

## التحديثات التلقائية من GitHub

المشروع يحدّث نفسه من مستودعه على GitHub — بدون أن تسوي شي:

- **فحص دوري:** الخادم يفحص GitHub كل ٦ ساعات (وأول مرة بعد دقيقة من التشغيل). إذا فيه تحديث جديد يسحب آخر نسخة (`git pull`)، يثبّت الحزم إن تغيّرت `package.json`، ثم **يعيد تشغيل نفسه**.
- **يدويًا من لوحة المدير:** <http://localhost:3000/admin> → قسم «تحديثات الموقع»:
  - حالة النسخة الحالية (آخر commit) والمستودع والفرع.
  - زر **«فحص الآن»** وزر **«تحديث الآن»** (يظهر عند وجود تحديث) — وبعدها الصفحة تنتظر رجوع الخادم وتُحدَّث تلقائيًا.
  - مفتاح **«تحديث تلقائي من GitHub»** لتشغيله/إيقافه.
- **من سطر الأوامر:** `npm run update` (أو انقر مرتين على `update.bat` على ويندوز).
- **إيقافه:** من المفتاح في لوحة المدير، أو المتغير `AUTO_UPDATE=0` في `.env`.

> بياناتك آمنة: التحديث لا يلمس `data/` (قاعدة البيانات) ولا `.env` — هذه الملفات مستثناة في `.gitignore` ولا تُرفع للمستودع أبدًا.
> التحديث التلقائي يعمل فقط عندما يكون المشروع نسخة Git مرتبطة بمستودع (`git clone`). أما من حمّل ZIP فنزّل ZIP جديدًا.
> **على Render** يتكفّل Render بالنشر تلقائيًا من GitHub عند كل دفعة — التحديث الذاتي داخل الخادم يُعطَّل هناك تلقائيًا.

---

## النشر على استضافة (عندما تصير جاهزًا)

الموقع خادم Node عادي، فيشتغل على أي استضافة Node:

**Render / Railway (الأسهل):**
1. ارفع المستودع على GitHub (عام أو خاص).
2. Render → **New → Web Service** → اختر المستودع.
3. Build Command: `npm install` · Start Command: `npm start`.
4. Render → **New → Postgres** (خطة مجانية 90 يومًا) → انسخ **Internal Database URL** → أضفها في Environment باسم `DATABASE_URL` (و`BASE_URL` اختياري — يُحسب تلقائيًا من الطلب).
5. Environment: `ADMIN_EMAIL` + `ADMIN_PASSWORD` (ينشئان حساب المدير تلقائيًا عند الإقلاع).
6. في Google Cloud Console وغيره من المزوّدين: أضف رابط إعادة التوجيه الجديد `https://your-site.onrender.com/api/auth/oauth/google/callback` (لوحة المدير تعرض الروابط الجديدة تلقائيًا حسب `BASE_URL`).

**VPS (بسيط):**

```bash
git clone https://github.com/abdullahmirzacr7-byte/muthakir.git /opt/muthakir && cd /opt/muthakir
npm install --omit=dev
PORT=3000 BASE_URL=https://your-domain.com npm start   # مع systemd / pm2
# ولا تنسَ reverse proxy (nginx/caddy) مع HTTPS
```

---

## البنية

```
server.js                الخادم (Express) + كل المسارات
src/db.js                طبقة البيانات: PostgreSQL (pg pool) أو SQLite محلي + Migrations
migrations/*.sql         تغييرات المخطط لـ PostgreSQL (تُطبَّق تلقائيًا عند الإقلاع)
src/auth.js              تشفير كلمات المرور (scrypt) + الجلسات + الكوكيز
src/oauth.js             تسجيل الدخول الاجتماعي (Google · Apple · Microsoft · GitHub)
src/update.js            فحص وتطبيق تحديثات GitHub + إعادة التشغيل
src/config.js            قراءة ملف .env بدون مكتبات
scripts/create-admin.js  إنشاء/تحديث حساب المدير
scripts/restart.js       إعادة تشغيل الخادم بعد التحديث
scripts/self-update.js   تحديث يدوي (npm run update)
scripts/migrate-sqlite-to-pg.js  نقل بيانات SQLite → PostgreSQL (npm run migrate:pg)
scripts/smoke.js         اختبار دخاني شامل يعمل على المحركين (npm run smoke)
docs/PROJECT_PROGRESS.md التدقيق + خارطة الطريق + سجل التقدم
docs/POSTGRES.md         خطوات PostgreSQL والترحيل
public/index.html        صفحة تسجيل الدخول / إنشاء حساب
public/app.html          لوحة الحساب (بعد الدخول)
public/admin.html        لوحة المدير (للمدير فقط)
public/css/style.css     التنسيقات
public/js/*.js           منطق الواجهات
.github/workflows/ci.yml فحص تلقائي للكود + اختبار تشغيل عند كل دفعة
OAUTH-SETUP.md           خطوات تسجيل الدخول الاجتماعي لكل مزوّد
```

## قاعدة البيانات: PostgreSQL + SQLite

| الوضع | متى | الإعداد |
|---|---|---|
| **PostgreSQL** (الإنتاج) | عند وجود `DATABASE_URL` | رابط اتصال واحد |
| SQLite محلي | بدون `DATABASE_URL` | صفر إعداد — `data/muthakir.db` |

- Pool اتصالات عبر `pg` + SSL تلقائي للاتصالات خارج الجهاز.
- **Migrations** في `migrations/*.sql` تُطبَّق تلقائيًا عند تشغيل الخادم (جدول `schema_migrations`).
- كل الاستعلامات Parameterized (لا SQL Injection).
- نقل بياناتك من SQLite إلى PostgreSQL: `DATABASE_URL="..." npm run migrate:pg` (مع الحفاظ على المعرّفات + آمنة للإعادة).
- خطوات Render والنسخ الاحتياطي في **`docs/POSTGRES.md`**.

## الجداول

- `users`: الاسم، البريد، كلمة المرور المشفّرة، `role` (`student` | `admin`)، `plan` (`free` | `pro`)، `plan_expires_at`، `is_active`.
- `sessions`: الجلسات (يُخزَّن هاش التوكن فقط، مدة 30 يومًا).
- `codes` و `code_redemptions`: رموز تفعيل الاشتراك ومن استخدمها.
- `oauth_accounts`: حسابات تسجيل الدخول الاجتماعي (المزوّد + معرّفه → حساب الموقع).
- `settings`: إعدادات لوحة المدير (مفاتيح المزوّدين، مفتاح التحديث التلقائي).

## تسجيل الدخول الاجتماعي (Google · Microsoft · GitHub · Apple)

الأزرار تظهر في صفحة الدخول تلقائيًا بمجرد إضافة مفاتيح أي مزوّد — بدون إعادة تشغيل:

- **من لوحة المدير:** <http://localhost:3000/admin> → قسم «تسجيل الدخول الاجتماعي» → الصق مفاتيح المزوّد → حفظ (رابط إعادة التوجيه موجود هناك مع زر نسخ).
- **أو من `.env`** (انسخ `.env.example` إلى `.env` واملأ المتغيرات) ثم أعد تشغيل الخادم.

الخطوات التفصيلية لكل مزوّد في **`OAUTH-SETUP.md`** — ابدأ بـ Google (٥ دقائق، الأنسب للطلاب).

- `GET /api/auth/providers` — المزوّدون المفعّلون (لرسم الأزرار).
- `GET /api/auth/oauth/:provider` — توليد `state` والتحويل لصفحة إذن المزوّد.
- `GET|POST /api/auth/oauth/:provider/callback` — التحقق من `state`، تبادل الكود، ثم: حساب مرتبط → دخول، أو بريد موجود → ربط ودخول، أو بريد جديد → حساب طالب مجاني بدون كلمة مرور.
- `GET|POST /api/admin/oauth` — قراءة/حفظ المفاتيح من لوحة المدير.

## متغيرات البيئة (`.env`)

| المتغير | الوظيفة |
|---|---|
| `PORT` | منفذ الخادم (افتراضي 3000) |
| `BASE_URL` | العنوان العام للموقع (يُستخدم في روابط إعادة التوجيه) |
| `AUTO_UPDATE` | `0` يوقف التحديث التلقائي من GitHub |
| `DATABASE_URL` | رابط PostgreSQL — بدونها يعمل الموقع على SQLite محلي |
| `PGSSL` | `auto` (افتراضي) \| `require` \| `disable` |
| `PG_POOL_MAX` | أقصى اتصالات في الـ Pool (افتراضي 5) |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` | إنشاء (أو ضبط) حساب المدير تلقائيًا عند التشغيل — ضروري على الاستضافات بدون طرفية مثل Render |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | مفاتيح Google (بديل عن حفظها من لوحة المدير) |
| `MICROSOFT_CLIENT_ID` / `MICROSOFT_CLIENT_SECRET` | مفاتيح Microsoft |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | مفاتيح GitHub |
| `APPLE_CLIENT_ID` / `APPLE_TEAM_ID` / `APPLE_KEY_ID` / `APPLE_PRIVATE_KEY_PATH` | مفاتيح Apple |

## ما القادم

1. تفعيل الاشتراك بالرمز (إدخال الكود → ترقية `plan` إلى `pro` وتحديد تاريخ الانتهاء) + إصدار الرموز من لوحة المدير.
2. المحتوى: مراجعات، أوراق عمل، مشاريع، اختبارات تدريبية — مجاني مقابل مميّز.
3. تقارير تقدّم الطالب وصفحات المواد.

## الترخيص

MIT — استخدمه وعدّله وانشره كما تشاء (انظر `LICENSE`).
