# 📋 優缺失巡檢記錄系統 (Inspection Log PWA)

> **版本**：`v1.0.0` ｜ **製作人**：`shihwei0809`  
> **正式網址**：https://inspection-log-pwa.pages.dev

現場巡檢專用的「優缺失記錄系統」，支援 **語音轉文字＋同步錄音、文字快選片語、現場多張拍照自動壓縮**，並可原地自訂新增／修改／刪除「區域、人員、分類、常用片語」，一鍵匯出含統計彙總分頁的 **Excel (`.xlsx`)** 報表。

---

## ✨ 核心功能亮點
- **三合一現場記錄**：支援 `zh-TW` 即時語音轉文字＋留存錄音檔、常用片語快選、手機後鏡頭即拍即傳（自動壓縮至 1024px JPEG，省流量不卡頓）。
- **原地自訂選單並同步雲端**：區域、相關人員（支援點選複選）、事項分類、常用片語皆可直接新增／原地改名／刪除，並透過 D1 跨裝置同步。
- **記錄人自動帶入**：預設固定記錄人 `shihwei`，單手聚焦填寫「區域 × 人員 × 事項」。
- **缺失追蹤與結案**：支援嚴重等級、改善期限、結案說明與改善後照片對照。
- **Excel (`.xlsx`) 一鍵匯出**：依日期／性質／狀態／區域／關鍵字篩選後匯出，內建「優缺失巡檢記錄」＋「統計彙總（依區域與人員）」雙工作表。
- **離線優先＋自動補傳**：廠區收訊死角斷網照常提交暫存本機，連上網路後自動靜默補傳至雲端並防重複寫入（`client_uid` 冪等）。

---

## ☁️ Cloudflare 雲端架構與 D1 資料庫資訊
- **Pages 正式網址與專案名**：https://inspection-log-pwa.pages.dev (`inspection-log-pwa`)
- **D1 資料庫名稱**：`hs-material-report-db`（共用主庫）
- **Database UUID**：`59cf5d46-4aa5-401a-bc57-29996b4b25c9`
- **Binding 名稱**：`DB`
- **R2 Bucket / KV / Workers AI**：無（照片前端 Canvas 壓縮後存於 D1 JSON 欄位）
- **主要資料表與專屬前綴（`insp_`）**：
  - `insp_records`：優缺失主表（原子遞增序號 `seq`、單號 `record_no`、冪等鍵 `client_uid`、性質、區域、人員、分類、嚴重度、期限、照片、錄音、結案資訊與台灣時間戳）
  - `insp_options`：自訂快選選單雲端同步表（`locations`、`staff`、`categories`、`phrases_deficiency`、`phrases_strength`）

---

## 📂 完整檔案結構 (File Tree)
```text
優缺失巡檢記錄/
├── README.md                           # 本專案說明書（人類閱讀）
├── SKILL.md                            # AI 助理開發與維運指南
├── setup_env.ps1                       # 一鍵環境檢查與安裝腳本
├── build_manual_doc.py                 # 自動產出操作手冊 (.docx / .pdf)
├── 1_Web_網頁版/
│   └── index.html                      # 一般瀏覽器網頁版
├── 2_PWA_App版/
│   ├── index.html                      # PWA 離線可安裝 App 版
│   ├── manifest.json                   # PWA 應用設定
│   ├── sw.js                           # Service Worker（放行 /api/）
│   ├── icons/                          # 192x192 / 512x512 App 圖示
│   ├── run_server.py                   # 本機 Web 伺服器（自動切換 Port 與顯示 IP）
│   └── 啟動PWA本機測試.bat             # 一鍵本機啟動
└── 3_Cloudflare_D1版/
    ├── public/                         # 前端靜態檔 + PWA 三件套
    │   ├── index.html
    │   ├── manifest.json
    │   ├── sw.js
    │   └── icons/
    ├── functions/api/
    │   ├── records.js                  # 優缺失 CRUD 單列原子寫入 API
    │   └── options.js                  # 自訂選單雲端同步 API
    ├── schema.sql                      # D1 資料表與索引定義
    ├── wrangler.toml                   # Cloudflare Pages + D1 綁定設定
    └── 一鍵自動部署上雲端.bat          # 一鍵初始化 Schema 並部署至 Cloudflare Pages
```

---

## 🚀 跨電腦一鍵啟動與部署步驟
1. **首次環境檢查**：執行 `powershell -ExecutionPolicy Bypass -File setup_env.ps1`
2. **本機測試 PWA**：雙擊 `2_PWA_App版\啟動PWA本機測試.bat`
3. **部署上雲端**：雙擊 `3_Cloudflare_D1版\一鍵自動部署上雲端.bat`
4. **產生操作手冊**：執行 `python build_manual_doc.py`
