# 一鍵建立 Windows 工作排程器：每週一至週五 17:30 備份全部 AI 雲端系統資料至 O:\資材部\資材部\AI系統雲端資料自動備份
$TaskName = "AllCloudSystemsBackupToO"
$ScriptPath = Join-Path $PSScriptRoot "backup_all_cloud_systems.py"

if (-not (Test-Path $ScriptPath)) {
    Write-Error "找不到備份腳本：$ScriptPath"
    exit 1
}

$PythonExe = (Get-Command python -ErrorAction SilentlyContinue).Source
if (-not $PythonExe) { $PythonExe = "python.exe" }

$Action = New-ScheduledTaskAction -Execute $PythonExe -Argument "`"$ScriptPath`""
$Trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday,Tuesday,Wednesday,Thursday,Friday -At 17:30
$Settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable

try {
    Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings -Description "每週一至週五 17:30 自動備份全廠 AI 雲端系統（含教育訓練教材與 D1 紀錄）至 O:\資材部\資材部\AI系統雲端資料自動備份" -Force | Out-Null
    Write-Output "✅ 已成功建立排程：$TaskName（每週一～五 17:30 執行）"
} catch {
    Write-Error "建立排程失敗：$($_.Exception.Message)"
    exit 1
}
