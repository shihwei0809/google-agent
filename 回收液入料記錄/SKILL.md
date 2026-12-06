---
name: 回收液入料記錄系統
description: Cloudflare Pages + D1 + R2 回收液入料記錄 PWA（v25.0-D1），整合 T100 回收液排程直選、同車多單合併、三段獨立拍照與跨夜防呆
---

# 回收液入料記錄系統 - SKILL

## 系統架構
- **正式生產版 (`3_Cloudflare_D1版/`)**：Cloudflare Pages + D1 (`egups-db`) + R2 (`recycle-photos`) + PWA Service Worker + IndexedDB 離線暫存。
- **排程與員工主檔來源**：串接 QC 系統 (`https://qc-samples.pages.dev/api?action=getOrders` 與 `getEmployees`)，前端嚴格過濾僅保留「回收液進料」排程，並固定 `動向=進料`、`等級=回收液`。
- **本機測試／部署注意**：Node.js 24 在大型 Git Repo 內直接執行 `wrangler` 易觸發 libuv assertion failure，請先將 `public/`、`functions/`、`wrangler.toml` 複製至 `%TEMP%\recycle_portal_cf_stage` 再執行 `npx wrangler pages dev` 或 `npx wrangler pages deploy ./public --project-name=recycle-portal --commit-dirty=true`（或直接執行 `3_Cloudflare_D1版\一鍵部署至Cloudflare.bat`）。

## 環境需求
- Node.js + Wrangler CLI（Cloudflare Pages 部署／本機 D1 模擬測試）
- Python 3.9+（生成教學簡報與操作手冊：`python-pptx`、`python-docx`）

## 常用指令
- **部署至 Cloudflare Pages**：執行 `3_Cloudflare_D1版\一鍵部署至Cloudflare.bat`
- **重新生成現場操作手冊 (Word/PDF)**：`python build_manual_doc.py`
- **重新生成現場教學簡報 (PPTX)**：`python docs/generate_training_ppt.py`
