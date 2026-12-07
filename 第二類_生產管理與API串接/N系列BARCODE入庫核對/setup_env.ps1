# N系列BARCODE入庫核對系統 - 本機檢查與 GAS 部署提示腳本
$ErrorActionPreference = "Stop"
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "==========================================" -ForegroundColor Green
Write-Host " N系列BARCODE入庫核對系統 (GAS v52.0)" -ForegroundColor Green
Write-Host "==========================================" -ForegroundColor Green

$required = @("Code.gs", "Index.html", "README.md", "SKILL.md")
foreach ($f in $required) {
    $p = Join-Path $dir $f
    if (Test-Path $p) {
        Write-Host "[OK] $f" -ForegroundColor Cyan
    } else {
        Write-Host "[MISSING] $f" -ForegroundColor Red
        exit 1
    }
}

if (Get-Command node -ErrorAction SilentlyContinue) {
    $codePath = (Join-Path $dir "Code.gs").Replace("\", "\\")
    node -e "const fs=require('fs'); new Function(fs.readFileSync('$codePath','utf8')); console.log('[OK] Code.gs 語法檢查通過');"
} else {
    Write-Host "[INFO] 未偵測到 Node.js，略過本機 JS 語法檢查" -ForegroundColor Yellow
}

Write-Host ""
Write-Host "部署步驟提醒：" -ForegroundColor Yellow
Write-Host "1. 將 Code.gs 與 Index.html 貼入【入庫系統】的 Google Apps Script。"
Write-Host "2. 點選 [部署] -> [管理部署作業] -> [編輯] -> 版本選 [建立新版本] -> [部署]。"
Write-Host "3. 重新開啟網頁後，試算表會自動建立 [條碼規則設定] 分頁。"
