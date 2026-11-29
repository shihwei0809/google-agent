# 企業 SOP / WI 互動影音教學平台 (v2.0.0)

將企業 SOP、WI（如儲槽進出貨作業方法、BPM 一般費用報銷、COA 5 重防呆）或任意上傳之 PDF / Word (`.docx`) / TXT 教材，透過 **AI 動態模型偵測** 自動轉換為「有聲互動教學影片 + 隨堂測驗」，並以 **大廳目錄** 形式提供同仁隨點即學、離線觀看，同時保留 **Lv.5 講師現場同步翻頁與 Donut 即時統計**。

## 🌟 核心功能亮點
* **教學影音大廳（WI 大目錄模式）**：依分類篩選與關鍵字搜尋，每堂課提供「觀看互動影片」、「現場帶班同步」、「QR Code 掃碼直達」。
* **有聲互動教學影片 + 一鍵錄製下載 (`.webm`)**：16:9 Canvas 動畫舞台搭配台灣國語語音朗讀、雙行字幕、語速切換 (`1.0x`/`1.2x`/`1.5x`)；遇測驗題自動暫停作答，完課自動登錄成績，亦可直接錄製 `.webm` 影片下載或匯出 `voice_jobs.json` 銜接 Colab T4 BreezyVoice。
* **AI 教材匯入生課工作站**：支援 `.pdf` / `.docx` / `.txt` / `.md` 或貼上文字，後端依 Rule 10 動態查詢 Google `/v1beta/models` 最新可用模型並自動降級生成分鏡與題庫，附逐鏡可視化編修器。
* **Lv.5 現場同步課堂（優化 D1 節流）**：保留講師端翻頁同步 + 學員端手機作答 + Donut 即時統計圖；僅於課堂頁籤開啟且分頁可見時每 3 秒同步一次。
* **三軌架構 + 離線補傳**：支援純網頁離線版、本機 PWA（可安裝 App + 區網 IP + Port 自動切換）與 Cloudflare Pages + D1 雲端正式版（共用 `hs-material-report-db`，以 `edu_*` 表前綴隔離）。

## 📂 完整檔案結構 (File Tree)
```text
互動式網站/
├── 1_Web_網頁版/                 # 純前端網頁版（雙擊 index.html 即可離線預覽）
│   ├── index.html
│   ├── default_courses.js
│   └── app.js
├── 2_PWA_App版/                  # PWA 獨立 App 版（本機 SQLite + Python 伺服器）
│   ├── index.html
│   ├── default_courses.js
│   ├── app.js
│   ├── manifest.json
│   ├── sw.js
│   ├── icons/                    # icon-192.png, icon-512.png
│   ├── run_server.py             # 零依賴 Python 伺服器（區網 IP 與 Port 自動切換）
│   └── 啟動PWA本機測試.bat       # 一鍵啟動腳本
├── 3_Cloudflare_D1版/            # Cloudflare Pages + D1 雲端正式版
│   ├── public/                   # 前端靜態檔（同步 PWA 三件套）
│   ├── functions/api/[[route]].js# 單列原子 SQL + 台灣時區 + 動態 Gemini 模型
│   ├── schema.sql                # D1 資料表結構（edu_* 前綴）
│   ├── wrangler.toml             # Cloudflare 部署設定
│   └── 一鍵自動部署上雲端.bat
├── README.md                     # 本說明書
├── SKILL.md                      # AI 助理操作指引
├── setup_env.ps1                 # 一鍵環境檢測與安裝腳本
└── build_manual_doc.py           # 操作手冊 (.docx) 自動產生器
```

## 🚀 跨電腦一鍵啟動與部署步驟
1. **純前端離線預覽**：雙擊 `1_Web_網頁版/index.html`。
2. **本機區網 PWA 測試**：雙擊 `2_PWA_App版/啟動PWA本機測試.bat`（預設 Port `8088`，佔用自動切換）。
3. **部署 Cloudflare Pages + D1 雲端正式版**：雙擊 `3_Cloudflare_D1版/一鍵自動部署上雲端.bat`（自動暫存至純英文 `%TEMP%` 路徑套用 `schema.sql` 並部署至 `edu-video-pwa`）。
4. **產生操作手冊**：執行 `python build_manual_doc.py` 產出 `企業SOP互動影音教學系統_操作手冊.docx`。
