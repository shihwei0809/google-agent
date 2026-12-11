---
name: three-track-web-cloudflare-d1
description: 建立或修改任何 Web / PWA / Cloudflare Pages + D1 系統時套用三軌架構、離線補傳、單列原子 SQL、台灣時區與防中文路徑閃退部署規範。
---

# Web 三軌架構與 Cloudflare D1 高併發開發技能

## 1. 三軌資料夾架構
任何具備 Web 前端的專案必須同步維護三軌：
1. `1_Web_網頁版/`：純靜態離線可用（零外部 CDN、本地 `xlsx.full.min.js`，免裝 Python 雙擊即開）。
2. `2_PWA_App版/`：`index.html`、`manifest.json`、`sw.js`、`icons/`、`run_server.py`（自動偵測區網 IP 與 Port Fallback）、`啟動PWA本機測試.bat`。
3. `3_Cloudflare_D1版/`：`public/`、`functions/api/[[route]].js`、`schema.sql`、`wrangler.toml`、`setup_env.ps1`、`一鍵自動部署上雲端.bat`。

## 2. PWA 核心三件套與更新機制
- `sw.js` 必須：
  1. `install` 呼叫 `self.skipWaiting()`，`activate` 清理舊版快取並 `self.clients.claim()`。
  2. `fetch` 攔截器**明確放行 `/api/`**：`if (new URL(event.request.url).pathname.startsWith('/api/')) return;`。
- HTML 必備：
  - 可關閉的 `pwa-install-banner`（`立即安裝` ＋ `稍後` 寫入 `sessionStorage`，`flex-wrap: wrap` 防窄螢幕破版）。
  - 新版自動更新橫幅 `updateBanner`（點擊執行 `window.location.reload(true)`）。
- 離線優先：提交寫入先存 `localStorage` 離線佇列，監聽 `window.online` 自動靜默補傳。

## 3. Cloudflare D1 併發與時區鐵律
- **單列原子寫入**：多人共用表禁止整表 `DELETE + INSERT` 覆蓋，一律用 `INSERT ... ON CONFLICT(id) DO UPDATE SET ...` 或 `UPDATE ... WHERE id = ?`。
- **台灣時區 (`Asia/Taipei` UTC+8)**：嚴禁使用 `new Date().toISOString()` 當作日期比對基準；前後端統一以 `Intl.DateTimeFormat(..., { timeZone: 'Asia/Taipei' })` 格式化。
- **表前綴隔離**：共用 `hs-material-report-db` 時以專屬前綴隔離（如 `wb_*` 地磅、`wi_*` 檢點），絕不混改其他系統表。
- **中文路徑防呆**：`setup_env.ps1` 執行 `wrangler` 前先將檔案 `robocopy` 到純英文暫存目錄（如 `$env:TEMP\cf_deploy_tmp`）再部署。
- **署名與環境標示**：頁面右下角顯示 `vX.Y.Z ｜ 製作人 shihwei0809 ｜ <執行環境>`。
