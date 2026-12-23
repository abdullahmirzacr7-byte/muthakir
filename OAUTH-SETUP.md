# تشغيل تسجيل الدخول الاجتماعي (Google · Microsoft · GitHub · Apple)

الأزرار تظهر تلقائيًا في صفحة الدخول بمجرد إضافة مفاتيح المزوّد — بدون تعديل كود.

طريقتان لإضافة المفاتيح (اختر واحدة):

| الطريقة | متى تستخدمها |
|---|---|
| **لوحة المدير** → تسجيل الدخول الاجتماعي → الصق المفتاحين → حفظ | الأسهل — فوري وبدون إعادة تشغيل |
| ملف `.env` في جذر المشروع → ثم أعد تشغيل الخادم | لو تفضّل ملفات، أو عند النشر على استضافة |

رابط إعادة التوجيه (Redirect URI) لكل مزوّد موجود داخل لوحة المدير مع زر «نسخ».

---

## 1) Google — الأسهل والأنسب للطلاب (٥ دقائق)

1. افتح <https://console.cloud.google.com/> بحسابك في Google.
2. من أعلى الصفحة اضغط مشروع **New Project** → الاسم: `muthakir` → **Create**، وتأكد أن المشروع الجديد محدّد.
3. من القائمة الجانبية: **APIs & Services → OAuth consent screen**:
   - User Type: **External** → **Create**.
   - App name: `مُذاكِر`، User support email: بريدك، Developer contact: بريدك → **Save and continue** حتى النهاية (لا تحتاج إضافة Scopes).
   - في صفحة **Test users**: إما أضف بريدك (وكل بريد تجربه) — أو انشر التطبيق: **Publish app**. في وضع الاختبار يسمح Google بـ 100 مستخدم مضاف يدويًا فقط، لذا للنشر العام اضغط Publish.
4. **APIs & Services → Credentials → + Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Name: `مُذاكِر — ويب`
   - **Authorized redirect URIs → + Add URI** → الصق:
     ```
     http://localhost:3000/api/auth/oauth/google/callback
     ```
   - **Create** → تظهر نافذة فيها **Client ID** و **Client secret**. انسخهما.
5. ارجع إلى لوحة المدير في موقعك: <http://localhost:3000/admin> → قسم **تسجيل الدخول الاجتماعي → Google** → الصق المفتاحين → **حفظ**.
6. اخرج من حسابك (زر «خروج») ثم من صفحة الدخول اضغط **«المتابعة باستخدام Google»**.

> عند النشر على نطاق حقيقي: أضف رابط إعادة التوجيه الجديد في Google وحدّث `BASE_URL` في `.env`، لأن الروابط تُبنى على `BASE_URL`.

### ملاحظة «Google hasn't verified this app»
تظهر عند استخدام تطبيق لم يُراجع من Google (بسبب التطبيق في وضع Testing/جديد). اضغط **Advanced → Go to مُذاكِر (unsafe)**. للاستخدام العام الجاد لاحقًا: املأ شاشة التحقق وقدّم الطلب (مجاني، لكن يستغرق أيامًا).

---

## 2) Microsoft — مجاني بالكامل (٣ دقائق)

1. <https://portal.azure.com> → **Microsoft Entra ID → App registrations → New registration**.
2. Name: `مُذاكِر`، Supported account types: **Accounts in any organizational directory and personal Microsoft accounts**.
3. Redirect URI: نوعه **Web** → الصق من لوحة المدير:
   `http://localhost:3000/api/auth/oauth/microsoft/callback` → **Register**.
4. انسخ **Application (client) ID**.
5. **Certificates & secrets → New client secret** → انسخ **Value** (يظهر مرة واحدة).
6. الصق الاثنين في لوحة المدير → Microsoft → **حفظ**.

---

## 3) GitHub — الأسرع للتسجيل (دقيقة)

1. <https://github.com/settings/developers> → **OAuth Apps → New OAuth App**.
2. Homepage URL: `http://localhost:3000`، Authorization callback URL: الصق
   `http://localhost:3000/api/auth/oauth/github/callback` → **Register application**.
3. **Generate a new client secret** → انسخ Client ID و السر.
4. الصقهما في لوحة المدير → GitHub → **حفظ**.

> مناسب لو جمهورك من الطلاب المهتمين بالبرمجة، وليس للطلاب العاديين.

---

## 4) Apple — يتطلب حساب مطوّر آبل مدفوع (٩٩$ / سنة) ونطاق HTTPS

1. <https://developer.apple.com/account> → **Certificates, Identifiers & Profiles → Identifiers** → **+** → **Services IDs**.
2. Description: `مُذاكِر`، Identifier: `app.muthakir.web` (سجّله في خانة Service ID).
3. فعّل **Sign in with Apple** → **Configure** → Domain: نطاقك (بدون `http`)، Return URL:
   `https://<نطاقك>/api/auth/oauth/apple/callback` → **Save**.
4. **Keys → +** → فعّل **Sign in with Apple** → **Configure** (اختر الـ Service ID) → **Download** ملف `.p8` (مرة واحدة فقط).
5. سجّل **Key ID** و **Team ID** (من أعلى صفحة الحساب).
6. في لوحة المدير → Apple: الصق Service ID و Team ID و Key ID ومحتوى ملف `.p8` → **حفظ**.

> Apple لا يقبل `http://localhost` كـ Return URL — يحتاج نطاقًا حقيقيًا بشهادة HTTPS. أضفه لاحقًا عند رفع الموقع.

---

## كيف يعمل تسجيل الدخول الاجتماعي في الكود

- `GET /api/auth/providers` → المزوّدون المفعّلون (تقرؤها صفحة الدخول لرسم الأزرار).
- `GET /api/auth/oauth/:provider` → يولّد `state` (يُحفظ في الخادم ١٠ دقائق) ويحوّل لإذن المزوّد.
- `GET|POST /api/auth/oauth/:provider/callback` → يتحقق من `state`، يبدّل الكود بـ access token، يجلب البريد، ثم:
  - حساب مرتبط بنفس المزوّد → دخول مباشر.
  - بريد موجود في `users` → ربط الحساب بالمزوّد ودخول.
  - بريد جديد → ينشئ حساب **طالب / مجاني** بدون كلمة مرور.
  ثم ينشئ جلسة عادية (نفس الكوكي) ويحوّل إلى `/app`.
- الجداول: `oauth_accounts` (المزوّد + رقم المستخدم عنده → حساب الموقع) و `settings` (مفاتيح المزوّدين).
- رموز الأخطاء في `/?oauth_error=...`: `cancelled`, `state`, `disabled`, `exchange`, `email`, `unverified`, `inactive`.
