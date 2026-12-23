---
name: ipa-tank-daily-auto-sync
description: 自動從 O 槽讀取一廠與崙尾二廠儲槽作業日報 Excel，同步至 https://ipa-pwa-app.pages.dev/ (Cloudflare D1) 並推播簡短結果至 Teams（休假日與國定假日自動跳過）。
---

# IPA 儲槽作業日報自動同步系統 (SKILL.md)

## 專案資訊
- **目錄**：`d:\GOOGLE ANGET\IPA 專用動態生產排程與進耗存整合系統\2_PWA_App版\auto_sync_daily`
- **目標網站**：`https://ipa-pwa-app.pages.dev/`（API：`https://ipa-pwa-app.pages.dev/api/data`）
- **D1 資料庫**：`qc-db`（UUID：`a4cbfe74-f067-462b-b70a-be242f9fafb9`、Binding：`DB`、資料表：`ipa_data`）
- **資料來源**：`O:\各單位對外\資材部對外\!儲槽作業日報\儲槽作業日報`
- **Windows 排程名稱**：`IpaTankDailyAutoSync`（每日 `08:10`，假日由程式自動略過）

## 依賴環境
- Python 3.10+
- 套件：`openpyxl`、`requests`、`python-dotenv`（列於 `requirements.txt`）

## 常用操作指令
- 一鍵初始化環境：`powershell -ExecutionPolicy Bypass -File .\setup_env.ps1`
- 註冊／重設每日 08:10 排程：`powershell -ExecutionPolicy Bypass -File .\setup_schedule.ps1`
- 試跑預覽（不寫雲端、不發 Teams）：`python sync_tank_daily_to_ipa.py --no-retry --dry-run`
- 立即執行實際同步：`python sync_tank_daily_to_ipa.py --no-retry`
- 測試特定假日是否略過：`python sync_tank_daily_to_ipa.py --date 2026-12-25 --no-retry --dry-run`

## 維護注意事項
- `.env` 內的 `TEAMS_WEBHOOK_URL` 與 `outlook-daily-brief/.env` 共用同一個 Teams Workflows Webhook；若本機 `.env` 未設定，程式亦會自動讀取 `outlook-daily-brief/.env`。
- 若需針對公司額外休假／上班日覆寫，可在目錄下建立 `custom_holidays.json`：`{"holidays": ["2026-xx-xx"], "workdays": []}`。
- 寫入 `/api/data` 時僅傳送 `tankDailyData`、`salesPlanData`、`calcMode`、`tankDailyAutoSyncMeta` 四個鍵，避免覆蓋其他使用者排程欄位。
