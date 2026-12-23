# setup_env.ps1 - Cloudflare PWA + R2 + D1 一鍵環境配置與部署
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$Host.UI.RawUI.WindowTitle = "Cloudflare PWA Setup & Deploy"

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host " [*] AI 企業教育訓練平台 - Cloudflare PWA 部署工具" -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host ""

# 1. 檢查 Wrangler CLI
Write-Host "[1/5] 檢查 Cloudflare Wrangler CLI..." -ForegroundColor Yellow
$wranglerInstalled = Get-Command wrangler -ErrorAction SilentlyContinue
if (-not $wranglerInstalled) {
    Write-Host "正在安裝 wrangler..." -ForegroundColor Gray
    npm install -g wrangler
}

# 2. 檢查 Cloudflare 登入狀態
Write-Host "[2/5] 檢查 Cloudflare 授權狀態..." -ForegroundColor Yellow
wrangler whoami
if ($LASTEXITCODE -ne 0) {
    Write-Host "尚未登入 Cloudflare，正在開啟瀏覽器授權..." -ForegroundColor Red
    wrangler login
}

# 3. 檢查或建立 D1 資料庫
Write-Host "[3/5] 檢查 Cloudflare D1 資料庫 (training-db)..." -ForegroundColor Yellow
$tomlPath = ".\wrangler.toml"
$tomlContent = Get-Content $tomlPath -Raw

if ($tomlContent -match "training-db-id-placeholder") {
    Write-Host "正在為您在 Cloudflare 建立 D1 資料庫 training-db..." -ForegroundColor Cyan
    $d1Output = wrangler d1 create training-db
    Write-Host $d1Output
    
    # 擷取 database_id
    if ($d1Output -match 'database_id = "([a-f0-9\-]+)"') {
        $dbId = $matches[1]
        Write-Host "成功獲取 D1 Database ID: $dbId" -ForegroundColor Green
        $newToml = $tomlContent -replace "training-db-id-placeholder", $dbId
        Set-Content -Path $tomlPath -Value $newToml -Encoding UTF8
    }
}

# 4. 初始化 D1 表格架構
Write-Host "[4/5] 部署 D1 表結構 (schema.sql)..." -ForegroundColor Yellow
wrangler d1 execute training-db --remote --file=.\schema.sql

# 5. 上傳本機現有教材至 R2
Write-Host "[5/5] 同步本機現有教材檔案至 Cloudflare R2 (training-materials)..." -ForegroundColor Yellow
$materialsDir = "..\backend\materials"
if (Test-Path $materialsDir) {
    $files = Get-ChildItem -Path $materialsDir -File
    Write-Host "發現 $($files.Count) 個教材檔案，正在自動同步至 R2..." -ForegroundColor Gray
    foreach ($f in $files) {
        Write-Host "  -> 上傳: $($f.Name)" -ForegroundColor DarkGray
        wrangler r2 object put "training-materials/$($f.Name)" --file="$($f.FullName)"
    }
    Write-Host "所有教材已成功同步至 R2 儲存庫！" -ForegroundColor Green
}

# 6. 發布至 Cloudflare Pages
Write-Host ""
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host " 正在將 PWA 部署至 Cloudflare Pages..." -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan
wrangler pages deploy ./public --project-name=education-training-pwa

Write-Host ""
Write-Host "[完成] 您的 AI 教育訓練 PWA 邊緣版已成功上線！" -ForegroundColor Green
