# SKILL: 儲槽作業日報長期趨勢分析系統 (tank-daily-trend)

- **專案路徑**：`C:\GOOGLE ANGET\儲槽作業日報`
- **正式網址**：`https://tank-daily-trend.pages.dev`
- **D1 資料庫**：共用 `hs-material-report-db`（UUID: `59cf5d46-4aa5-401a-bc57-29996b4b25c9`，專屬表前綴 `tt_*`：`tt_records`, `tt_charts`）
- **部署注意**：
  1. `wrangler 4.x` 於含中文路徑編譯 Pages Functions 會閃退，務必先複製 `3_Cloudflare_D1版` 至純英文暫存目錄（如 `C:\temp\tank-daily-trend-deploy`）再部署。
  2. 公司網路環境請設定 `$env:NODE_OPTIONS="--use-system-ca"` 以載入 Windows 系統 CA 憑證。
