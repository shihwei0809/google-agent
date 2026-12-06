# Cloudflare D1 資料庫與專案全域對照總表 - 操作與維運說明書

> 🔗 **根目錄主檔**：[D1_資料庫與資料表全域對照總表.md](file:///d:/GOOGLE%20ANGET/D1_資料庫與資料表全域對照總表.md)  
> 📅 **最後更新日期**：2026-12-04  
> 💡 **用途**：在大廳「說明書中心」輸入關鍵字 `D1`、資料庫名（如 `egups-db`）或任何系統名稱，即可立即反查對應的 Cloudflare D1 資料庫、UUID、R2 Bucket 與資料表前綴。

---

## 1. 現役 D1 資料庫總覽（共 6 / 10 座）

| # | D1 資料庫名稱 | Database UUID | 併存系統數 | 共用系統清單（Pages 專案名） | 搭配 R2 / 其他 |
|---|---|---|---|---|---|
| 1 | **`hs-material-report-db`** | `59cf5d46-4aa5-401a-bc57-29996b4b25c9` | 4 | 原物料季年報 (`hs-material-quarterly-report`)、SOP/WI 電子檢點 (`wi-checklist-system`)、互動教學影片平台 (`edu-video-pwa`)、萌車學霸大冒險 (`chibi-race-academy`) | ⭐ 新專案優先共用主庫 |
| 2 | **`egups-db`** | `b87a145c-937d-430b-94f0-1962255abd04` | 3 | 回收液入料記錄 (`recycle-portal`)、三合一單與 COA 核對 (`coa-check-pwa`)、IPA 報價與船期追蹤 (`ipa-quote-vessel-tracker`) | R2：`recycle-photos`、`coa-check-photos` |
| 3 | **`weather-monitor-db`** | `521c2592-1953-42a3-a559-bd403c8d3017` | 3 | 溫度通報 (`weather-monitor-pwa`)、企業教育訓練教材 (`education-training-pwa`)、AI 個人保養網站 V8 (`skincare-ai-website`) | R2：`training-materials`；Workers AI |
| 4 | **`qc-db`** | `a4cbfe74-f067-462b-b70a-be242f9fafb9` | 2 | 鴻勝 QC 檢驗即時看板 (`qc-samples`)、IPA 專用動態生產排程 (`ipa-pwa-app`) | — |
| 5 | **`storage-rack-db`** | `7d562a45-6dd3-43e7-a6c4-d266cfdb22d5` | 1 | 儲位記錄系統 (`storage-rack-pwa`) | — |
| 6 | **`event-checkin-db`** | `586b3f3a-4682-4282-9e9c-f2a96ab14847` | 1 | 企業活動簽到與滿意度系統 (`event-checkin-system`) | — |

---

## 2. 依系統名稱快速反查所屬 D1

| 系統名稱 | 線上網址 | 所屬 D1 資料庫 | R2 Bucket | 資料表前綴 / 主要表 |
|---|---|---|---|---|
| **原物料季年報系統** | `https://hs-material-quarterly-report.pages.dev` | `hs-material-report-db` | — | `monthly_metrics`, `daily_management`, `key_projects` |
| **SOP 與 WI 檢查表電子化檢點** | `https://wi-checklist-system.pages.dev` | `hs-material-report-db` | — | `wi_templates`, `wi_records`, `wi_saved_signatures`, `wi_drafts` |
| **互動教學影片與課堂平台** | `https://edu-video-pwa.pages.dev` | `hs-material-report-db` | — | `edu_courses`, `edu_completions`, `edu_live_*` |
| **萌車學霸大冒險 (1–6年級)** | `https://chibi-race-academy.pages.dev` | `hs-material-report-db` | — | `race_records`, `race_mistakes`, `race_custom_packs` |
| **回收液入料記錄系統** | `https://recycle-portal.pages.dev` | `egups-db` | `recycle-photos` | `recycle_records`, `flow_data`, `api_logs`, `system_config` |
| **三合一單與 COA 核對系統** | `https://coa-check-pwa.pages.dev` | `egups-db` | `coa-check-photos` | `coa_verification_logs`, `DataStore`, `ArchiveStore` |
| **IPA 報價與船期追蹤系統** | `https://ipa-quote-vessel-tracker.pages.dev` | `egups-db` | — | `fx_rates`, `chemical_quotes`, `shipment_tracking` |
| **溫度通報系統** | `https://weather-monitor-pwa.pages.dev` | `weather-monitor-db` | — | `config`, `temperature_logs`, `alert_logs`, `materials`, `chat_logs` |
| **企業教育訓練教材平台** | `https://education-training-pwa.pages.dev` | `weather-monitor-db` | `training-materials` | `nitrogen_valve_exam_records` 及教材結構／測驗表 |
| **AI 個人保養網站 V8** | `https://skincare-ai-website.pages.dev` | `weather-monitor-db` | — | `sk_users`, `sk_products`, `sk_routines`, `sk_checklist` 等 10 表 |
| **鴻勝 QC 檢驗即時看板** | `https://qc-samples.pages.dev` | `qc-db` | — | `QC_Samples`, `Accounts`, `System_Config`, `Orders`, `Employees` |
| **IPA 專用動態生產排程** | `https://ipa-pwa-app.pages.dev` | `qc-db` | — | `ipa_data`, `ipa_archives`, `T100_Orders`, `recycle_records` |
| **儲位記錄系統** | `https://storage-rack-pwa.pages.dev` | `storage-rack-db` | — | `locations`, `daily_logs`, `warehouse_settings`, `users`, `warehouses` |
| **企業活動簽到與滿意度系統** | `https://event-checkin-system.pages.dev` | `event-checkin-db` | — | `event_settings`, `roster`, `surveys` |

---

## 3. 其他 Cloudflare 專案與歷史刪除紀錄

- **非 D1 專案**：`prod-planner-pwa`（GAS）、`n-series-barcode-check`（Pages Function 代理 GAS）、`wegovy-tracker`（KV `WEGOVY_SYNC`）、`yijing-multi-analysis`（Workers AI）。
- **2026-11-26 已瘦身刪除之 D1**：`ipa_tracker_db`（已遷入 `egups-db`）、`wi-checklist-db`（已併入 `hs-material-report-db`）、`sales-planner-db`（已刪除）。

## 4. 維護規範
往後凡新增或調整 Cloudflare D1 / R2 綁定時，請同步更新：
1. 該專案之 `README.md` 與 `說明書/` 對應說明書的「☁️ Cloudflare 雲端架構與 D1 資料庫」區塊。
2. 根目錄 `D1_資料庫與資料表全域對照總表.md` 與本頁說明書。
3. 執行 `python portal_tools/compile_manuals.py` 重新編譯 `manuals_db.js`。
