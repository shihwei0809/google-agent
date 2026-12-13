# SKILL: 鴻勝數位作業啟動台 (hs-work-hub)

- **專案路徑**：`C:\GOOGLE ANGET\鴻勝數位作業啟動台`
- **正式網址**：`https://hs-work-hub.pages.dev`
- **D1 資料庫**：共用 `hs-material-report-db`（UUID: `59cf5d46-4aa5-401a-bc57-29996b4b25c9`，表前綴：`hub_*`）
- **安全鐵律**：
  1. 凡 `hub_apps.is_locked = 1` 之系統，`GET /api/hub` 必須回傳 `url: null`，絕不可在公開 HTML/JS/API 露出網址。
  2. 密碼一律以 `SHA-256` 加鹽雜湊存於 `hub_config` / `hub_apps.custom_pin_hash`，絕不可將明文密碼寫入 Git。
- **部署指令**：
  ```powershell
  cd "C:\GOOGLE ANGET\鴻勝數位作業啟動台\3_Cloudflare_D1版"
  npx wrangler pages deploy public --project-name hs-work-hub --commit-dirty=true
  ```
