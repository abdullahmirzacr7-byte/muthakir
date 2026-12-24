-- 003_quizzes.sql — بنك الأسئلة ومحرك الاختبارات

CREATE TABLE IF NOT EXISTS quizzes (
  id             BIGSERIAL PRIMARY KEY,
  subject_id     BIGINT REFERENCES subjects(id) ON DELETE SET NULL,
  lesson_id      BIGINT REFERENCES lessons(id) ON DELETE SET NULL,
  title          TEXT    NOT NULL,
  description    TEXT    NOT NULL DEFAULT '',
  time_limit_min INTEGER NOT NULL DEFAULT 0,
  pass_score     INTEGER NOT NULL DEFAULT 50,
  is_pro         BOOLEAN NOT NULL DEFAULT FALSE,
  is_published   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TEXT    NOT NULL,
  updated_at     TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_quizzes_subject ON quizzes(subject_id);

CREATE TABLE IF NOT EXISTS questions (
  id          BIGSERIAL PRIMARY KEY,
  quiz_id     BIGINT  NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  type        TEXT    NOT NULL DEFAULT 'mcq' CHECK (type IN ('mcq','truefalse','short')),
  text        TEXT    NOT NULL,
  options     TEXT    NOT NULL DEFAULT '[]',
  answer      TEXT    NOT NULL DEFAULT '[]',
  explanation TEXT    NOT NULL DEFAULT '',
  points      INTEGER NOT NULL DEFAULT 1,
  sort_order  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_questions_quiz ON questions(quiz_id);

CREATE TABLE IF NOT EXISTS quiz_attempts (
  id          BIGSERIAL PRIMARY KEY,
  quiz_id     BIGINT NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at  TEXT   NOT NULL,
  finished_at TEXT   NOT NULL,
  score       REAL   NOT NULL DEFAULT 0,
  max_score   REAL   NOT NULL DEFAULT 0,
  percent     REAL   NOT NULL DEFAULT 0,
  passed      BOOLEAN NOT NULL DEFAULT FALSE,
  answers     TEXT   NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_attempts_user ON quiz_attempts(user_id);
CREATE INDEX IF NOT EXISTS idx_attempts_quiz ON quiz_attempts(quiz_id);
