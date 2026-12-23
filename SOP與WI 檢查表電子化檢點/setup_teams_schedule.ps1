# 一鍵建立 Windows 工作排程器：每週一至週五 16:00 執行待主管補簽 Teams 提醒
$TaskName = "WIChecklistPendingTeamsNotify"
$ScriptPath = Join-Path $PSScriptRoot "notify_pending_teams.ps1"

if (-not (Test-Path $ScriptPath)) {
    Write-Error "找不到腳本：$ScriptPath"
    exit 1
}

$Action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$ScriptPath`""
$Trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday,Tuesday,Wednesday,Thursday,Friday -At 16:00
$Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable

try {
    Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings -Description "SOP/WI 電子檢點表：每週一至週五 16:00 彙整待主管補簽表單並推播至 Teams（週六日不派送）" -Force | Out-Null
    Write-Output "✅ 已成功建立排程：$TaskName（每週一～五 16:00 執行）"
} catch {
    Write-Error "建立排程失敗（請確認權限）：$($_.Exception.Message)"
    exit 1
}
