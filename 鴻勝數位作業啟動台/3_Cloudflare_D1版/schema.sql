-- 鴻勝數位作業啟動台 (hs-work-hub) D1 資料表結構
-- 共用資料庫：hs-material-report-db (專屬前綴 hub_*)

CREATE TABLE IF NOT EXISTS hub_apps (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  desc TEXT DEFAULT '',
  icon TEXT DEFAULT '🚀',
  role TEXT DEFAULT 'ops',
  badge TEXT DEFAULT '',
  url TEXT NOT NULL,
  video_url TEXT DEFAULT '',
  is_locked INTEGER DEFAULT 0,
  is_hidden INTEGER DEFAULT 0,
  custom_pin_hash TEXT DEFAULT '',
  sort_order INTEGER DEFAULT 100,
  updated_at TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS hub_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT DEFAULT ''
);

-- 預設 15 個現役系統（原物料季年報系統、產品製程流程圖預設 is_locked = 1）
INSERT OR IGNORE INTO hub_apps (id, name, desc, icon, role, badge, url, video_url, is_locked, is_hidden, sort_order, updated_at) VALUES
('wb',        '地磅過磅記錄系統',     '一般車、跨日甩櫃、小包材拆重與 T100 排程匯入', '⚖️', 'ops',  'v1.1.5', 'https://weighbridge-log-system.pages.dev',      '', 0, 0, 10, '2026-12-13'),
('recycle',   '回收液入料記錄',       '取樣、入料、卸畢流量與現場拍照歸檔',           '♻️', 'ops',  'D1+R2',  'https://recycle-portal.pages.dev',              '', 0, 0, 20, '2026-12-13'),
('rack',      '儲位記錄系統',         '2,635 格倉庫儲位查詢、每日盤點與儲區看板',     '🏭', 'ops',  '倉管',   'https://storage-rack-pwa.pages.dev',            '', 0, 0, 30, '2026-12-13'),
('hose',      '軟管對刷稽核系統',     '現場槽車軟管雙重條碼對刷防呆稽核',             '🔗', 'ops',  '防呆',   'https://hongsheng-web-portal.pages.dev',        '', 0, 0, 40, '2026-12-13'),
('wi',        'SOP / WI 電子檢點',    '6.1～6.5 檢點表電子化填寫、主管簽核與暫存',    '📋', 'ops',  '檢點',   'https://wi-checklist-system.pages.dev',         '', 0, 0, 50, '2026-12-13'),
('qc',        'QC 檢驗即時看板',      '送樣進度追蹤、檢驗結果回報與工單查詢',         '🧪', 'qc',   '即時',   'https://qc-samples.pages.dev',                  '', 0, 0, 60, '2026-12-13'),
('coa',       '三合一單與 COA 核對',  '進貨三合一單與 COA 五重核對與拍照留存',        '🔍', 'qc',   'D1+R2',  'https://coa-check-pwa.pages.dev',               '', 0, 0, 70, '2026-12-13'),
('temp',      '彰濱溫度通報系統',     '環境溫度監測、高溫告警與原料溫控紀錄',         '🌡️', 'qc',   '告警',   'https://weather-monitor-pwa.pages.dev',         '', 0, 0, 80, '2026-12-13'),
('ipa-plan',  'IPA 動態生產排程',     'IPA 儲槽排程、T100 訂單整合與進耗存追蹤',      '🗓️', 'plan', '排程',   'https://ipa-pwa-app.pages.dev',                 '', 0, 0, 90, '2026-12-13'),
('ipa-quote', 'IPA 報價與船期追蹤',   '匯率、多化工品報價與進口船期看板',             '🚢', 'plan', '採購',   'https://ipa-quote-vessel-tracker.pages.dev',    '', 0, 0, 100,'2026-12-13'),
('report',    '原物料季年報系統',     '月度指標、日常管理與重點專案彙整（限授權人員）','📈', 'plan', '管理',   'https://hs-material-quarterly-report.pages.dev','', 1, 0, 110,'2026-12-13'),
('flow',      '產品製程流程圖',       '互動式製程節點查詢與規格對照（限授權人員）',   '🔀', 'plan', '製程',   'https://product-flowchart.web.app',             '', 1, 0, 120,'2026-12-13'),
('edu',       '企業教育訓練教材',     '氮氣閥、ISO Tank 卸料安全教材與線上測驗',      '🎓', 'edu',  '測驗',   'https://education-training-pwa.pages.dev',      '', 0, 0, 130,'2026-12-13'),
('video',     '互動教學影片課堂',     '影片課程、完課追蹤與現場同步投票',             '🎬', 'edu',  '課堂',   'https://edu-video-pwa.pages.dev',               '', 0, 0, 140,'2026-12-13'),
('checkin',   '活動簽到與滿意度',     '企業活動現場掃碼原子報到與問卷統計',           '✅', 'edu',  '行政',   'https://event-checkin-system.pages.dev',        '', 0, 0, 150,'2026-12-13');

INSERT OR IGNORE INTO hub_config (key, value, updated_at) VALUES
('notice_text', '地磅過磅系統已升級 v1.1.5（依客戶自動篩選槽號）；平板請點「加到主畫面」安裝單一入口。', '2026-12-13'),
('hub_title', '鴻勝數位作業啟動台', '2026-12-13'),
('hub_subtitle', '全廠 PWA 單一入口｜點圖示即開、免裝十幾個 App', '2026-12-13');
