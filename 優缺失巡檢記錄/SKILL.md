---
name: inspection-log-pwa
description: 優缺失巡檢記錄系統（語音轉文字、文字快選、拍照壓縮、自訂選單、Excel 匯出與 Cloudflare D1 高併發原子寫入）
---

# 優缺失巡檢記錄系統 (inspection-log-pwa) — AI 維運指南

## 專案資訊
- **目錄**：`C:\GOOGLE ANGET\優缺失巡檢記錄`
- **正式網址**：`https://inspection-log-pwa.pages.dev`
- **D1 資料庫**：`hs-material-report-db` (`59cf5d46-4aa5-401a-bc57-29996b4b25c9`, Binding: `DB`)
- **專屬資料表前綴**：`insp_`（`insp_records`、`insp_options`）
- **固定記錄人**：`shihwei`

## 依賴環境
- Node.js + `npx wrangler`（部署 Cloudflare Pages / D1）
- Python 3 + `python-docx` / `Pillow`（產生操作手冊與圖示）

## 常用指令
- **套用 D1 Schema**：
  `cd "C:\GOOGLE ANGET\優缺失巡檢記錄\3_Cloudflare_D1版" ; npx wrangler d1 execute hs-material-report-db --remote --file=schema.sql`
- **部署上線**：
  `cd "C:\GOOGLE ANGET\優缺失巡檢記錄\3_Cloudflare_D1版" ; npx wrangler pages deploy public --project-name=inspection-log-pwa --commit-dirty=true`
- **本機測試**：執行 `2_PWA_App版\啟動PWA本機測試.bat`
- **環境初始化**：執行 `setup_env.ps1`

## 開發鐵律
1. 所有寫入皆須維持單列原子 SQL（`INSERT ... (SELECT COALESCE(MAX(seq),0)+1 ...) RETURNING *` / `UPDATE ... WHERE id=?`），嚴禁整表覆寫。
2. 時間戳統一使用 `Asia/Taipei` (UTC+8)，前端顯示須對齊後端回傳之 `serverTimeMs`。
3. `sw.js` 必須明確放行 `/api/` 路徑，避免快取舊資料。
4. 若修改 `3_Cloudflare_D1版\public\index.html`，同步鏡像至 `2_PWA_App版\index.html` 與 `1_Web_網頁版\index.html` 並遞增版本號。
