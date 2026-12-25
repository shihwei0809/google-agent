---
name: ai-cloud-office
description: AI 雲端辦公室（Cloudflare Pages + D1 + Streamable HTTP MCP + 全語音開會網頁會議室）的維運、部署與 MCP 串接指南。
---

# AI 雲端辦公室 (`ai-cloud-office`)

## 系統資訊
- **正式網址**：`https://ai-cloud-office-f3z.pages.dev`
- **MCP 端點**：`https://ai-cloud-office-f3z.pages.dev/mcp`
- **健康檢查**：`https://ai-cloud-office-f3z.pages.dev/health`
- **D1 資料庫**：`hs-material-report-db` (`59cf5d46-4aa5-401a-bc57-29996b4b25c9`)，資料表前綴 `off_*`
- **本機 Token 檔（僅存本機，絕不進 Git / 聊天）**：`C:\GOOGLE ANGET\ai-cloud-office\.tokens.local.txt`

## 依賴環境
- Node.js 18+ 與 `npx wrangler`（已登入 Cloudflare 帳號）

## 常用維護指令
- 初始化/更新資料庫：`cd "C:\GOOGLE ANGET\ai-cloud-office\3_Cloudflare_D1版"; npx wrangler d1 execute hs-material-report-db --remote --file=schema.sql`
- 部署上線：`cd "C:\GOOGLE ANGET\ai-cloud-office\3_Cloudflare_D1版"; npx wrangler pages deploy public --project-name=ai-cloud-office --commit-dirty=true`
- 更新成員名單 Secret：`npx wrangler pages secret put OFFICE_MEMBERS --project-name ai-cloud-office`
- 設定 Gemini API Key（語音 AI 整理用）：`npx wrangler pages secret put GEMINI_API_KEY --project-name ai-cloud-office`

## 安全鐵律
- 嚴禁在任何對話、Log 或 Git Commit 中印出或提交 `.tokens.local.txt` 內容或成員 Token。
