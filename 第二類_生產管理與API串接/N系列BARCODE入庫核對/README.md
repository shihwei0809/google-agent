# N系列BARCODE入庫核對系統 (Receiving & Inspection)

> ⚠️ **系統區隔聲明**：本目錄專用於 **入庫 / 現場作業檢點**（箱標籤效期檢驗、現場桶槽進廠檢點、AZ 出貨地卡控），與 `N系列BARCODE出貨核對` 完全獨立存放，切勿混用或覆蓋。

## 核心功能
- **三軌架構（Web / PWA / Cloudflare Pages）**：同時提供 GAS 網頁版、本機離線 PWA App 版與 Cloudflare Pages 無伺服器代理版。
- **Google Sheet 動態條碼規則引擎 (`條碼規則設定` 分頁)**：不需改程式碼即可在試算表新增/調整前綴、允許長度（支援逗號分隔多組長度如 `24,29`）、結尾代碼（`TS,TW`）、必須包含字串（`-T0`）與特定料號/儲槽特例（如 `M76`、`L1400251`）。
- **多長度規格特別提醒**：當刷入的條碼命中多長度規則（例如 `24,29` 碼）時，前端與後端對刷合格後會顯示醒目橘黃色提醒框（附「確認已知悉」按鈕），提醒人員二次確認。
- **動態廠區下拉選單**：由 `條碼規則設定` 分頁「廠區清單」列動態載入。
- **通用效期與料號解析**：依條碼總長度動態抓取 `[len - 10, len - 2]` 8 碼效期與前段料號，相容 20 / 24 / 29 碼及未來擴充長度。
- **視覺防呆**：頂部採用綠底【入庫】標題列，與出貨系統區隔。

## 檔案結構
```text
N系列BARCODE入庫核對/
├── Code.gs                        # Google Apps Script 後端 (v52.1 動態規則 + 多長度提醒 + API)
├── Index.html                     # GAS 網頁版前端 (綠底入庫標題 + 動態廠區)
├── README.md                      # 本專案說明書
├── SKILL.md                       # AI 助理指引
├── setup_env.ps1                  # 本機檔案檢查與 GAS 部署提示腳本
├── 1_Web_網頁版/                  # 軌道 1：GAS 網頁版原始碼同步備份
│   ├── Code.gs
│   └── Index.html
├── 2_PWA_App版/                   # 軌道 2：獨立安裝 PWA App 版 (支援離線暫存自動補傳)
│   ├── icons/
│   │   ├── icon-192.png
│   │   └── icon-512.png
│   ├── index.html
│   ├── manifest.json
│   ├── pwa_offline_sync_template.js
│   ├── run_server.py              # 本機測試伺服器 (預設 Port 8081，自動 Port Fallback)
│   ├── sw.js
│   └── 啟動PWA本機測試.bat
└── 3_Cloudflare_Pages版/          # 軌道 3：Cloudflare Pages + /api/gas 代理版
    ├── functions/
    │   └── api/
    │       └── gas.js
    ├── public/
    │   ├── icons/
    │   ├── index.html
    │   ├── manifest.json
    │   ├── pwa_offline_sync_template.js
    │   └── sw.js
    ├── wrangler.toml
    └── 一鍵自動部署上雲端.bat
```

## 三軌啟動與部署步驟
1. **GAS 後端（三軌共用）**：將 `Code.gs` 與 `Index.html` 貼入入庫系統 GAS 專案，執行 **「部署 → 管理部署作業 → 編輯 → 建立新版本 → 部署」**。
2. **軌道 2（PWA 本機版）**：雙擊 `2_PWA_App版\啟動PWA本機測試.bat`，開啟後點「⚙️ 設定入庫 GAS 網址」填入入庫 GAS `/exec` 網址即可使用。
3. **軌道 3（Cloudflare Pages 版）**：雙擊 `3_Cloudflare_Pages版\一鍵自動部署上雲端.bat` 部署至 Cloudflare Pages（可在 Cloudflare 環境變數設定 `GAS_URL`，或由前端設定）。
