# AI 企業教育訓練平台 (Cloudflare PWA 雲端邊緣版)

## 專案簡介
這是一個全面運行在 **Cloudflare Pages + R2 物件儲存 + D1 無伺服器資料庫** 上的現代化教育訓練 PWA 系統。
學員與講師無需在電腦安裝 Python、Node.js，可使用任何瀏覽器開啟，或在電腦/手機一鍵安裝為獨立 App。

## 核心功能亮點
* ☁️ **Serverless 邊緣架構**：全球 CDN 秒開，零主機維護成本。
* 📦 **Cloudflare R2 檔案儲存庫**：高畫質教材圖片、Markdown、上傳截圖免流量費直存。
* 📱 **PWA 獨立 App**：支援 Chrome、Edge、Android、iOS 一鍵「新增至主畫面」或「安裝為電腦 App」。
* 🎨 **畫布圖片標註器**：內建加紅框、序號①②③、重點注意⚠️、文字與箭頭標註，一鍵直傳 R2。
* 🤖 **AI 智能助教串流**：整合 Google Gemini 2.5/3.5/3.8 Flash，即時依目前教材提供上下文解析。
* 🔍 **快速檢索與燈箱**：教材即時過濾、圖片點擊全螢幕放大 (Lightbox)。

## 完整檔案結構
```text
2_PWA_App版/
├── public/                 # 前端靜態 PWA
│   ├── index.html          # 主頁面 (React 18 + Tailwind + 標註畫布 + Markdown)
│   ├── manifest.json       # PWA 清單與設定
│   ├── sw.js               # Service Worker 離線快取
│   └── icons/              # 192x192 與 512x512 高解析 App 圖示
├── functions/api/          # Cloudflare Pages Functions 邊緣 API
│   ├── materials.js        # 教材清單與讀取 (D1 + R2)
│   ├── materials_static/   # 圖片與靜態檔案直接讀取 R2
│   ├── upload.js           # 圖片與 Canvas 標註直傳 R2
│   ├── generate_image.js   # Gemini Imagen AI 生圖
│   └── chat.js             # Gemini AI 助教打字機串流 (SSE)
├── schema.sql              # D1 資料庫結構
├── wrangler.toml           # 綁定 D1、R2、Pages
├── setup_env.ps1           # 一鍵初始化與部署腳本
└── 一鍵部署到Cloudflare.bat # 點擊自動同步並發布上線
```

## 一鍵部署步驟
1. 確保已於 Cloudflare 建立 R2 貯體 `training-materials`。
2. 雙擊執行 `一鍵部署到Cloudflare.bat`。
3. 腳本會自動建立 D1 資料庫、同步本機教材至 R2，並發布至 Cloudflare Pages。
