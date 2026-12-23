'use strict';

const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');

const DATA_DIR = path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'muthakir.db'));
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      name            TEXT    NOT NULL,
      email           TEXT    NOT NULL UNIQUE,
      password_hash   TEXT    NOT NULL,
      role            TEXT    NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
      plan            TEXT    NOT NULL DEFAULT 'free'  CHECK (plan IN ('free', 'pro')),
      plan_expires_at TEXT,
      is_active       INTEGER NOT NULL DEFAULT 1,
      created_at      TEXT    NOT NULL,
      last_login_at   TEXT
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT    PRIMARY KEY,
      user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT    NOT NULL,
      expires_at TEXT    NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

    -- رموز تفعيل الاشتراك (تُستخدم لاحقًا في صفحة الاشتراك)
    CREATE TABLE IF NOT EXISTS codes (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      code          TEXT    NOT NULL UNIQUE,
      plan          TEXT    NOT NULL DEFAULT 'pro' CHECK (plan IN ('pro')),
      duration_days INTEGER NOT NULL DEFAULT 30,
      max_uses      INTEGER NOT NULL DEFAULT 1,
      used_count    INTEGER NOT NULL DEFAULT 0,
      active        INTEGER NOT NULL DEFAULT 1,
      created_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at    TEXT    NOT NULL
    );

    CREATE TABLE IF NOT EXISTS code_redemptions (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      code_id     INTEGER NOT NULL REFERENCES codes(id) ON DELETE CASCADE,
      user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      redeemed_at TEXT    NOT NULL,
      UNIQUE (code_id, user_id)
    );

    -- حسابات تسجيل الدخول الاجتماعي (Google / Apple / Microsoft / GitHub)
    CREATE TABLE IF NOT EXISTS oauth_accounts (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      provider         TEXT    NOT NULL,
      provider_user_id TEXT    NOT NULL,
      user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      email            TEXT,
      created_at       TEXT    NOT NULL,
      UNIQUE (provider, provider_user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_oauth_user ON oauth_accounts(user_id);

    -- إعدادات عامة (تُدار من لوحة المدير) مثل مفاتيح تسجيل الدخول الاجتماعي
    CREATE TABLE IF NOT EXISTS settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}

module.exports = { db, initDb };
