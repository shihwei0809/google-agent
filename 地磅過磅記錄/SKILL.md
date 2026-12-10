# SKILL: 地磅過磅記錄系統 (`地磅過磅記錄`)

## 系統定位
鴻勝化學地磅室專用過磅記錄系統（v1.0.0），採三軌架構，**完全獨立不連動 QC 系統**。

## 快速指引
1. **單機免 Python 版**：`1_Web_網頁版\地磅過磅系統.html`，使用者雙擊即可使用（依賴同目錄 `xlsx.full.min.js`）。
2. **本機 PWA 測試**：執行 `2_PWA_App版\啟動PWA本機測試.bat`（預設 Port `8005`，自動 fallback）。
3. **Cloudflare D1 部署**：執行 `3_Cloudflare_D1版\setup_env.ps1 -InitSchema -DeployCloudflare`（共用 `hs-material-report-db`，專屬前綴 `wb_records`, `wb_tanks`）。
