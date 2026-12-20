# SKILL: 資材 OCAP 異常通報與常態化分析系統 (`material-ocap-pwa`)

## 專案資訊
- **目錄**：`C:\GOOGLE ANGET\資材OCAP異常分析系統`
- **架構**：三軌架構（`1_Web_網頁版`、`2_PWA_App版`、`3_Cloudflare_D1版`）
- **版本**：`v1.2.0`（含桶裝 HF 預防性 OCAP 矩陣、雙套品保 OCAP 向量流程圖、PNG 匯出與 A4 簽核列印）
- **Cloudflare Pages**：`material-ocap-pwa` (`https://material-ocap-pwa.pages.dev`)
- **Cloudflare D1**：共用 `hs-material-report-db` (`59cf5d46-4aa5-401a-bc57-29996b4b25c9`)，Binding `DB`，專屬資料表前綴 `ocap_`（`ocap_records`、`ocap_options`）

## 環境與依賴
- Python 3.10+（`cryptography`、`pillow`、`python-docx`）
- Node.js 18+（`npx wrangler` 用於 D1 Schema 套用與 Cloudflare Pages 部署）

## 常用指令
- **環境初始化**：`powershell -ExecutionPolicy Bypass -File "C:\GOOGLE ANGET\資材OCAP異常分析系統\setup_env.ps1"`
- **本機 PWA HTTPS 測試**：雙擊 `2_PWA_App版\啟動PWA本機測試.bat`（預設 Port `8092`，支援自動 Port Fallback 與區網 IP SAN 自簽憑證）
- **上雲端部署**：雙擊 `3_Cloudflare_D1版\一鍵自動部署上雲端.bat`（透過 `%TEMP%\material_ocap_cf_stage` 純英文暫存目錄部署，避開 `wrangler` 中文路徑閃退）
- **產生操作手冊**：`python build_manual_doc.py`

## 開發與整合注意
1. 修改前端後必須同步 `3_Cloudflare_D1版\public\`、`2_PWA_App版\`、`1_Web_網頁版\` 並遞增 `sw.js` 的 `CACHE_NAME` 與 `app.js` 的 `APP_VERSION`。
2. `ocap_records` 預留 `source_system` 與 `source_ref_no` 欄位，未來可直接由「優缺失巡檢記錄」或「SOP與WI 檢查表」一鍵拋轉建立 OCAP 案件。
3. 所有時間皆以台灣時區 (`Asia/Taipei`, `UTC+8`) 計算與儲存，嚴禁直接以無時區 UTC 字串比對。
