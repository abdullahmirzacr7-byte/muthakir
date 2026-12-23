-- 001_init.sql — المخطط الأساسي لمُذاكِر على PostgreSQL
-- (نفس جداول نسخة SQLite الأصلية مع الحفاظ على العلاقات والقيود والفهارس)

CREATE TABLE IF NOT EXISTS users (
  id              BIGSERIAL PRIMARY KEY,
  name            TEXT    NOT NULL,
  email           TEXT    NOT NULL UNIQUE,
  password_hash   TEXT    NOT NULL,
  role            TEXT    NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  plan            TEXT    NOT NULL DEFAULT 'free'  CHECK (plan IN ('free', 'pro')),
  plan_expires_at TEXT,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TEXT    NOT NULL,
  last_login_at   TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT   PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT   NOT NULL,
  expires_at TEXT   NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS codes (
  id            BIGSERIAL PRIMARY KEY,
  code          TEXT    NOT NULL UNIQUE,
  plan          TEXT    NOT NULL DEFAULT 'pro' CHECK (plan IN ('pro')),
  duration_days INTEGER NOT NULL DEFAULT 30,
  max_uses      INTEGER NOT NULL DEFAULT 1,
  used_count    INTEGER NOT NULL DEFAULT 0,
  active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_by    BIGINT REFERENCES users(id) ON DELETE SET NULL,
  created_at    TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS code_redemptions (
  id          BIGSERIAL PRIMARY KEY,
  code_id     BIGINT NOT NULL REFERENCES codes(id) ON DELETE CASCADE,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  redeemed_at TEXT   NOT NULL,
  UNIQUE (code_id, user_id)
);

CREATE TABLE IF NOT EXISTS oauth_accounts (
  id               BIGSERIAL PRIMARY KEY,
  provider         TEXT   NOT NULL,
  provider_user_id TEXT   NOT NULL,
  user_id          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email            TEXT,
  created_at       TEXT   NOT NULL,
  UNIQUE (provider, provider_user_id)
);
CREATE INDEX IF NOT EXISTS idx_oauth_user ON oauth_accounts(user_id);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- ملاحظة: أعمدة التواريخ محفوظة كنصوص ISO-8601 (UTC) لتطابق سلوك نسخة SQLite
-- وتفادي أي فروقات في التوقيت بين المحركين.
