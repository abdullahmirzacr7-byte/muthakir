-- 002_content.sql — المحتوى التعليمي: مواد/وحدات/دروس/ملفات/مواد تعليمية + فترة التجربة

-- فترة التجربة المجانية لكل مستخدم (تُضبط عند التسجيل من إعداد trialDays)
ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_ends_at TEXT;

CREATE TABLE IF NOT EXISTS subjects (
  id           BIGSERIAL PRIMARY KEY,
  name         TEXT    NOT NULL,
  stage        TEXT    NOT NULL DEFAULT '',
  description  TEXT    NOT NULL DEFAULT '',
  icon         TEXT    NOT NULL DEFAULT '📘',
  color        TEXT    NOT NULL DEFAULT '#4f46e5',
  sort_order   INTEGER NOT NULL DEFAULT 0,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS units (
  id           BIGSERIAL PRIMARY KEY,
  subject_id   BIGINT  NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  title        TEXT    NOT NULL,
  description  TEXT    NOT NULL DEFAULT '',
  sort_order   INTEGER NOT NULL DEFAULT 0,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_units_subject ON units(subject_id);

CREATE TABLE IF NOT EXISTS lessons (
  id           BIGSERIAL PRIMARY KEY,
  unit_id      BIGINT  NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  title        TEXT    NOT NULL,
  content      TEXT    NOT NULL DEFAULT '',
  video_url    TEXT    NOT NULL DEFAULT '',
  is_free      BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TEXT    NOT NULL,
  updated_at   TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lessons_unit ON lessons(unit_id);

CREATE TABLE IF NOT EXISTS files (
  id          BIGSERIAL PRIMARY KEY,
  name        TEXT    NOT NULL,
  mime        TEXT    NOT NULL DEFAULT 'application/octet-stream',
  size        INTEGER NOT NULL DEFAULT 0,
  data        BYTEA,
  uploaded_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS materials (
  id           BIGSERIAL PRIMARY KEY,
  subject_id   BIGINT REFERENCES subjects(id) ON DELETE CASCADE,
  lesson_id    BIGINT REFERENCES lessons(id) ON DELETE SET NULL,
  title        TEXT    NOT NULL,
  description  TEXT    NOT NULL DEFAULT '',
  kind         TEXT    NOT NULL DEFAULT 'worksheet' CHECK (kind IN ('worksheet','file','link','project')),
  url          TEXT    NOT NULL DEFAULT '',
  file_id      BIGINT REFERENCES files(id) ON DELETE SET NULL,
  is_pro       BOOLEAN NOT NULL DEFAULT FALSE,
  steps        TEXT    NOT NULL DEFAULT '',
  sort_order   INTEGER NOT NULL DEFAULT 0,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_materials_subject ON materials(subject_id);
CREATE INDEX IF NOT EXISTS idx_materials_lesson ON materials(lesson_id);

CREATE TABLE IF NOT EXISTS lesson_progress (
  id           BIGSERIAL PRIMARY KEY,
  user_id      BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id    BIGINT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  completed_at TEXT   NOT NULL,
  UNIQUE (user_id, lesson_id)
);
