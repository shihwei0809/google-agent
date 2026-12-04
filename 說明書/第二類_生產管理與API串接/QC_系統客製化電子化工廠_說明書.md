# QC 系統客製化電子化工廠 - 操作說明書

> 🔗 **GitHub 專案庫**：[shihwei0809/google-agent/tree/main/QC-系統客製化電子化工廠](https://github.com/shihwei0809/google-agent/tree/main/QC-系統客製化電子化工廠)



## ☁️ Cloudflare 雲端架構與 D1 資料庫資訊
- **Pages 正式網址**：`https://qc-samples.pages.dev`（專案名：`qc-samples`）
- **D1 資料庫**：`qc-db`（UUID：`a4cbfe74-f067-462b-b70a-be242f9fafb9`，Binding：`DB`）
- **主要資料表**：`QC_Samples`, `Accounts`, `System_Config`, `Orders`, `Employees`

---

## 專案簡介
此專案為品管部門客製化的 QC 檢驗結果自動化登錄系統，實現化學品品質檢驗數據與工廠管理系統的對接。

## 主要功能特色
- **自動防重複登錄**：寫入資料庫時自動比對批號與日期。
- **數據看板**：實時將合格率、雜質含量以圖表（Chart.js）呈現於中控室螢幕。

## 技術棧
- PHP, Chart.js, SQL Server

## 操作步驟
1. QC 檢驗員於檢驗完成後，在網頁輸入產品批號與各項化學檢驗數值。
2. 點擊「提交」，數據會即時寫入中央資料庫並同步更新在中控看板上。
