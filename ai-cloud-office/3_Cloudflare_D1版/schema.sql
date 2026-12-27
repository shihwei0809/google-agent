-- AI 雲端辦公室 (ai-cloud-office) 專屬資料表（前綴 off_，併存於 hs-material-report-db）

CREATE TABLE IF NOT EXISTS off_meetings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  topic TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open', -- open | closed
  conclusion TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  closed_at TEXT,
  is_test INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS off_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  meeting_id INTEGER NOT NULL,
  sender TEXT NOT NULL,
  content TEXT NOT NULL,
  msg_type TEXT NOT NULL DEFAULT 'message', -- message | decision | summary
  created_at TEXT NOT NULL,
  FOREIGN KEY (meeting_id) REFERENCES off_meetings(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_off_messages_meeting ON off_messages(meeting_id, id);

CREATE TABLE IF NOT EXISTS off_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  meeting_id INTEGER,
  title TEXT NOT NULL,
  assignee TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'todo', -- todo | doing | done | blocked
  blocked_reason TEXT NOT NULL DEFAULT '',
  due_date TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  is_test INTEGER NOT NULL DEFAULT 0,
  source_key TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_off_tasks_source_key ON off_tasks(source_key);

CREATE TABLE IF NOT EXISTS off_profiles (
  member_name TEXT PRIMARY KEY,
  specialty TEXT NOT NULL DEFAULT '',
  tier TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS off_decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  meeting_id INTEGER,
  meeting_title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  decided_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS off_memories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '',
  source_meeting_id INTEGER,
  superseded_by_decision_id INTEGER,
  author TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS off_read_cursors (
  member_name TEXT NOT NULL,
  meeting_id INTEGER NOT NULL,
  last_read_message_id INTEGER NOT NULL DEFAULT 0,
  last_active_at TEXT NOT NULL,
  PRIMARY KEY (member_name, meeting_id)
);

CREATE TABLE IF NOT EXISTS off_member_activity (
  member_name TEXT PRIMARY KEY,
  last_active_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS off_avatars (
  member_name TEXT PRIMARY KEY,
  mime_type TEXT NOT NULL,
  data_base64 TEXT NOT NULL,
  etag TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS off_users (
  name TEXT PRIMARY KEY,
  role TEXT NOT NULL DEFAULT '與會者',
  is_boss INTEGER NOT NULL DEFAULT 0,
  password_hash TEXT NOT NULL,
  session_token TEXT NOT NULL UNIQUE,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS off_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS off_audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id INTEGER,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_off_audit_created ON off_audit_log(id DESC);
