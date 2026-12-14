-- 儲槽作業日報長期趨勢分析系統 (tank-daily-trend)
-- 共用 D1：hs-material-report-db（專屬前綴 tt_*）

CREATE TABLE IF NOT EXISTS tt_records (
  plant TEXT NOT NULL,
  tank TEXT NOT NULL,
  date TEXT NOT NULL,
  prod TEXT DEFAULT '',
  am_lvl REAL,
  am_kg REAL,
  am_temp REAL,
  pm_lvl REAL,
  pm_kg REAL,
  pm_temp REAL,
  edited INTEGER DEFAULT 0,
  edit_note TEXT DEFAULT '',
  updated_at TEXT DEFAULT '',
  PRIMARY KEY (plant, tank, date)
);

CREATE INDEX IF NOT EXISTS idx_tt_plant_date ON tt_records (plant, date);
CREATE INDEX IF NOT EXISTS idx_tt_plant_tank_date ON tt_records (plant, tank, date);

CREATE TABLE IF NOT EXISTS tt_charts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  plant TEXT NOT NULL DEFAULT 'plant1',
  metric TEXT NOT NULL DEFAULT 'ton',
  slot TEXT NOT NULL DEFAULT 'both',
  tanks_json TEXT NOT NULL DEFAULT '[]',
  sort_order INTEGER DEFAULT 0,
  updated_at TEXT DEFAULT ''
);

INSERT OR IGNORE INTO tt_charts (id, title, plant, metric, slot, tanks_json, sort_order, updated_at) VALUES
('c1', '鴻勝一廠｜IPA / EG 存量長期趨勢', 'plant1', 'ton',  'both', '["TK-604A","TK-604B","TK-603"]', 10, '2026-12-14'),
('c2', '鴻勝一廠｜儲槽溫度監控 (℃)',      'plant1', 'temp', 'both', '["TK-604A","TK-604B","TK-603"]', 20, '2026-12-14'),
('c3', '崙尾｜TK617 / TK618 存量趨勢',    'lunwei', 'ton',  'both', '["TK617","TK618","TK-605"]',     30, '2026-12-14');
