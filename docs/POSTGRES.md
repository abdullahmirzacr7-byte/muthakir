# PostgreSQL — التشغيل والترحيل

مُذاكِر يعمل بوضعين:

| الوضع | متى | الإعداد |
|---|---|---|
| **PostgreSQL** (الإنتاج) | عند وجود `DATABASE_URL` | رابط اتصال واحد |
| SQLite محلي | بدون `DATABASE_URL` | صفر إعداد — `data/muthakir.db` |

> Migrations تُطبَّق تلقائيًا عند تشغيل الخادم (`migrations/*.sql`).

## 1) الترحيل على Render

1. Render Dashboard → **New → Postgres**.
   - Name: `muthakir-db` · Plan: **Free** (90 يومًا) · Region: نفس منطقة الخدمة (Ohio).
2. بعد إنشائه، افتح الصفحة → **Connections** → انسخ **Internal Database URL**.
3. خدمة `muthakir` (Web Service) → **Environment** → أضف:
   ```
   DATABASE_URL = postgres://...  (Internal Database URL)
   ```
4. **Save Changes** → Render يعيد النشر → عند الإقلاع تظهر في السجل: `[db] تم تطبيق الـ migration: 001_init.sql`.
5. تحقق: `https://muthakir.onrender.com/api/health` ← يجب أن يظهر `"driver":"postgres"`.

## 2) نقل بيانات SQLite الحالية إلى PostgreSQL

الطريقة الأسهل: من جهازك (بعد أخذ نسخة من `data/muthakir.db` كنسخة احتياطية):

```bash
# 1) من Render → قاعدة البيانات → Connections → انسخ External Database URL
# 2) شغّل أداة الترحيل (تنشئ الجداول وتنقل كل السجلات وتحافظ على المعرّفات)
DATABASE_URL="postgres://...external..." npm run migrate:pg

# أو حدد مسار ملف SQLite مختلف
DATABASE_URL="..." node scripts/migrate-sqlite-to-pg.js --sqlite "C:/Users/abdullah/study-hub/data/muthakir.db"

# فحص بدون كتابة:
DATABASE_URL="..." npm run migrate:pg -- --dry-run
```

الأداة تنقل: `users, codes, sessions, oauth_accounts, code_redemptions, settings`،
وتعمل بأمان لو أُعيد تشغيلها (ON CONFLICT DO NOTHING)، وتضبط تسلسلات الـ id تلقائيًا.

> على Render Shell (إن توفر لديك): انسخ `data/muthakir.db` أو شغّل الأداة محليًا كما أعلاه.

## 3) محليًا مع Docker (اختياري)

```bash
docker run -d --name muthakir-pg -p 5432:5432 \
  -e POSTGRES_USER=muthakir -e POSTGRES_PASSWORD=muthakir -e POSTGRES_DB=muthakir postgres:16

export DATABASE_URL=postgres://muthakir:muthakir@localhost:5432/muthakir
npm start          # يطبّق migrations تلقائيًا
npm run smoke      # اختبار دخاني شامل
```

## 4) متغيرات إضافية
| المتغير | الافتراضي | الوصف |
|---|---|---|
| `DATABASE_URL` | — | رابط PostgreSQL (بدونه SQLite) |
| `PGSSL` | `auto` | `auto` (SSL للاتصالات غير المحلية) \| `require` \| `disable` |
| `PG_POOL_MAX` | `5` | أقصى اتصالات متزامنة في الـ Pool |

## 5) النسخ الاحتياطي
```bash
pg_dump "$DATABASE_URL" --no-owner -Fc -f backup-$(date +%F).dump   # Backup
pg_restore --no-owner --clean -d "$DATABASE_URL" backup-2026-12-23.dump  # Restore
```
