# 📊 Cloudflare D1 跨專案資料庫與資料表全域對照總表

> **最後更新日期**：2026-12-20  
> **建立目的**：集中記錄所有 Cloudflare Pages / Workers 專案所綁定之 **D1 資料庫名稱、Database UUID、R2 Bucket、線上網址與資料表歸屬**，方便後續維運快速反查「哪個系統連哪座 D1」，並防止跨系統資料表撞名。  
> **防撞鐵律**：Cloudflare D1 免費版上限為 **10 座資料庫**（目前使用 **6 / 10 座**，單庫上限 500 MB）。往後新系統優先併入 `hs-material-report-db` 等既有共用庫，**所有資料表必須加上系統專屬前綴**（例如 `wi_`、`race_`、`edu_`、`sk_`），並同步更新本總表與「說明書中心」。

---

## 1. 現役 D1 資料庫總覽（共 6 / 10 座）

| # | D1 資料庫名稱 | Database UUID | 併存系統數 | 共用系統清單（Pages 專案名） | 搭配 R2 / 其他 |
|---|---|---|---|---|---|
| 1 | **`hs-material-report-db`** | `59cf5d46-4aa5-401a-bc57-29996b4b25c9` | 9 | 原物料季年報 (`hs-material-quarterly-report`)、SOP/WI 電子檢點 (`wi-checklist-system`)、互動教學影片平台 (`edu-video-pwa`)、萌車學霸大冒險 (`chibi-race-academy`)、地磅過磅記錄 (`weighbridge-log-system`)、鴻勝數位作業啟動台 (`hs-work-hub`)、儲槽作業日報趨勢分析 (`tank-daily-trend`)、優缺失巡檢記錄 (`inspection-log-pwa`)、資材 OCAP 異常分析 (`material-ocap-pwa`) | ⭐ 新專案優先共用主庫 |
| 2 | **`egups-db`** | `b87a145c-937d-430b-94f0-1962255abd04` | 3 | 回收液入料記錄 (`recycle-portal`)、三合一單與 COA 核對 (`coa-check-pwa`)、IPA 報價與船期追蹤 (`ipa-quote-vessel-tracker`) | R2：`recycle-photos`、`coa-check-photos` |
| 3 | **`weather-monitor-db`** | `521c2592-1953-42a3-a559-bd403c8d3017` | 3 | 溫度通報 (`weather-monitor-pwa`)、企業教育訓練教材 (`education-training-pwa`)、AI 個人保養網站 V8 (`skincare-ai-website`) | R2：`training-materials`；Workers AI |
| 4 | **`qc-db`** | `a4cbfe74-f067-462b-b70a-be242f9fafb9` | 2 | 鴻勝 QC 檢驗即時看板 (`qc-samples`)、IPA 專用動態生產排程 (`ipa-pwa-app`) | — |
| 5 | **`storage-rack-db`** | `7d562a45-6dd3-43e7-a6c4-d266cfdb22d5` | 1 | 儲位記錄系統 (`storage-rack-pwa`) | — |
| 6 | **`event-checkin-db`** | `586b3f3a-4682-4282-9e9c-f2a96ab14847` | 1 | 企業活動簽到與滿意度系統 (`event-checkin-system`) | — |

---

## 2. 快速反查表（依系統名稱查找所屬 D1）

| 系統名稱 | Pages 專案 / 線上網址 | 所屬 D1 資料庫 | R2 Bucket | 資料表前綴 / 主要表 |
|---|---|---|---|---|
| **原物料季年報系統** | `https://hs-material-quarterly-report.pages.dev` | `hs-material-report-db` | — | `monthly_metrics`, `daily_management`, `key_projects` |
| **SOP 與 WI 檢查表電子化檢點** | `https://wi-checklist-system.pages.dev` | `hs-material-report-db` | — | `wi_*` (`wi_templates`, `wi_records`, `wi_saved_signatures`, `wi_drafts`) |
| **互動教學影片與課堂平台** | `https://edu-video-pwa.pages.dev` | `hs-material-report-db` | — | `edu_*` (`edu_courses`, `edu_completions`, `edu_live_*`) |
| **萌車學霸大冒險 (1–6年級)** | `https://chibi-race-academy.pages.dev` | `hs-material-report-db` | — | `race_*` (`race_records`, `race_mistakes`, `race_custom_packs`) |
| **地磅過磅記錄系統** | `https://weighbridge-log-system.pages.dev` | `hs-material-report-db` | — | `wb_*` (`wb_records`, `wb_tanks`, `wb_customers`, `wb_pkg_presets`) |
| **鴻勝數位作業啟動台** | `https://hs-work-hub.pages.dev` | `hs-material-report-db` | — | `hub_*` (`hub_apps`, `hub_config`) |
| **儲槽作業日報趨勢分析** | `https://tank-daily-trend.pages.dev` | `hs-material-report-db` | — | `tt_*` (`tt_records`, `tt_charts`) |
| **優缺失巡檢記錄系統** | `https://inspection-log-pwa.pages.dev` | `hs-material-report-db` | — | `insp_*` (`insp_records`, `insp_options`) |
| **資材 OCAP 異常分析系統** | `https://material-ocap-pwa.pages.dev` | `hs-material-report-db` | — | `ocap_*` (`ocap_records`, `ocap_options`) |
| **回收液入料記錄系統** | `https://recycle-portal.pages.dev` | `egups-db` | `recycle-photos` | `recycle_records`, `flow_data`, `api_logs`, `system_config` |
| **三合一單與 COA 核對系統** | `https://coa-check-pwa.pages.dev` | `egups-db` | `coa-check-photos` | `coa_verification_logs`, `DataStore`, `ArchiveStore` |
| **IPA 報價與船期追蹤系統** | `https://ipa-quote-vessel-tracker.pages.dev` | `egups-db` | — | `fx_rates`, `chemical_quotes`, `shipment_tracking` |
| **溫度通報系統** | `https://weather-monitor-pwa.pages.dev` | `weather-monitor-db` | — | `config`, `temperature_logs`, `alert_logs`, `materials`, `chat_logs` |
| **企業教育訓練教材平台** | `https://education-training-pwa.pages.dev` | `weather-monitor-db` | `training-materials` | `nitrogen_valve_exam_records` 及教材結構／測驗表 |
| **AI 個人保養網站 V8** | `https://skincare-ai-website.pages.dev` | `weather-monitor-db` | — | `sk_*` (`sk_users`, `sk_products`, `sk_routines`, `sk_checklist` 等 10 表) |
| **鴻勝 QC 檢驗即時看板** | `https://qc-samples.pages.dev` | `qc-db` | — | `QC_Samples`, `Accounts`, `System_Config`, `Orders`, `Employees` |
| **IPA 專用動態生產排程** | `https://ipa-pwa-app.pages.dev` | `qc-db` | — | `ipa_data`, `ipa_archives`, `T100_Orders`, `recycle_records` |
| **儲位記錄系統** | `https://storage-rack-pwa.pages.dev` | `storage-rack-db` | — | `locations`, `daily_logs`, `warehouse_settings`, `users`, `warehouses` |
| **企業活動簽到與滿意度系統** | `https://event-checkin-system.pages.dev` | `event-checkin-db` | — | `event_settings`, `roster`, `surveys` |

---

## 3. 各 D1 資料庫詳細歸屬清單

### ① `hs-material-report-db` (`59cf5d46-4aa5-401a-bc57-29996b4b25c9`)
> ⭐ **新專案預設共用主庫**（APAC 區域，Binding：`DB`）

| 所屬系統 | 專案目錄 | 資料表名稱 | 用途說明 |
|---|---|---|---|
| **原物料季年報** | `季年報資料\3_Cloudflare_D1版` | `monthly_metrics`, `daily_management`, `key_projects` | 月度指標、日常管理與重點專案 |
| **SOP/WI 電子檢點** | `SOP與WI 檢查表電子化檢點\3_Cloudflare_D1版` | `wi_templates`, `wi_records`, `wi_saved_signatures`, `wi_drafts` | 6.1～6.5 檢點模板、檢點紀錄、主管簽名庫與跨機暫存 |
| **互動教學影片平台** | `第一類_核心網頁與互動系統\互動式網站\3_Cloudflare_D1版` | `edu_courses`, `edu_completions`, `edu_live_sessions`, `edu_live_votes`, `edu_live_audio`, `edu_live_presence`, `edu_live_audio_chunks` | 課程管理、完課紀錄、同步課堂投票與語音廣播狀態 |
| **萌車學霸大冒險** | `萌車學霸大冒險_英文數學1-6年級\3_Cloudflare_D1版` | `race_records`, `race_mistakes`, `race_custom_packs` | 學習闖關成績、錯題本與自訂題包 |
| **地磅過磅記錄系統** | `地磅過磅記錄\3_Cloudflare_D1版` | `wb_records`, `wb_tanks`, `wb_customers`, `wb_pkg_presets` | 地磅進出場過磅紀錄、空櫃主檔、客戶與包材棧板主檔 |
| **鴻勝數位作業啟動台** | `鴻勝數位作業啟動台\3_Cloudflare_D1版` | `hub_apps`, `hub_config` | 全廠共用系統入口卡片、機密系統鎖定設定、SHA-256 密碼雜湊與公告 |
| **儲槽作業日報趨勢分析** | `儲槽作業日報\3_Cloudflare_D1版` | `tt_records`, `tt_charts` | 鴻勝一廠與崙尾 2024–2026 儲槽每日上下午紀錄（59,037 筆）、異常校正與自訂多圖設定 |
| **優缺失巡檢記錄系統** | `優缺失巡檢記錄\3_Cloudflare_D1版` | `insp_records`, `insp_options` | 現場優缺失語音／文字／拍照紀錄、結案複查與自訂快選選單雲端同步 |
| **資材 OCAP 異常分析系統** | `資材OCAP異常分析系統\3_Cloudflare_D1版` | `ocap_records`, `ocap_options` | 資材現場 L0 虛驚～L3 洩漏快報、未照 SOP 真因拆解、防呆等級 (L1~L4) 與常態分析 |

---

### ② `egups-db` (`b87a145c-937d-430b-94f0-1962255abd04`)
> Binding：`DB`

| 所屬系統 | 專案目錄 | 資料表名稱 | 用途說明 |
|---|---|---|---|
| **回收液入料記錄** | `回收液入料記錄\3_Cloudflare_D1版` | `recycle_records`, `flow_data`, `api_logs`, `system_config` | 回收液取樣／入料／卸畢紀錄、流量與日誌（搭配 R2：`recycle-photos`） |
| **三合一單與 COA 核對** | `第二類_生產管理與API串接\三合一單-to-PHP-Migration\3_Cloudflare_R2_D1版` | `coa_verification_logs`, `DataStore`, `ArchiveStore` | 三合一單與 COA 5 重核對紀錄與歸檔（搭配 R2：`coa-check-photos`） |
| **IPA 報價與船期追蹤** | `第二類_生產管理與API串接\IPA_報價與船期追蹤系統\3_Cloudflare_D1版` | `fx_rates`, `chemical_quotes`, `shipment_tracking` | 匯率、多化工品報價與船期追蹤（2026-11-26 自 `ipa_tracker_db` 遷入） |
| **歷史留存** | 教育訓練備份 | `nitrogen_valve_exam_records` | 歷史測驗紀錄備份表 |

---

### ③ `weather-monitor-db` (`521c2592-1953-42a3-a559-bd403c8d3017`)
> ✅ 庫內設有 `_system_registry` 系統登記表；Binding：`DB`

| 所屬系統 | 專案目錄 | 資料表名稱 | 用途說明 |
|---|---|---|---|
| **系統登記** | 全域通用 | `_system_registry` | 記錄本庫所有系統與資料表歸屬防忘表 |
| **溫度通報** | `第二類_生產管理與API串接\溫度通報\3_Cloudflare_D1版` | `config`, `temperature_logs`, `alert_logs`, `materials`, `chat_logs` | 彰濱環境溫度監測、高溫告警與設定（`obs_time` 已建索引） |
| **企業教育訓練教材** | `教育訓練教材\2_PWA_App版` | `nitrogen_valve_exam_records` 及教材結構／測驗紀錄表 | SOP 教材結構與作答紀錄（搭配 R2：`training-materials`） |
| **AI 個人保養網站 V8** | `第三類_AI代理與指南企劃\保養品\3_Cloudflare_D1版` | `sk_users`, `sk_summary`, `sk_products`, `sk_instructions`, `sk_routines`, `sk_sunscreens`, `sk_avoid_rules`, `sk_dupes`, `sk_checklist`, `sk_config` | 使用者 PIN、膚況摘要、產品庫存、早晚流程與每日勾選 |

---

### ④ `qc-db` (`a4cbfe74-f067-462b-b70a-be242f9fafb9`)
> Binding：`DB`

| 所屬系統 | 專案目錄 | 資料表名稱 | 用途說明 |
|---|---|---|---|
| **QC 檢驗即時看板** | `第二類_生產管理與API串接\QC-系統客製化電子化工廠\3_Cloudflare_D1版` | `QC_Samples`, `Accounts`, `System_Config`, `Orders`, `Employees` | QC 送樣檢驗看板、帳號、工單與人員（已建 `idx_qc_created` 等索引） |
| **IPA 動態生產排程** | `IPA 專用動態生產排程與進耗存整合系統\2_PWA_App版` | `ipa_data`, `ipa_archives`, `T100_Orders`, `recycle_records` | IPA 排程、歷史歸檔與 T100 訂單 |

---

### ⑤ `storage-rack-db` (`7d562a45-6dd3-43e7-a6c4-d266cfdb22d5`)
> Binding：`DB`

| 所屬系統 | 專案目錄 | 資料表名稱 | 用途說明 |
|---|---|---|---|
| **儲位記錄系統** | `儲位記錄\3_Cloudflare_D1版` | `locations`, `daily_logs`, `warehouse_settings`, `users`, `warehouses` | 倉庫儲位（2,635 格）、每日盤點與帳號管理 |

---

### ⑥ `event-checkin-db` (`586b3f3a-4682-4282-9e9c-f2a96ab14847`)
> Binding：`DB`

| 所屬系統 | 專案目錄 | 資料表名稱 | 用途說明 |
|---|---|---|---|
| **企業活動簽到與滿意度** | `簽到系統\3_Cloudflare_D1版` | `event_settings`, `roster`, `surveys` | 活動設定、現場人員原子報到名單與滿意度問卷 |

---

## 4. 其他非 D1 Cloudflare 專案與已刪除歷史庫

### 非 D1 Cloudflare 專案
| 專案名稱 | 專案目錄 | 使用之 Cloudflare 資源 |
|---|---|---|
| `prod-planner-pwa` | `ACT動態生產排程與進耗存整合系統` | 純 Cloudflare Pages（資料走 Google Sheets / GAS） |
| `n-series-barcode-check` | `第二類_生產管理與API串接\N系列BARCODE出貨核對\3_Cloudflare_Pages版` | Cloudflare Pages + `/api/gas` Function 代理 GAS |
| `wegovy-tracker` | `第一類_核心網頁與互動系統\wegovy-tracker` | Cloudflare KV (`WEGOVY_SYNC`，ID：`9198c9411b1e491f81f638f714411a37`) |
| `yijing-multi-analysis` | `第一類_核心網頁與互動系統\yijing-multi-analysis` | Cloudflare Workers + Workers AI (`AI`) |

### 已刪除／合併瘦身之歷史 D1 資料庫（2026-11-26）
- `ipa_tracker_db` (`94846f9c-a2c9-474c-a10c-852dc9f98194`) → **已完整搬入 `egups-db` 並刪除**
- `wi-checklist-db` → **已併入 `hs-material-report-db` 並刪除**
- `sales-planner-db` (`24ff2b96-529d-4337-bc00-8ef99ea41551`) → **已於 11/26 刪除**（注意：`鴻勝產銷動態計畫系統\3_Cloudflare_D1版\wrangler.toml` 如日後重啟，請改綁 `hs-material-report-db` 並使用 `sp_*` 表前綴）

---

## 5. 常用 D1 查詢與維運指令

```bash
# 列出帳號下所有 D1 資料庫與容量
npx wrangler d1 list

# 查詢單一 D1 內目前所有資料表
npx wrangler d1 execute hs-material-report-db --remote --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;"

# 查詢 weather-monitor-db 內系統登記表
npx wrangler d1 execute weather-monitor-db --remote --command "SELECT system_name, table_name, description FROM _system_registry ORDER BY system_code, table_name;"
```
