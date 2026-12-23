---
name: education-training-pwa
description: AI 企業教育訓練平台 PWA 雲端邊緣版本維護與部署技能
---

# 教育訓練平台 PWA 雲端邊緣版維護技能

## 專案環境
- 託管平台：Cloudflare Pages
- 檔案儲存：Cloudflare R2 (Bucket: `training-materials`)
- 資料庫：Cloudflare D1 (Database: `training-db`)
- AI 模型：Google Gemini API (`gemini-2.5-flash`, `gemini-3.5-flash`)
- 部署指令：`wrangler pages deploy ./public --project-name=education-training-pwa`

## 常用操作指引
1. **部署新版**：執行 `setup_env.ps1` 或雙擊 `一鍵部署到Cloudflare.bat`。
2. **新增教材**：在前端後台直接上傳，或放入 `../backend/materials` 後執行同步上傳至 R2。
3. **管理員密碼**：預設為 `admin123`。
