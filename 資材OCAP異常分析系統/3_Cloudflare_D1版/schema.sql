-- 資材 OCAP 異常通報與常態化分析系統 (material-ocap-pwa)
-- 共用資料庫：hs-material-report-db (59cf5d46-4aa5-401a-bc57-29996b4b25c9)
-- 專屬資料表前綴：ocap_

CREATE TABLE IF NOT EXISTS ocap_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seq INTEGER NOT NULL UNIQUE,
  ocap_no TEXT NOT NULL UNIQUE,
  client_uid TEXT UNIQUE,
  reporter TEXT NOT NULL DEFAULT 'shihwei',
  occurred_at_tw TEXT NOT NULL,
  detected_at_tw TEXT NOT NULL,
  area TEXT NOT NULL,
  material TEXT NOT NULL,
  shift TEXT NOT NULL DEFAULT '日班',
  severity TEXT NOT NULL CHECK (severity IN ('L0', 'L1', 'L2', 'L3')),
  sop_ref TEXT DEFAULT '',
  phenomenon TEXT NOT NULL,
  description TEXT NOT NULL,
  containment_json TEXT NOT NULL DEFAULT '[]',
  containment_note TEXT DEFAULT '',
  root_causes_json TEXT NOT NULL DEFAULT '[]',
  root_cause_detail TEXT DEFAULT '',
  poka_yoke_level TEXT DEFAULT '',
  capa_action TEXT DEFAULT '',
  owner TEXT DEFAULT '',
  due_date TEXT DEFAULT '',
  photos_json TEXT NOT NULL DEFAULT '[]',
  close_photo TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'closed')),
  closed_at_tw TEXT DEFAULT '',
  source_system TEXT DEFAULT 'ocap',
  source_ref_no TEXT DEFAULT '',
  record_date_tw TEXT NOT NULL,
  created_at_tw TEXT NOT NULL,
  updated_at_tw TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ocap_records_date ON ocap_records(record_date_tw DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_ocap_records_area ON ocap_records(area, severity);
CREATE INDEX IF NOT EXISTS idx_ocap_records_status ON ocap_records(status, due_date);

CREATE TABLE IF NOT EXISTS ocap_options (
  group_key TEXT PRIMARY KEY,
  items_json TEXT NOT NULL,
  updated_at_tw TEXT NOT NULL
);
