---
name: recycle-portal-cloudflare-d1
description: 回收液入料記錄系統 Cloudflare Pages + D1 + R2 正式生產版 (`3_Cloudflare_D1版`) 之架構、部署、資料庫綁定與維護操作指南。
---

# 回收液入料記錄系統 — Cloudflare D1 版 (`3_Cloudflare_D1版`)

## 1. 專案資訊與雲端資源綁定
- **專案目錄**：`D:\GOOGLE ANGET\回收液入料記錄\3_Cloudflare_D1版`
- **Cloudflare Pages 專案名**：`recycle-portal`
- **正式網址**：`https://recycle-portal.pages.dev`
- **Cloudflare D1 資料庫**：
  - `database_name`: `egups-db`
  - `database_id`: `b87a145c-937d-430b-94f0-1962255abd04`
  - `binding`: `DB`
  - 主要資料表：`recycle_records`（索引：`idx_recycle_status`、`idx_recycle_date`）
- **Cloudflare R2 Bucket**：
  - `bucket_name`: `recycle-photos`
  - `binding`: `PHOTOS`
- **設定檔**：`wrangler.toml`、`schema.sql`

## 2. 依賴環境
- **部署與雲端管理**：Node.js + `npx wrangler`（已設定 `NODE_OPTIONS=--use-system-ca`）
- **資料補同步與影片工具**：Python 3（用於 `sync_d1_to_gas.py`、`build_operation_video.py`）
- **上層環境初始化**：若環境尚未初始化，可引導使用者執行上層目錄的 `D:\GOOGLE ANGET\回收液入料記錄\setup_env.ps1`。

## 3. 核心檔案與 API 職責
- `public/index.html`、`public/sw.js`、`public/manifest.json`：前端 PWA 單頁應用與離線快取。
- `functions/api/records.js`：D1 `recycle_records` 紀錄讀寫與狀態流轉（`sampled` → `pending` → `completed`）及雙寫 GAS。
- `functions/api/qc-samples.js`：串接 QC / T100 回收液排程與工號主檔。
- `functions/api/upload.js` 與 `functions/api/photos/`：R2 照片上傳與讀取串流。
- `Code.gs` / `sync_d1_to_gas.py`：Google 試算表雙寫接收端與手動補同步工具。

## 4. 常用執行指令
- **正式部署至 Cloudflare Pages（強烈建議使用批次檔或純英文暫存目錄）**：
  ```bat
  一鍵部署至Cloudflare.bat
  ```
- **套用 D1 Schema**：
  ```powershell
  npx wrangler d1 execute egups-db --remote --file=./schema.sql
  ```
- **手動同步 D1 資料至 Google 試算表**：
  ```bat
  一鍵手動同步D1至Google試算表.bat
  ```

## 5. AI 助理維護防呆注意事項
1. **禁止直接在中文路徑執行 `wrangler pages deploy`**：`wrangler 4.x` 編譯位於含中文路徑（`回收液入料記錄\3_Cloudflare_D1版`）的 Pages Functions 會閃退，必須透過 `一鍵部署至Cloudflare.bat` 複製到 `%TEMP%\recycle_portal_cf_stage` 再執行部署。
2. **公司網路憑證與連線**：部署時須保留 `set NODE_OPTIONS=--use-system-ca`；若公司防火牆阻擋 Cloudflare API（`fetch failed`），請提醒使用者切換個人手機熱點後重試。
3. **共用 D1 保護**：`egups-db` 為正式雲端資料庫，執行任意 `DELETE` / `DROP` / Schema 變更前務必先備份或確認條件，不得影響同庫其他專案資料表。
4. **文件同步規範**：修改功能、API 或 D1 結構後，須同步更新本目錄之 `README.md`、`SKILL.md` 及上層專案文件。
