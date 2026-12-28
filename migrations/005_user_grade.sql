-- 005_user_grade.sql — الصف الدراسي للطالب (تقرير التدقيق 001)
-- القيمة = اسم المرحلة الكامل من src/catalog.json (مثل "الأول الثانوي")،
-- و NULL للمسجلين قديمًا قبل هذه الميزة (يُعاملون كـ«الكل» حتى يختاروا صفهم).
ALTER TABLE users ADD COLUMN IF NOT EXISTS grade TEXT;
