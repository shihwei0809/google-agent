-- Cloudflare D1 SQLite Schema for 企業 SOP 互動影音教學平台 (v2.0.0)
-- 共用主庫 (hs-material-report-db) + edu_* 表前綴隔離，嚴禁整表 DELETE+INSERT

CREATE TABLE IF NOT EXISTS edu_courses (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '一般SOP',
  summary TEXT NOT NULL DEFAULT '',
  external_video_url TEXT NOT NULL DEFAULT '',
  slides_json TEXT NOT NULL,
  doc_version TEXT NOT NULL DEFAULT 'v1.0',
  last_reviewed_at TEXT NOT NULL DEFAULT '',
  review_cycle_days INTEGER NOT NULL DEFAULT 365,
  reviewer TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_edu_courses_updated ON edu_courses(updated_at DESC);

CREATE TABLE IF NOT EXISTS edu_completions (
  id TEXT PRIMARY KEY,
  seq INTEGER,
  course_id TEXT NOT NULL,
  course_title TEXT NOT NULL,
  learner_name TEXT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  total_questions INTEGER NOT NULL DEFAULT 0,
  mode TEXT NOT NULL DEFAULT 'self',
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_edu_completions_course ON edu_completions(course_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_edu_completions_created ON edu_completions(created_at DESC);

CREATE TABLE IF NOT EXISTS edu_live_sessions (
  course_id TEXT PRIMARY KEY,
  current_slide INTEGER NOT NULL DEFAULT 1,
  round_id INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS edu_live_votes (
  session_key TEXT PRIMARY KEY,
  course_id TEXT NOT NULL,
  round_id INTEGER NOT NULL,
  slide_index INTEGER NOT NULL,
  learner_name TEXT NOT NULL,
  answer TEXT NOT NULL,
  is_correct INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_edu_live_votes_lookup ON edu_live_votes(course_id, round_id, slide_index);

CREATE TABLE IF NOT EXISTS edu_live_audio (
  course_id TEXT PRIMARY KEY,
  active INTEGER NOT NULL DEFAULT 0,
  sfu_session_id TEXT NOT NULL DEFAULT '',
  track_name TEXT NOT NULL DEFAULT '',
  started_at TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS edu_live_presence (
  course_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  learner_name TEXT NOT NULL DEFAULT '未填姓名學員',
  role TEXT NOT NULL DEFAULT 'student',
  listening INTEGER NOT NULL DEFAULT 0,
  last_seen_ms INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (course_id, client_id)
);
CREATE INDEX IF NOT EXISTS idx_edu_live_presence_active ON edu_live_presence(course_id, last_seen_ms DESC);

CREATE TABLE IF NOT EXISTS edu_live_audio_chunks (
  course_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  data_b64 TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (course_id, seq)
);
