# SKILL: N系列BARCODE入庫核對系統

## 系統定位與邊界
- **系統名稱**：N系列BARCODE現場作業檢點 - 入庫核對系統 (`Receiving & Inspection`)
- **當前版本**：`v52.1`
- **架構**：三軌架構（`1_Web_網頁版` / `2_PWA_App版` / `3_Cloudflare_Pages版`）+ Google Apps Script + Google Sheets
- **嚴格隔離規範**：本專案與同層的 `N系列BARCODE出貨核對`（Shipping Verification）為兩個完全獨立的系統與試算表。**嚴禁**在入庫系統寫入出貨 GAS URL，修改本專案時也**嚴禁**影響 `N系列BARCODE出貨核對` 或 `n系列GAS-轉-APK-離線核對上傳`。

## 核心檔案
- `Code.gs`：GAS 後端邏輯（`doGet`、`doPost`、`getWorkLocations`、`getBarcodeRules`、`checkBarcodeFormatByRules`、`processAndSave`、`searchRecords`）。
- `Index.html`：GAS 網頁版前端（綠底 `📥 N系列BARCODE現場作業檢點【入庫】` 標題、動態廠區、多長度提醒）。
- `2_PWA_App版/`：獨立 PWA App（`run_server.py` 預設 Port `8081`）。
- `3_Cloudflare_Pages版/`：Cloudflare Pages 專案（`n-series-barcode-receiving`，含 `functions/api/gas.js`）。

## 驗證方式
- 本機執行 Node.js 語法檢查：
  ```powershell
  node -e "const fs=require('fs'); new Function(fs.readFileSync('Code.gs','utf8')); console.log('SYNTAX_OK');"
  ```
- 執行 `setup_env.ps1` 確認檔案完整並取得 GAS 部署提示。
