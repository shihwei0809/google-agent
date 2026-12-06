# 回收液入料記錄系統 (v25.0-D1)

這是一個專門用於記錄工廠回收液槽車進廠入料過程的行動端 PWA 系統，整合 **T100 回收液進料排程直選**、**三段獨立拍照防呆** 與 **跨夜未卸車紅底置頂提醒**，確保現場資料準確且杜絕原料車未卸完離廠。

## 核心功能亮點
* **QC 同款「🧪 取樣建檔」與 T100 回收液排程過濾**：串接 QC 雲端 T100 排程，**嚴格僅抓取「回收液進料」車次**（自動排除所有非回收液與出貨單），並固定「動向 = 進料」、「等級 = 回收液」，避免人員誤選。
* **同車次多單號自動合併**：針對 `EBR-P1R`、`NBAC-P1R`、`CPN-P1R` 同車多單自動彈出合併勾選視窗，預設勾選當日未建檔單號並自動加總數量。
* **工號掃描自動帶出送樣人員**：串接 QC 員工主檔，輸入或掃描工號即自動帶出送樣人員姓名。
* **「📋 待洩車輛」統一看板與三段獨立拍照**：集中管理在廠未結案車輛（跨夜未卸車自動紅底置頂），提供 `🧪 上傳品管照`、`📥 拍儲槽液位＋車輛照`、`✅ 確認卸畢（拍後液位）` 三顆獨立按鈕。
* **Cloudflare D1 + R2 雙軌雲端架構**：紀錄寫入 Cloudflare D1 資料庫、照片壓縮直存 Cloudflare R2，並支援離線 IndexedDB 暫存與背景自動補傳 (`autoSync`)，以及 Google 試算表雙向同步。
* **查詢歷史與管理員維護**：支援密碼鎖（`7588555`）、狀態篩選、關鍵字搜尋，以及強制結案／作廢刪除。

## ☁️ Cloudflare 雲端架構與 D1 資料庫資訊
- **Pages 正式網址與專案名**：`https://recycle-portal.pages.dev`（專案名：`recycle-portal`）
- **D1 資料庫名稱、UUID 與 Binding**：`egups-db` / `b87a145c-937d-430b-94f0-1962255abd04` / `DB`
- **R2 Bucket**：`recycle-photos`（Binding：`PHOTOS`）
- **主要資料表**：`recycle_records`

## 完整檔案結構
```text
回收液入料記錄/
├── 1_Web_網頁版/                             # 一般網頁版
├── 2_PWA_App版/                              # 本機 PWA 備援版 (FastAPI + SQLite)
├── 3_Cloudflare_D1版/                        # 正式生產版 (Cloudflare Pages + D1 + R2)
│   ├── functions/api/                        # Cloudflare Pages Functions
│   │   ├── records.js                        # D1 紀錄 CRUD API (含取樣建檔與雙寫 GAS)
│   │   ├── upload.js                         # R2 照片上傳 API
│   │   └── photos/[[path]].js                # R2 照片代理串流 API
│   ├── public/                               # 前端靜態資源 (v25.0-D1)
│   │   ├── index.html                        # PWA 主頁面
│   │   ├── sw.js                             # Service Worker 離線快取
│   │   └── manifest.json                     # PWA 清單
│   ├── schema.sql                            # D1 資料庫結構
│   ├── wrangler.toml                         # Cloudflare 綁定設定 (DB + PHOTOS)
│   └── 一鍵部署至Cloudflare.bat               # Staging 打包部署腳本
├── docs/                                     # 教育訓練與防呆檢核文件
│   ├── generate_training_ppt.py              # v25 現場操作教學簡報產生器
│   ├── 回收液入料記錄_v25_現場簡易操作教學.pptx
│   ├── 回收液入料記錄_v25_現場簡易操作教學.pdf
│   └── 原料車進廠卸料與放行防呆檢核表_一頁式表單_v2.docx
├── build_manual_doc.py                       # 一鍵生成 Word / PDF 操作手冊腳本
├── 回收液入料記錄_操作手冊.docx                # 現場人員操作手冊 (Word)
├── 回收液入料記錄_操作手冊.pdf                 # 現場人員操作手冊 (PDF)
├── HANDOVER.md                               # 跨電腦交接日誌
├── README.md                                 # 專案說明書
├── SKILL.md                                  # AI 代理技能說明
└── setup_env.ps1                             # 環境設定腳本
```

## 線上服務網址
* **正式主站**：`https://recycle-portal.pages.dev`
* **備用鏡像**：`https://recycle-feed-records.pages.dev`
