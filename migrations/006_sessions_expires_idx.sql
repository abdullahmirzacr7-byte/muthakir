-- فهرس حذف الجلسات المنتهية (التنظيف الدوري: DELETE FROM sessions WHERE expires_at < ?)
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions (expires_at);
