# SOP/WI 電子檢點表 — 平日 16:00 待主管補簽 Teams 自動巡檢推播腳本
# 週六、週日自動略過不派送；無待簽表單時由後端自動略過。

$ErrorActionPreference = "Stop"
$LogDir = Join-Path $PSScriptRoot "logs"
if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Path $LogDir -Force | Out-Null }
$LogFile = Join-Path $LogDir "teams_notify.log"

$Now = Get-Date
$Timestamp = $Now.ToString("yyyy-MM-dd HH:mm:ss")

if ($Now.DayOfWeek -eq [System.DayOfWeek]::Saturday -or $Now.DayOfWeek -eq [System.DayOfWeek]::Sunday) {
    Add-Content -Path $LogFile -Value "[$Timestamp] SKIP: Weekend ($($Now.DayOfWeek))" -Encoding UTF8
    exit 0
}

$ApiUrl = "https://wi-checklist-system.pages.dev/api/notify-pending"
try {
    $Resp = Invoke-RestMethod -Uri $ApiUrl -Method Post -ContentType "application/json" -Body "{}" -TimeoutSec 30
    $Json = $Resp | ConvertTo-Json -Compress
    Add-Content -Path $LogFile -Value "[$Timestamp] OK: $Json" -Encoding UTF8
} catch {
    Add-Content -Path $LogFile -Value "[$Timestamp] ERROR: $($_.Exception.Message)" -Encoding UTF8
    exit 1
}
