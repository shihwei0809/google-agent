---
name: 互動式網站-manager
description: 協助使用者管理、測試與部署「企業 SOP / WI 互動影音教學平台」三軌 PWA 系統
---

# 企業 SOP / WI 互動影音教學平台 (`互動式網站`) 技能指引

## 🛠️ 環境依賴需求
1. **Python 3.10+**：用於執行 `2_PWA_App版/run_server.py` 與 `build_manual_doc.py`（需 `python-docx`）。
2. **Node.js + Wrangler CLI**：用於部署 `3_Cloudflare_D1版` 至 Cloudflare Pages + D1。
3. **Gemini API Key**（選填）：於本機 `.env` 設定 `GEMINI_API_KEY=...` 或於 Cloudflare Pages 環境變數設定，亦可在前端「AI 匯入生課工作站」直接輸入。

## 🚀 AI 助理執行指引
1. **環境檢查**：執行 `powershell -ExecutionPolicy Bypass -File setup_env.ps1` 檢查 Python、`python-docx`、Node.js 與 `wrangler`。
2. **本機 PWA 啟動**：執行 `2_PWA_App版/啟動PWA本機測試.bat` 或 `python 2_PWA_App版/run_server.py`。
3. **Cloudflare 部署避坑**：因專案路徑含中文，嚴禁直接在專案目錄執行 `wrangler pages deploy`，務必使用 `3_Cloudflare_D1版/一鍵自動部署上雲端.bat`（自動複製到 `%TEMP%\edu_video_cf_stage` 並設定 `NODE_OPTIONS=--use-system-ca`）。
4. **D1 資料庫共用原則**：共用 `hs-material-report-db`（`59cf5d46-4aa5-401a-bc57-29996b4b25c9`），以 `edu_*` 表前綴隔離，嚴禁另開新庫。
