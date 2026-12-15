# 📊 儲槽作業日報長期趨勢分析系統 (tank-daily-trend)

鴻勝一廠與崙尾 2024–2026 儲槽作業日報長期趨勢分析工作台。支援批次匯入 `.xlsm / .xlsx` 日報、自由新增／刪除／排序多張獨立趨勢圖、同頁跨廠監控、上午 (08:00) 與下午 (16:00) 對比，以及**點擊圖上異常資料點即時雲端校正**。

## ✨ 核心功能亮點

- **📈 自由新增／刪除多張趨勢圖（支援 Y 軸三軸重疊）**：每張圖可獨立指定廠區（鴻勝一廠 / 崙尾）、儲槽群組、指標（噸 T / kg / 液位 / 溫度 / **三指標三軸 量×液×溫** / 跨年同期對比 / 上下午變動量 Δ）、**各儲槽獨立三軸切換**與時段（上午＋下午 / 僅上午 / 僅下午 / 每日平均），設定自動同步至 Cloudflare D1。
- **📅 2024–2026 全量實檔已上雲**：已預先批次上傳鴻勝一廠（78 槽 / 736 天）與崙尾（17 槽 / 125 天）共 59,037 筆歷史日報，支援 `日 / 週平均 / 月平均` 粒度切換。
- **✏️ 點擊異常點即時校正＋防覆蓋保護**：在日粒度折線圖上直接點擊任意異常尖峰點即可修正上午／下午數值並寫入 D1；未來重匯舊 Excel 時，後端自動保護已手動校正點不被覆蓋。
- **📂 批次拖曳增量匯入**：免裝工具，直接於瀏覽器拖曳多份新月份 `.xlsm / .xlsx` 即可自動辨識廠區並分批寫入雲端 D1。

## ☁️ Cloudflare 雲端架構與 D1 資料庫資訊

- **Pages 正式網址與專案名**：`https://tank-daily-trend.pages.dev`（專案：`tank-daily-trend`）
- **D1 資料庫名稱 / UUID / Binding**：`hs-material-report-db` / `59cf5d46-4aa5-401a-bc57-29996b4b25c9` / `DB`
- **主要資料表與專屬前綴**：`tt_*`（`tt_records`, `tt_charts`）

## 📁 完整檔案結構 (File Tree)

```text
儲槽作業日報/
├── README.md                          # 專案說明書（本文件）
├── SKILL.md                           # AI 助理維護與部署指引
├── setup_env.ps1                      # 一鍵環境檢測與部署腳本
├── build_manual_doc.py                # 操作手冊產生腳本
├── 2020/ ~ 2026/                      # 鴻勝一廠歷年儲槽作業日報 (.xlsm)
├── 崙尾/                              # 崙尾廠儲槽作業日報 (.xlsm)
├── 1_Web_網頁版/
│   └── index.html                     # 單檔 Web 版（連線雲端 D1）
├── 2_PWA_App版/
│   ├── index.html / manifest.json / sw.js / icons/ / xlsx.full.min.js
│   ├── run_server.py                  # 含本機 IP 與 Port Fallback 伺服器
│   └── 啟動PWA本機測試.bat
└── 3_Cloudflare_D1版/
    ├── wrangler.toml                  # Cloudflare Pages + D1 設定
    ├── schema.sql                     # tt_records / tt_charts 建表與索引
    ├── lib/tt_util.js                 # 台灣時區與 JSON 回應工具
    ├── functions/api/                 # /api/meta, /api/series, /api/edit, /api/import, /api/charts
    ├── public/                        # 雲端正式版前端與 PWA 三件套
    └── 一鍵自動部署上雲端.bat
```

## 🚀 跨電腦一鍵啟動與部署

1. **線上正式版**：直接開啟 `https://tank-daily-trend.pages.dev`（或由 `https://hs-work-hub.pages.dev` 點入）。
2. **本機測試**：雙擊 `2_PWA_App版\啟動PWA本機測試.bat`。
3. **部署上雲**：雙擊 `3_Cloudflare_D1版\一鍵自動部署上雲端.bat`（會自動複製至純英文暫存目錄並帶入 `--use-system-ca`）。
