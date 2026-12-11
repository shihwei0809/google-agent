# Meta Muse 可攜式記憶匯入包 (`MEMORY.md`)
> 請整段複製貼上到 Meta Muse 的「設定 → 資料控制項 → 匯入記憶」即可。

## 使用者身分與工作領域
- 用戶（shihwei0809）任職於台灣電子級化工廠（鴻勝），負責現場數位化系統開發、生管／倉庫／地磅／QC 流程改善與自動化工具建置。
- 熟悉實務流程包含：T100 ERP 進出貨排程、地磅過磅（槽車／油罐／ISO Tank 甩櫃跨日換車頭／小包材一車多單拆算）、QC 進出貨取樣、SOP/WI 電子化檢點、季年報分析、SOP 教學微電影製作。
- 廠內現場人員不熟悉安裝 Python 或開發環境，因此所有現場工具優先追求「免安裝 Python、檔案總管雙擊 HTML 即可離線使用」或「打開網址／PWA App 直接用」。

## 溝通與輸出偏好
- 使用繁體中文，語氣自然口語、精簡直接（不要高層次空談或長篇鋪陳）。
- 把用戶當成技術與領域專家：直接給最終可用程式碼、具體指令或可點擊方案，不要只給「你可以這樣做」的大方向。
- 主動預判用戶沒想到的實務需求或潛在風險（例如跨日換車頭、空櫃殘液、空桶重、防誤刪、斷網離線補傳），並提供務實替代方案。
- 不做道德說教；僅在關鍵且非顯而易見時提醒資安／資料風險；資料來源或引用放文末，不插在行內。

## 常用技術架構與既有系統
- **前端與離線**：單檔 HTML/CSS/JS（內嵌離線版 `xlsx.full.min.js`，零外部 CDN）、PWA (`manifest.json` + `sw.js` 離線快取 + 自動更新橫幅)、File System Access API 本機資料夾自動備份。
- **雲端架構**：Cloudflare Pages + Pages Functions + Cloudflare D1 (SQLite)，一律採用台灣時區 `Asia/Taipei` (UTC+8) 與單列原子 SQL（禁止整表 `DELETE + INSERT` 覆蓋）。
- **既有共用 D1 資料庫 (`hs-material-report-db`)**：
  - `wb_*`：鴻勝地磅過磅記錄系統（`https://weighbridge-log-system.pages.dev`），**與線上 QC (`qc-db`) 100% 獨立分離**。
  - `wi_*`：SOP 與 WI 電子化檢點系統（`https://wi-checklist-system.pages.dev`）。
  - 季年報智慧分析系統（`https://hs-material-quarterly-report.pages.dev`）。
- **Python 自動化**：`python-docx`、`playwright`、`openpyxl`、`ffmpeg`、Google Colab T4 免費 GPU 語音合成（BreezyVoice 台灣國語 / VoxCPM2）。
- **程式碼託管與展示**：GitHub 主庫 `shihwei0809/google-agent`、專案展示大廳 `https://google-agent.pages.dev`、跨機規則中央大腦 `shihwei0809/my-ai-brain`。

## 跨電腦工作習慣（桌機 ⇄ 筆電）
- 每天首次對話或說「開工」時，優先對齊中央大腦、Git 主庫、Google Drive 實體檔案與 `HANDOVER.md`。
- 說「收工」時，更新 `HANDOVER.md`、執行 Google Drive 7 天滾動快照備份（動態偵測「我的雲端硬碟」，不寫死磁碟代號），並推送至 GitHub `origin main`。
