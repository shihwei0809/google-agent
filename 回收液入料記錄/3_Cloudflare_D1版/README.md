# 回收液入料記錄系統 — Cloudflare D1 + R2 正式生產版 (`3_Cloudflare_D1版`)

本目錄為「回收液入料記錄系統」之 **Cloudflare Pages + D1 + R2 正式生產版**，專為工廠回收液槽車進廠入料作業設計，結合行動端 PWA、T100 回收液進料排程直選、三段獨立拍照防呆、離線暫存自動補傳與 Google 試算表雙向同步機制，確保現場資料即時準確且杜絕原料車未卸完離廠。

---

## 核心功能亮點

* **T100 回收液排程精準過濾與取樣建檔**：串接 QC 雲端 T100 排程（`functions/api/qc-samples.js`），僅抓取「回收液進料」車次並固定動向與等級，降低現場人員誤選風險。
* **同車次多單號自動合併**：針對同車多單（如 `EBR-P1R`、`NBAC-P1R`、`CPN-P1R`）提供合併勾選與數量加總，避免重複建檔。
* **三段獨立拍照防呆與待洩車輛看板**：集中管理在廠未結案車輛（跨夜未卸車紅底置頂提醒），依序記錄品管取樣照、入料前儲槽液位與車輛照、確認卸畢後儲槽液位照，並自動計算卸料耗時（`duration`）。
* **Cloudflare D1 + R2 雙軌雲端架構與離線補傳**：結構化紀錄寫入 Cloudflare D1、現場照片壓縮上傳至 Cloudflare R2 並由代理 API 串流顯示；前端支援 Service Worker（`sw.js`）與 IndexedDB 離線暫存，網路恢復後自動補傳。
* **Google 試算表雙寫與手動補同步**：支援透過 `Code.gs` 雙寫至 Google 試算表，並提供 `sync_d1_to_gas.py` 與批次檔一鍵手動將 D1 紀錄同步至 Google 試算表。

---

## ☁️ Cloudflare 雲端架構與 D1 資料庫資訊

* **Pages 正式網址與專案名**：`https://recycle-portal.pages.dev`（專案名：`recycle-portal`）
* **D1 資料庫名稱、UUID 與 Binding**：`egups-db` / `b87a145c-937d-430b-94f0-1962255abd04` / `DB`
* **R2 Bucket**：`recycle-photos`（Binding：`PHOTOS`）
* **主要資料表**：`recycle_records`（索引：`idx_recycle_status`、`idx_recycle_date`）

---

## 完整檔案結構

```text
3_Cloudflare_D1版/
├── functions/
│   └── api/
│       ├── records.js                          # D1 紀錄 CRUD API（取樣建檔、液位更新、狀態結案與雙寫 GAS）
│       ├── qc-samples.js                       # 串接 QC / T100 回收液排程與員工工號查詢 API
│       ├── upload.js                           # 現場照片上傳至 Cloudflare R2 API
│       └── photos/                             # R2 照片代理串流 API 路由目錄
├── public/
│   ├── index.html                              # 行動端 PWA 主頁面
│   ├── sw.js                                   # Service Worker 離線快取控制
│   ├── manifest.json                           # PWA 安裝清單設定
│   ├── icon.jpg                                # PWA 應用程式圖示
│   └── favicon.ico                             # 網頁頁籤圖示
├── 操作影片_輸出/                               # 系統操作教學影片素材（分鏡圖、旁白稿與語音腳本）
│   ├── frames/                                 # 分鏡畫面 (scene_01.png ~ scene_10.png)
│   ├── voice/                                  # 語音文字檔與 synthesize_voice.ps1
│   ├── concat.txt                              # FFmpeg 影片串接清單
│   └── 旁白稿.txt                              # 完整教學旁白腳本
├── wrangler.toml                               # Cloudflare Pages / D1 (`DB`) / R2 (`PHOTOS`) 綁定設定
├── schema.sql                                  # D1 `recycle_records` 資料表與索引建置腳本
├── import_history.sql                          # 歷史入料紀錄匯入用 SQL 腳本
├── Code.gs                                     # Google Apps Script（接收 D1 雙寫至 Google 試算表）
├── sync_d1_to_gas.py                           # D1 紀錄手動同步至 Google 試算表 Python 腳本
├── build_operation_video.py                    # 教學操作影片合成腳本
├── 一鍵部署至Cloudflare.bat                     # 自動複製至純英文暫存目錄並部署至 Cloudflare Pages
├── 一鍵手動同步D1至Google試算表.bat              # 一鍵執行 sync_d1_to_gas.py 補同步 D1 資料至試算表
├── README.md                                   # 本專案說明書
└── SKILL.md                                    # AI 助理操作與維護說明書
```

---

## 跨電腦一鍵部署與維護步驟

### 1. 一鍵部署至 Cloudflare Pages
直接雙擊執行 **`一鍵部署至Cloudflare.bat`**，腳本會自動完成：
1. 將 `public/`、`functions/`、`wrangler.toml` 複製至純英文暫存目錄 `%TEMP%\recycle_portal_cf_stage`（避免 `wrangler` 於中文路徑編譯閃退）。
2. 設定 `NODE_OPTIONS=--use-system-ca` 並執行：
   ```bat
   npx wrangler pages deploy ./public --project-name=recycle-portal --commit-dirty=true
   ```
3. 部署完成後自動清除暫存目錄，正式站即時更新於 `https://recycle-portal.pages.dev`。

### 2. 初始化或更新 D1 資料表結構
若需重新套用 `schema.sql` 至遠端 D1 資料庫：
```powershell
npx wrangler d1 execute egups-db --remote --file=./schema.sql
```

### 3. 手動將 D1 資料補同步至 Google 試算表
若需補齊或全量比對 Google 試算表紀錄，直接雙擊執行 **`一鍵手動同步D1至Google試算表.bat`**（底層呼叫 `sync_d1_to_gas.py`）。
