# SKILL: 萌車學霸大冒險 (chibi-race-academy)

## 專案概要
- **名稱**：萌車學霸大冒險（國小 1–6 年級 英文 × 數學 3D 賽車學習平台）
- **正式站**：`https://chibi-race-academy.pages.dev`
- **Cloudflare D1**：共用主庫 `hs-material-report-db`（ID: `59cf5d46-4aa5-401a-bc57-29996b4b25c9`），資料表採 `race_*` 前綴隔離（`race_records`, `race_mistakes`, `race_custom_packs`）。

## 如何擴充新課程模組
1. **靜態程式擴充**：
   - 英文單元加入 `curriculum_en.js` 的 `UNITS` 陣列（格式：`{ id, grade, subject:'en', title, subtitle, words[], grammarTips[], grammarQuestions[] }`）。
   - 數學單元加入 `curriculum_math.js` 的 `UNITS` 陣列（格式：`{ id, grade, subject:'math', title, subtitle, concepts[], gen(diff) }`）。
2. **線上 AI / 老師自訂擴充**：
   - 透過前端「🤖 老師題庫與 AI 出題」分頁，依 Rule 10 動態查詢 Gemini `/v1beta/models` 生成標準 JSON 模組，並可寫入 `/api/packs` 取得 `?pack=代碼`。

## 部署與驗證指令
- 本機測試：`python 2_PWA_App版/run_server.py`
- 部署上雲端：執行 `3_Cloudflare_D1版/一鍵自動部署上雲端.bat`（自動複製至 `%TEMP%\chibi_race_cf_stage` 避開中文目錄問題）。
- 產出手冊：`python build_manual_doc.py`
