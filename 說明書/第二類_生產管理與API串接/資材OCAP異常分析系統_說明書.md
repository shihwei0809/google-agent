# 資材 OCAP 異常通報與常態化分析系統 — 操作說明書

## 1. 系統簡介
專為電子化工廠資材課打造的 **OCAP（Out-of-Control Action Plan）異常通報與常態化分析系統**。從零歷史資料起步，納入 `L0 虛驚／SOP 偏離` 與 `L1～L3 洩漏` 四級分類，強制拆解「未照 SOP 現場真因」與「防呆等級（L1～L4）」，自動計算 MTTD/MTTR、90 天再發率與 L1 軟對策紅燈警示。

## ☁️ Cloudflare 雲端架構與 D1 資料庫資訊
- **Pages 正式網址與專案名**：`https://material-ocap-pwa.pages.dev`（`material-ocap-pwa`）
- **D1 資料庫名稱、UUID 與 Binding**：`hs-material-report-db` / `59cf5d46-4aa5-401a-bc57-29996b4b25c9` / `DB`
- **R2 Bucket / KV / Workers AI**：無
- **主要資料表與專屬前綴**：`ocap_`（`ocap_records`、`ocap_options`）

## 2. 預設區域與物料（皆可系統內原地新增／改名／刪除）
- **區域**：`IPA 卸料區`、`回收液區`、`倉庫`、`68區入料`、`F02CCB`
- **物料**：`IPA`、`HF (桶裝氫氟酸)`、`回收液`、`包材/容器`、`其他`
- **桶裝 HF 預防性 OCAP & 品保流程圖（v1.2.0）**：內建 6 大桶裝 HF 情境矩陣、導入前 L3/L4 防呆檢核表，以及 `QP-MAT-OCAP-01`（通用）與 `QP-MAT-OCAP-02`（桶裝 HF）雙套品保向量流程圖（支援點擊查 SLA、下載 2x PNG 與 A4 簽核列印）。

## 3. 快速啟動與部署
- **本機 PWA 區網 HTTPS 測試**：雙擊 `資材OCAP異常分析系統\2_PWA_App版\啟動PWA本機測試.bat`
- **Cloudflare Pages + D1 上雲**：雙擊 `資材OCAP異常分析系統\3_Cloudflare_D1版\一鍵自動部署上雲端.bat`
