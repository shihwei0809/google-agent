---
name: gemini-dynamic-models-and-data-safety
description: 串接 Google Gemini API 時的動態模型偵測與降級重試規範，以及不可逆資料刪除前的防呆確認規則。
---

# Gemini API 動態模型偵測與資料安全技能

## 1. Gemini 模型動態偵測與降級（禁止寫死舊版號）
- **啟動查詢**：呼叫官方模型列表 API（`GET /v1beta/models` 或 SDK `models.list()`，可快取 6–24 小時），動態篩選支援目標能力（如 `generateContent`）的可用模型並優先選用官方最新別名（如 `gemini-flash-latest`）或依版本由新到舊排序。
- **降級迴圈**：依序呼叫排序清單，遇到 `404`（停用／找不到模型）、`429`（配額上限）或權限錯誤時自動切換下一個可用模型；若全數失效則強制重拉一次模型清單重試。
- **明確曝露錯誤**：全數失敗時須顯示實際嘗試過的模型清單與 `lastError`，禁止只顯示模糊的「生成失敗」。

## 2. 防誤刪資料安全檢查
- 執行以下不可逆操作前**必須先停下取得使用者明確同意**：
  - SQL：`DROP TABLE/VIEW/SCHEMA/DATABASE`、`TRUNCATE`、無 `WHERE` 條件或 `WHERE 1=1` 的 `DELETE`。
  - 雲端儲存／基礎設施：刪除 Cloud Storage bucket／生產環境資料、刪除 D1 資料庫／專案／金鑰。
- 若為專案內常規測試資料清理（如壓測後刪除測試列），須明確綁定專屬測試前綴或 ID 再刪除。
