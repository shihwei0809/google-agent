-- 鴻勝地磅過磅記錄系統 (共用 hs-material-report-db，專屬前綴 wb_)
CREATE TABLE IF NOT EXISTS wb_records (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  flow TEXT NOT NULL,
  mode TEXT NOT NULL,
  sub TEXT NOT NULL,
  in_time TEXT NOT NULL,
  out_time TEXT DEFAULT '',
  slip_in TEXT DEFAULT '',
  slip_out TEXT DEFAULT '',
  cust TEXT DEFAULT '',
  prod TEXT DEFAULT '',
  tank_no TEXT DEFAULT '',
  in_truck TEXT DEFAULT '',
  in_head REAL DEFAULT 0,
  in_gross REAL DEFAULT 0,
  out_truck TEXT DEFAULT '',
  out_head REAL DEFAULT 0,
  out_gross REAL DEFAULT 0,
  deduct REAL DEFAULT 0,
  net_weight REAL DEFAULT 0,
  erp_done INTEGER DEFAULT 0,
  packages_json TEXT DEFAULT '[]',
  updated_at TEXT DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_wb_records_status ON wb_records(status);
CREATE INDEX IF NOT EXISTS idx_wb_records_tank ON wb_records(tank_no);

CREATE TABLE IF NOT EXISTS wb_tanks (
  tank_no TEXT PRIMARY KEY,
  vendor TEXT DEFAULT '',
  prod TEXT DEFAULT '',
  empty_weight REAL NOT NULL,
  updated TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS wb_customers (
  name TEXT PRIMARY KEY,
  default_prod TEXT DEFAULT '',
  default_mode TEXT DEFAULT '一般車',
  updated TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS wb_pkg_presets (
  name TEXT PRIMARY KEY,
  kind TEXT DEFAULT '產品包材',
  unit_weight REAL NOT NULL,
  tare_weight REAL DEFAULT 0,
  pallet_name TEXT DEFAULT '',
  per_pallet_qty REAL DEFAULT 0,
  note TEXT DEFAULT '',
  updated TEXT DEFAULT ''
);
