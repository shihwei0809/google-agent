# 註冊 Windows 工作排程器：每天 08:30 與 16:30（下午 04:30）自動執行 Outlook 重點整理並推播到 Teams
param(
    [string[]]$Times = @("08:30", "16:30"),
    [string]$TaskName = "OutlookDailyBriefToTeams"
)

$ErrorActionPreference = "Stop"
$ScriptDir = $PSScriptRoot
$PythonExe = (Get-Command python).Source
$TargetScript = Join-Path $ScriptDir "outlook_daily_brief.py"

if (-not (Test-Path $TargetScript)) {
    Write-Host "[ERROR] 找不到 $TargetScript" -ForegroundColor Red
    exit 1
}

$timeLabel = $Times -join "、"
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  設定 Windows 每日排程：$TaskName（每日 $timeLabel）" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

# 移除舊排程（若存在）
$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($existing) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    Write-Host "[INFO] 已移除舊排程 $TaskName" -ForegroundColor Yellow
}

# 以目前登入使用者身分執行（Outlook COM 需要登入工作階段）
$action = New-ScheduledTaskAction -Execute $PythonExe -Argument "`"$TargetScript`"" -WorkingDirectory $ScriptDir
$triggers = @()
foreach ($t in $Times) {
    $triggers += New-ScheduledTaskTrigger -Daily -At $t
}

$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -WakeToRun:$false `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 10)

Register-ScheduledTask `
    -TaskName $TaskName `
    -Action $action `
    -Trigger $triggers `
    -Settings $settings `
    -Description "每天 $timeLabel 自動讀取本機桌面版 Outlook 365 全部信箱與收件匣子資料夾信件，由 Gemini 整理重點並推播至 Microsoft Teams。" | Out-Null

Write-Host "[OK] 排程已建立完成！" -ForegroundColor Green
$task = Get-ScheduledTask -TaskName $TaskName
$task | Select-Object TaskName, State | Format-Table -AutoSize
$task.Triggers | Select-Object Enabled, StartBoundary | Format-Table -AutoSize
Get-ScheduledTaskInfo -TaskName $TaskName | Select-Object NextRunTime, LastRunTime, LastTaskResult | Format-Table -AutoSize
