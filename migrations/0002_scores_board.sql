-- Scores (elylarp-score-v1), the launching wallet and the price at check time, so the board can list, filter and rank
-- without opening every stored result. Older rows keep NULLs and are filled in when they are next opened.
ALTER TABLE reports ADD COLUMN story_score INTEGER;
ALTER TABLE reports ADD COLUMN story_word TEXT;
ALTER TABLE reports ADD COLUMN holders_score INTEGER;
ALTER TABLE reports ADD COLUMN holders_word TEXT;
ALTER TABLE reports ADD COLUMN total_score INTEGER;
ALTER TABLE reports ADD COLUMN investigated INTEGER NOT NULL DEFAULT 0;
ALTER TABLE reports ADD COLUMN dev TEXT;
ALTER TABLE reports ADD COLUMN price_usd REAL;
ALTER TABLE reports ADD COLUMN fdv_usd REAL;
ALTER TABLE reports ADD COLUMN summary TEXT;
CREATE INDEX IF NOT EXISTS reports_dev ON reports (dev);
-- Bot state (the X bot's last-read mention id).
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL);
