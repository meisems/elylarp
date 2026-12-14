-- ElyLarp: one D1 database. Reports are public evidence (no personal data); quotas hold only salted hashes of the
-- connecting address and expire within the hour; captures keep each source page's first-seen hash and statements.
CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  address TEXT NOT NULL,
  symbol TEXT,
  name TEXT,
  story TEXT NOT NULL,       -- narrative status: supported | partly-supported | unverified | contradicted | not-assessed
  holders TEXT NOT NULL,     -- distribution status: clear | flags | insufficient | not-run
  contract TEXT NOT NULL,    -- coin stamp: OK | SKETCHY | RISKY | UNREAD
  listed INTEGER NOT NULL DEFAULT 1, -- 0: has a person's own claim or links, reachable by link only, never on the board
  via TEXT NOT NULL DEFAULT 'web',   -- web | telegram
  created_at INTEGER NOT NULL,
  duration_ms INTEGER,
  result TEXT NOT NULL
);
CREATE INDEX reports_address ON reports (address, created_at DESC);
CREATE INDEX reports_recent ON reports (listed, created_at DESC);

CREATE TABLE quotas (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);

CREATE TABLE captures (
  url TEXT PRIMARY KEY,
  sha256 TEXT NOT NULL,
  first_seen_at INTEGER NOT NULL,
  statements TEXT NOT NULL
);
