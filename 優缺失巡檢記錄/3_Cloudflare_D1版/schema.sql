-- 優缺失巡檢記錄系統 (inspection-log-pwa)
-- 共用資料庫：hs-material-report-db (59cf5d46-4aa5-401a-bc57-29996b4b25c9)
-- 專屬資料表前綴：insp_

CREATE TABLE IF NOT EXISTS insp_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seq INTEGER NOT NULL UNIQUE,
  record_no TEXT NOT NULL UNIQUE,
  client_uid TEXT UNIQUE,
  type TEXT NOT NULL CHECK (type IN ('deficiency', 'strength')),
  inspector TEXT NOT NULL DEFAULT 'shihwei',
  location TEXT NOT NULL,
  target_person TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '5S整理整頓',
  severity TEXT DEFAULT '一般',
  item_code TEXT DEFAULT '',
  points REAL DEFAULT NULL,
  person_points_json TEXT DEFAULT '',
  due_date TEXT DEFAULT '',
  praise_action TEXT DEFAULT '',
  description TEXT NOT NULL,
  photos_json TEXT NOT NULL DEFAULT '[]',
  audio_json TEXT DEFAULT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  close_note TEXT DEFAULT '',
  close_photo TEXT DEFAULT '',
  closed_by TEXT DEFAULT '',
  closed_at_tw TEXT DEFAULT '',
  record_date_tw TEXT NOT NULL,
  created_at_tw TEXT NOT NULL,
  updated_at_tw TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_insp_records_date ON insp_records(record_date_tw DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_insp_records_type ON insp_records(type, status);
CREATE INDEX IF NOT EXISTS idx_insp_records_loc ON insp_records(location);

CREATE TABLE IF NOT EXISTS insp_options (
  group_key TEXT PRIMARY KEY,
  items_json TEXT NOT NULL,
  updated_at_tw TEXT NOT NULL
);
