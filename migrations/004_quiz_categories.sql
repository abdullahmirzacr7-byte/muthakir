-- 004_quiz_categories.sql — تصنيفات الاختبارات (شهري/نهائي/نموذج مراجعة/تدريب)
ALTER TABLE quizzes ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'practice';
CREATE INDEX IF NOT EXISTS idx_quizzes_category ON quizzes(category);
