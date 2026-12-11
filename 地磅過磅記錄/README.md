# ⚖️ 鴻勝地磅過磅記錄系統 (`v1.1.0`)

無須安裝 Python 即可使用的地磅過磅記錄系統，同時提供「單機雙擊離線 HTML」與「Cloudflare Pages + D1 雲端同步版」。

## ✨ 核心功能亮點
- **免安裝 Python 雙擊即開**：開啟 `1_Web_網頁版\地磅過磅系統.html` 即可於 Edge/Chrome 使用，內建離線 `xlsx.full.min.js`，支援「📂 綁定本機存檔」直接寫入實體 JSON 檔。
- **四大作業模式**：
  - `槽車 / 油罐車（一般車）`：進廠建單，出廠填總重＋扣重秒算淨重。
  - `放櫃入料（進貨甩櫃）` & `放櫃充填（出貨甩櫃）`：跨日換車頭仍同列結案，支援實秤車頭重補填/修正。
  - `小包材（一車多單拆算）`：先磅整車總重，再拆出多筆單號（支援算式如 `200*12`），一鍵「⚡ 餘數歸入最後一單」或「📊 依比例分攤尾差」，匯出 Excel 自動展開每張單號。
- **空櫃重主檔與殘液防呆**：出廠實秤空櫃重與主檔落差超過 `±150 kg` 自動警告。
- **ERP 未確認表自動回填**：匯入 ERP 匯出之 `.xlsx`，依櫃號／單號自動將淨重填回並下載新檔。
- **T100 完整排程 Excel 本機匯入（完全獨立・不連 QC）**：直接離線解析 `全部進出貨排程報表(全部)`、`雜收發`、`調撥`，自動帶入車號／櫃號／作業模式，並支援小包材結案時勾選多張包材單自動帶入算式（`單重*換算數量`）。
- **資料夾自動備份與防漏提醒（方案 1 + 方案 3）**：綁定本機或 Google Drive 資料夾後，每次存檔自動寫出最新 JSON、每日日期快照 (`weighbridge_YYYY-MM-DD.json`) 與當月 Excel (`鴻勝地磅當月報表_YYYYMM.xlsx`)；未綁定且有異動時頂部跳出提醒，一鍵下載雙份備份。
- **月報／雙月報與多月份合併**：已結案清單與 Excel 匯出支援「近 30 天／本月／上個月／近 60 天／自訂區間」篩選、自動產生「期間彙總統計」頁、並支援多選過去月份 JSON 一鍵合併出報表。

## 📁 檔案結構說明 (File Tree)
```text
地磅過磅記錄/
├── 1_Web_網頁版/                  # 免裝 Python，雙擊 HTML 直接開
│   ├── 地磅過磅系統.html          # 主程式（零外部 CDN、全離線）
│   └── xlsx.full.min.js           # 離線 Excel 讀寫引擎
├── 2_PWA_App版/                   # 本機 PWA 測試伺服器版
│   ├── index.html
│   ├── manifest.json
│   ├── sw.js
│   ├── icons/                     # 192x192 / 512x512 App 圖示
│   ├── run_server.py              # 自動偵測可用 Port 與區網 IP
│   └── 啟動PWA本機測試.bat
├── 3_Cloudflare_D1版/             # Cloudflare Pages + D1 雲端同步版
│   ├── public/                    # 前端靜態與 PWA 檔案
│   ├── functions/api/[[route]].js # 原子寫入 API（台灣時區 UTC+8）
│   ├── schema.sql                 # D1 資料表 (wb_records, wb_tanks, wb_customers, wb_pkg_presets)
│   ├── wrangler.toml              # Cloudflare 設定
│   ├── setup_env.ps1              # 複製至純英文暫存目錄部署
│   └── 一鍵自動部署上雲端.bat
├── README.md                      # 專案說明書
├── SKILL.md                       # AI 代理指引
├── setup_env.ps1                  # 根目錄環境/部署腳本
└── build_manual_doc.py            # 操作手冊產生腳本
```

## 🚀 啟動方式
- **現場人員（免裝任何軟體）**：直接雙擊 `1_Web_網頁版\地磅過磅系統.html`。
- **雲端同步上線**：執行 `3_Cloudflare_D1版\一鍵自動部署上雲端.bat`，即可於多台電腦同步過磅與生管進度。

## ☁️ Cloudflare 雲端架構與 D1 資料庫資訊
- **Pages 專案名稱 / 正式網址**：`weighbridge-log-system`（`https://weighbridge-log-system.pages.dev`）
- **D1 資料庫名稱 / UUID / Binding**：`hs-material-report-db` / `59cf5d46-4aa5-401a-bc57-29996b4b25c9` / `DB`
- **主要資料表（專屬前綴 `wb_`）**：`wb_records`, `wb_tanks`, `wb_customers`, `wb_pkg_presets`
