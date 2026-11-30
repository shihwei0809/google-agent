-- 萌車學霸大冒險專屬資料表 (共用 hs-material-report-db，採 race_ 前綴隔離)

CREATE TABLE IF NOT EXISTS race_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_name TEXT NOT NULL,
  class_name TEXT NOT NULL DEFAULT '未填班級',
  subject TEXT NOT NULL,
  grade INTEGER NOT NULL,
  unit_id TEXT NOT NULL,
  unit_title TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'race',
  correct_count INTEGER NOT NULL DEFAULT 0,
  total_count INTEGER NOT NULL DEFAULT 10,
  score INTEGER NOT NULL DEFAULT 0,
  stars INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_race_records_score ON race_records(score DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_race_records_unit ON race_records(subject, grade, unit_id);

CREATE TABLE IF NOT EXISTS race_mistakes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject TEXT NOT NULL,
  grade INTEGER NOT NULL,
  unit_id TEXT NOT NULL,
  prompt TEXT NOT NULL,
  answer TEXT NOT NULL,
  wrong_count INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL,
  UNIQUE(unit_id, prompt)
);

CREATE INDEX IF NOT EXISTS idx_race_mistakes_hot ON race_mistakes(wrong_count DESC);

CREATE TABLE IF NOT EXISTS race_custom_packs (
  pack_code TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  grade INTEGER NOT NULL,
  pack_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
