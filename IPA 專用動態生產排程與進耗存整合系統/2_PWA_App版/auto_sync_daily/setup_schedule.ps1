# 註冊 Windows 工作排程器：每天 08:10 自動從 O 槽抓取儲槽作業日報同步至 IPA PWA 雲端並推播 Teams
# （週六日與台灣國定假日由腳本自動跳過）
param(
    [string]$Time = "08:10",
    [string]$TaskName = "IpaTankDailyAutoSync"
)

$ErrorActionPreference = "Stop"
$ScriptDir = $PSScriptRoot
$PythonExe = (Get-Command python).Source
$TargetScript = Join-Path $ScriptDir "sync_tank_daily_to_ipa.py"

if (-not (Test-Path $TargetScript)) {
    Write-Host "[ERROR] 找不到 $TargetScript" -ForegroundColor Red
    exit 1
}

Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  設定 Windows 每日排程：$TaskName（每日 $Time，假日自動跳過）" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

# 移除舊排程（若存在）
$existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($existing) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    Write-Host "[INFO] 已移除舊排程 $TaskName" -ForegroundColor Yellow
}

# 以目前登入使用者身分執行（確保可存取網路磁碟機 O:）
$action = New-ScheduledTaskAction -Execute $PythonExe -Argument "`"$TargetScript`"" -WorkingDirectory $ScriptDir
$trigger = New-ScheduledTaskTrigger -Daily -At $Time

$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -WakeToRun:$false `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 30)

Register-ScheduledTask `
    -TaskName $TaskName `
    -Action $action `
    -Trigger $trigger `
    -Settings $settings `
    -Description "每日 $Time 自動從 O 槽讀取一廠與崙尾二廠儲槽作業日報，同步至 https://ipa-pwa-app.pages.dev/ 並帶入產銷起算，完成後推播結果至 Teams（休假日與國定假日自動跳過）。" | Out-Null

Write-Host "[OK] 排程已建立完成！" -ForegroundColor Green
$task = Get-ScheduledTask -TaskName $TaskName
$task | Select-Object TaskName, State | Format-Table -AutoSize
$task.Triggers | Select-Object Enabled, StartBoundary | Format-Table -AutoSize
Get-ScheduledTaskInfo -TaskName $TaskName | Select-Object NextRunTime, LastRunTime, LastTaskResult | Format-Table -AutoSize
