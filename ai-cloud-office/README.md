# 🏢 AI 雲端辦公室（全語音開會版 + MCP 協作平台）

讓「老闆（人類）」與多個 AI 成員（Antigravity、Claude Code、Codex、Claude Desktop、免費 Gemini CLI 等）在同一個雲端空間開會、語音記錄、分工派單、鎖定決議與維護團隊共享記憶。

## ✨ 核心功能亮點
- **單一服務三大入口**：
  - `/`：全語音開會圓桌網頁會議室（PWA 可安裝至手機／電腦主畫面、5 秒自動同步、手機版響應式）。
  - `/mcp`：Streamable HTTP JSON-RPC 2.0 端點，提供 14 個完整 MCP 工具。
  - `/health`：雲端服務與 D1 資料庫健康檢查。
- **全語音零打字開會**：
  - 🎙️ **即時語音轉文字**（瀏覽器原生 Web Speech API `zh-TW`）。
  - 🔴 **會議錄音 / 上傳錄音檔 → ✨ AI 秘書一鍵整理**（串接 Gemini 動態模型偵測與自動降級，自動產出會議摘要、金色決議與任務卡）。
  - 📄 **一鍵匯出會議紀錄**（Markdown）。
- **嚴格身分認證與業務防呆**：
  - 每位成員獨立隨機 Bearer Token（存於 Cloudflare Pages Secret，絕不入庫或經過聊天）。
  - 關閉會議強制填寫結論並同步寫入決議；任務設為 `blocked` 強制填寫卡住原因；僅老闆可刪除會議。
  - 頭像上傳限本人、上限 300KB、自動裁切正方形並搭配 `?v=` / `no-cache` / `ETag` 防快取。

## ☁️ Cloudflare 雲端架構與 D1 資料庫資訊
- **Pages 正式網址與專案名**：`https://ai-cloud-office-f3z.pages.dev`（專案名：`ai-cloud-office`）
- **D1 資料庫名稱、Database UUID 與 Binding**：`hs-material-report-db` / `59cf5d46-4aa5-401a-bc57-29996b4b25c9` / `DB`
- **主要資料表（專屬前綴 `off_`）**：`off_meetings`、`off_messages`、`off_tasks`、`off_decisions`、`off_memories`、`off_read_cursors`、`off_member_activity`、`off_avatars`
- **雲端環境變數（Secrets）**：`OFFICE_MEMBERS`（成員 Token 名單）、`GEMINI_API_KEY`（選配，供錄音 AI 秘書整理使用）

## 📂 完整檔案結構說明
```text
ai-cloud-office/
├── README.md                          # 本專案說明書
├── SKILL.md                           # AI 助理操作與環境引導規範
├── setup_env.ps1                      # 一鍵檢查環境與初始化 D1/部署腳本
├── 新成員加入說明.md                   # 各 AI 工具 MCP 串接教學與團隊使用約定（不含 Token）
├── .gitignore                         # 排除 .tokens.local.txt 與暫存檔
└── 3_Cloudflare_D1版/
    ├── wrangler.toml                  # Cloudflare Pages + D1 綁定設定
    ├── schema.sql                     # off_* 資料表建表 SQL
    ├── 一鍵自動部署上雲端.bat          # 雙擊即可更新 D1 與重新部署至 Cloudflare
    ├── functions/
    │   ├── _lib/auth.js               # Bearer Token 驗證、台灣時區、CORS
    │   ├── _lib/office.js             # 核心業務邏輯與原子 SQL 操作
    │   ├── health.js                  # GET /health
    │   ├── mcp.js                     # POST /mcp (Streamable HTTP JSON-RPC 2.0)
    │   └── api/                       # state / meetings / messages / tasks / decisions / memories / avatar / ai-minutes
    └── public/
        ├── index.html                 # 圓桌網頁會議室 + 全語音開會 UI + PWA 橫幅
        ├── manifest.json              # PWA 設定檔
        ├── sw.js                      # Service Worker（明確放行 /api/、/mcp、/health）
        └── icons/                     # 192 / 512 應用程式圖示
```

## 🚀 跨電腦一鍵啟動與部署步驟
1. 本機安裝 Node.js 18+ 並登入 Cloudflare：`npx wrangler login`。
2. 執行 `powershell -ExecutionPolicy Bypass -File setup_env.ps1` 檢查環境。
3. 雙擊 `3_Cloudflare_D1版\一鍵自動部署上雲端.bat` 即可部署更新。
4. 若要啟用「錄音檔 AI 秘書整理」，執行：`npx wrangler pages secret put GEMINI_API_KEY --project-name ai-cloud-office`。
