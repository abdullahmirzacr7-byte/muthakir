'use strict';

/**
 * طبقة الوصول لقاعدة البيانات — تدعم وضعين بنفس الواجهة (كل الدوال async):
 *
 *   1) PostgreSQL (الأساسي للإنتاج) — يعمل عند وجود متغير البيئة DATABASE_URL
 *      - Connection Pool عبر مكتبة pg، SSL تلقائيًا للاتصالات خارج الجهاز.
 *   2) SQLite محلي (node:sqlite) — بدون أي إعداد، للتطوير والتشغيل المحلي.
 *
 * الاستعلامات تُكتب بعلامة ? وتُحوَّل تلقائيًا إلى $1..$n في وضع PostgreSQL،
 * وكل القيم تُمرَّر كـ Parameterized Queries (حماية من SQL Injection).
 */

const fs = require('node:fs');
const path = require('node:path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations');

const isPg = !!process.env.DATABASE_URL;

let pool = null;
let sqlite = null;

/* ============================================================
   تحويل صيغة الاستعلام ( ? → $n ) مع تجاهل علامات الاقتباس
   ============================================================ */

function toPgSql(sql) {
  if (!sql.includes('?')) return sql;
  let out = '';
  let n = 0;
  let inQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inQuote && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inQuote = !inQuote;
      out += ch;
      continue;
    }
    if (ch === '?' && !inQuote) {
      n += 1;
      out += `$${n}`;
      continue;
    }
    out += ch;
  }
  return out;
}

/* ============================================================
   الاتصال
   ============================================================ */

function sslOption() {
  const mode = String(process.env.PGSSL || '').toLowerCase();
  if (mode === 'disable' || mode === 'false' || mode === 'off') return false;
  if (mode === 'require' || mode === 'true' || mode === 'on') return { rejectUnauthorized: false };
  const url = process.env.DATABASE_URL || '';
  if (url.includes('sslmode=disable')) return false;
  const isLocal = /@(localhost|127\.0\.0\.1|::1)[:/]/.test(url);
  // الاستضافات السحابية (Render / Neon / Supabase …) تتطلب SSL
  return isLocal ? false : { rejectUnauthorized: false };
}

if (isPg) {
  const { Pool, types } = require('pg');
  // BIGINT (ids، COUNT) يُرجع نصًا افتراضيًا في pg — نحوّله لأرقام لتوحيد السلوك مع SQLite
  types.setTypeParser(20, (v) => Number(v));
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: sslOption(),
    max: Number(process.env.PG_POOL_MAX) || 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 15000,
  });
  pool.on('error', (err) => console.error('[db] خطأ في اتصال PostgreSQL:', err.message));
} else {
  const { DatabaseSync } = require('node:sqlite');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  sqlite = new DatabaseSync(path.join(DATA_DIR, 'muthakir.db'));
  sqlite.exec('PRAGMA journal_mode = WAL;');
  sqlite.exec('PRAGMA foreign_keys = ON;');
}

/* ============================================================
   الدوال الأساسية
   ============================================================ */

// SQLite لا يفهم boolean — نحوّله إلى 1/0 (PostgreSQL يستقبله كما هو)
const norm = (params) =>
  isPg ? params : params.map((v) => (typeof v === 'boolean' ? (v ? 1 : 0) : v));

async function all(sql, params = []) {
  if (isPg) {
    const res = await pool.query(toPgSql(sql), params);
    return res.rows;
  }
  return sqlite.prepare(sql).all(...norm(params));
}

async function get(sql, params = []) {
  if (isPg) {
    const res = await pool.query(toPgSql(sql), params);
    return res.rows[0];
  }
  return sqlite.prepare(sql).get(...norm(params));
}

async function run(sql, params = []) {
  if (isPg) {
    const res = await pool.query(toPgSql(sql), params);
    return { changes: res.rowCount };
  }
  const info = sqlite.prepare(sql).run(...norm(params));
  return { changes: info.changes, lastInsertRowid: info.lastInsertRowid };
}

/**
 * إدخال سجل وإرجاع المعرّف الجديد.
 * الاستعلام يجب أن ينتهي بـ RETURNING id (مدعوم في PostgreSQL و SQLite الحديث).
 */
async function insert(sql, params = []) {
  const row = await get(`${sql} RETURNING id`, params);
  return row ? row.id : null;
}

/** إدخال مع تجاهل التعارض على قيد فريد (لكلا المحركين) */
async function insertIgnore(sql, params = [], conflictCols) {
  if (isPg) {
    await pool.query(`${toPgSql(sql)} ON CONFLICT (${conflictCols}) DO NOTHING`, params);
    return;
  }
  sqlite.prepare(sql.replace(/^INSERT\s+INTO/i, 'INSERT OR IGNORE INTO')).run(...norm(params));
}

/* ============================================================
   التهيئة + Migrations
   ============================================================ */

const SQLITE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT    NOT NULL,
    email           TEXT    NOT NULL UNIQUE,
    password_hash   TEXT    NOT NULL,
    role            TEXT    NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
    plan            TEXT    NOT NULL DEFAULT 'free'  CHECK (plan IN ('free', 'pro')),
    plan_expires_at TEXT,
    grade           TEXT,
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
  CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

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

  CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS subjects (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    name         TEXT    NOT NULL,
    stage        TEXT    NOT NULL DEFAULT '',
    description  TEXT    NOT NULL DEFAULT '',
    icon         TEXT    NOT NULL DEFAULT '📘',
    color        TEXT    NOT NULL DEFAULT '#4f46e5',
    sort_order   INTEGER NOT NULL DEFAULT 0,
    is_published INTEGER NOT NULL DEFAULT 1,
    created_at   TEXT    NOT NULL
  );

  CREATE TABLE IF NOT EXISTS units (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    subject_id   INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
    title        TEXT    NOT NULL,
    description  TEXT    NOT NULL DEFAULT '',
    sort_order   INTEGER NOT NULL DEFAULT 0,
    is_published INTEGER NOT NULL DEFAULT 1,
    created_at   TEXT    NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_units_subject ON units(subject_id);

  CREATE TABLE IF NOT EXISTS lessons (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    unit_id      INTEGER NOT NULL REFERENCES units(id) ON DELETE CASCADE,
    title        TEXT    NOT NULL,
    content      TEXT    NOT NULL DEFAULT '',
    video_url    TEXT    NOT NULL DEFAULT '',
    is_free      INTEGER NOT NULL DEFAULT 0,
    sort_order   INTEGER NOT NULL DEFAULT 0,
    is_published INTEGER NOT NULL DEFAULT 1,
    created_at   TEXT    NOT NULL,
    updated_at   TEXT    NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_lessons_unit ON lessons(unit_id);

  CREATE TABLE IF NOT EXISTS files (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT    NOT NULL,
    mime        TEXT    NOT NULL DEFAULT 'application/octet-stream',
    size        INTEGER NOT NULL DEFAULT 0,
    data        BLOB,
    uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at  TEXT    NOT NULL
  );

  CREATE TABLE IF NOT EXISTS materials (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    subject_id   INTEGER REFERENCES subjects(id) ON DELETE CASCADE,
    lesson_id    INTEGER REFERENCES lessons(id) ON DELETE SET NULL,
    title        TEXT    NOT NULL,
    description  TEXT    NOT NULL DEFAULT '',
    kind         TEXT    NOT NULL DEFAULT 'worksheet' CHECK (kind IN ('worksheet','file','link','project')),
    url          TEXT    NOT NULL DEFAULT '',
    file_id      INTEGER REFERENCES files(id) ON DELETE SET NULL,
    is_pro       INTEGER NOT NULL DEFAULT 0,
    steps        TEXT    NOT NULL DEFAULT '',
    sort_order   INTEGER NOT NULL DEFAULT 0,
    is_published INTEGER NOT NULL DEFAULT 1,
    created_at   TEXT    NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_materials_subject ON materials(subject_id);
  CREATE INDEX IF NOT EXISTS idx_materials_lesson ON materials(lesson_id);

  CREATE TABLE IF NOT EXISTS quizzes (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    subject_id     INTEGER REFERENCES subjects(id) ON DELETE SET NULL,
    lesson_id      INTEGER REFERENCES lessons(id) ON DELETE SET NULL,
    title          TEXT    NOT NULL,
    description    TEXT    NOT NULL DEFAULT '',
    time_limit_min INTEGER NOT NULL DEFAULT 0,
    pass_score     INTEGER NOT NULL DEFAULT 50,
    category       TEXT    NOT NULL DEFAULT 'practice',
    is_pro         INTEGER NOT NULL DEFAULT 0,
    is_published   INTEGER NOT NULL DEFAULT 1,
    created_at     TEXT    NOT NULL,
    updated_at     TEXT    NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_quizzes_subject ON quizzes(subject_id);

  CREATE TABLE IF NOT EXISTS questions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    quiz_id     INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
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
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    quiz_id     INTEGER NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    started_at  TEXT    NOT NULL,
    finished_at TEXT    NOT NULL,
    score       REAL    NOT NULL DEFAULT 0,
    max_score   REAL    NOT NULL DEFAULT 0,
    percent     REAL    NOT NULL DEFAULT 0,
    passed      INTEGER NOT NULL DEFAULT 0,
    answers     TEXT    NOT NULL DEFAULT '{}'
  );
  CREATE INDEX IF NOT EXISTS idx_attempts_user ON quiz_attempts(user_id);
  CREATE INDEX IF NOT EXISTS idx_attempts_quiz ON quiz_attempts(quiz_id);

  CREATE TABLE IF NOT EXISTS lesson_progress (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lesson_id    INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    completed_at TEXT    NOT NULL,
    UNIQUE (user_id, lesson_id)
  );
`;

async function runPgMigrations() {
  await pool.query(
    'CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)'
  );
  const appliedRows = await pool.query('SELECT name FROM schema_migrations');
  const applied = new Set(appliedRows.rows.map((r) => r.name));

  const files = fs.existsSync(MIGRATIONS_DIR)
    ? fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort()
    : [];

  for (const file of files) {
    if (applied.has(file)) continue;
    const sqlText = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sqlText);
      await client.query('INSERT INTO schema_migrations (name, applied_at) VALUES ($1, $2)', [
        file,
        new Date().toISOString(),
      ]);
      await client.query('COMMIT');
      console.log(`[db] تم تطبيق الـ migration: ${file}`);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw new Error(`فشل تطبيق ${file}: ${err.message}`);
    } finally {
      client.release();
    }
  }
}

/** تهيئة قاعدة البيانات: ترحيلات PostgreSQL أو إنشاء جداول SQLite */
async function initDb() {
  if (isPg) {
    await runPgMigrations();
    await pool.query('SELECT 1');
    return;
  }
  sqlite.exec(SQLITE_SCHEMA);
  // ترقيات أعمدة لنسخ SQLite القديمة (ALTER TABLE لا يدعم IF NOT EXISTS في SQLite)
  for (const stmt of [
    'ALTER TABLE users ADD COLUMN trial_ends_at TEXT',
    "ALTER TABLE quizzes ADD COLUMN category TEXT NOT NULL DEFAULT 'practice'",
    // الصف الدراسي للطالب (نظير migration 005_user_grade.sql على PostgreSQL)
    'ALTER TABLE users ADD COLUMN grade TEXT',
  ]) {
    try {
      sqlite.exec(stmt);
    } catch {
      /* العمود موجود مسبقًا */
    }
  }
}

async function close() {
  if (isPg) await pool.end();
  else if (sqlite) sqlite.close();
}

module.exports = {
  isPg,
  driver: isPg ? 'postgres' : 'sqlite',
  all,
  get,
  run,
  insert,
  insertIgnore,
  initDb,
  close,
  toPgSql,
  get pool() {
    return pool;
  },
};
