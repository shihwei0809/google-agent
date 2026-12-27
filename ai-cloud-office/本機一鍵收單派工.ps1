#Requires -Version 5.1
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

$OfficeUrl = "https://ai-cloud-office-f3z.pages.dev"
$TokenFile = Join-Path $PSScriptRoot ".tokens.local.txt"

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "  AI 雲端辦公室 — 本機一鍵收單派工工具 (0 背景常駐)" -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host ""

if (-not (Test-Path $TokenFile)) {
    Write-Host "[錯誤] 找不到本機 Token 檔：$TokenFile" -ForegroundColor Red
    Read-Host "按 Enter 結束"
    exit 1
}

$lines = Get-Content $TokenFile -Encoding UTF8
$token = ($lines | Where-Object { $_ -match '^Antigravity\s*=\s*(\S+)$' } | ForEach-Object { $matches[1] }) | Select-Object -First 1
if (-not $token) {
    $token = ($lines | Where-Object { $_ -match '^老闆\s*=\s*(\S+)$' } | ForEach-Object { $matches[1] }) | Select-Object -First 1
}
if (-not $token) {
    Write-Host "[錯誤] .tokens.local.txt 內找不到 Antigravity 或 老闆 Token" -ForegroundColor Red
    Read-Host "按 Enter 結束"
    exit 1
}

$headers = @{ "Authorization" = "Bearer $token" }

try {
    $todoResp = Invoke-RestMethod -Uri "$OfficeUrl/api/tasks?status=todo" -Headers $headers -Method Get -TimeoutSec 20
    $blockedResp = Invoke-RestMethod -Uri "$OfficeUrl/api/tasks?status=blocked" -Headers $headers -Method Get -TimeoutSec 20
} catch {
    Write-Host "[錯誤] 無法連線至雲端辦公室：$($_.Exception.Message)" -ForegroundColor Red
    Read-Host "按 Enter 結束"
    exit 1
}

$allTasks = @()
if ($todoResp.tasks) { $allTasks += $todoResp.tasks }
if ($blockedResp.tasks) { $allTasks += $blockedResp.tasks }

if ($allTasks.Count -eq 0) {
    Write-Host "🎉 目前雲端辦公室沒有待處理 (todo / blocked) 的任務！" -ForegroundColor Green
    Read-Host "按 Enter 結束"
    exit 0
}

Write-Host "目前共有 $($allTasks.Count) 筆待處理任務：" -ForegroundColor Yellow
Write-Host ""
for ($i = 0; $i -lt $allTasks.Count; $i++) {
    $t = $allTasks[$i]
    $assignee = if ($t.assignee) { $t.assignee } else { "待指定" }
    $statusTag = if ($t.status -eq "blocked") { "[卡關]" } else { "[待辦]" }
    Write-Host ("  [{0}] #{1} {2} ({3}) {4}" -f ($i + 1), $t.id, $statusTag, $assignee, $t.title)
    if ($t.blocked_reason) {
        Write-Host ("       └ 原因：{0}" -f $t.blocked_reason) -ForegroundColor DarkYellow
    }
}

Write-Host ""
Write-Host "請輸入要接收的編號（例：1 或 1,3；直接按 Enter = 全部接收；輸入 q 取消）：" -ForegroundColor Cyan
$choice = (Read-Host "選擇").Trim()
if ($choice -eq "q" -or $choice -eq "Q") { exit 0 }

$selected = @()
if ([string]::IsNullOrWhiteSpace($choice)) {
    $selected = $allTasks
} else {
    foreach ($part in ($choice -split ",")) {
        $idx = 0
        if ([int]::TryParse($part.Trim(), [ref]$idx) -and $idx -ge 1 -and $idx -le $allTasks.Count) {
            $selected += $allTasks[$idx - 1]
        }
    }
}

if ($selected.Count -eq 0) {
    Write-Host "[提示] 未選取任何有效任務，已取消。" -ForegroundColor Yellow
    Read-Host "按 Enter 結束"
    exit 0
}

$markDoing = (Read-Host "是否先在雲端把選定任務標記為「進行中 (doing)」防重複接單？(Y/n)").Trim()
if ($markDoing -ne "n" -and $markDoing -ne "N") {
    foreach ($t in $selected) {
        try {
            $body = @{ task_id = [int]$t.id; status = "doing" } | ConvertTo-Json -Compress
            Invoke-RestMethod -Uri "$OfficeUrl/api/tasks" -Headers $headers -Method Patch -ContentType "application/json; charset=utf-8" -Body ([System.Text.Encoding]::UTF8.GetBytes($body)) | Out-Null
            Write-Host "  ✓ 任務 #$($t.id) 已標記為 doing" -ForegroundColor Green
        } catch {
            Write-Host "  ! 任務 #$($t.id) 標記失敗：$($_.Exception.Message)" -ForegroundColor Yellow
        }
    }
}

$taskLines = $selected | ForEach-Object {
    $mid = if ($_.meeting_id) { "會議 #$($_.meeting_id)" } else { "無指定會議" }
    $note = if ($_.blocked_reason) { "｜備註：$($_.blocked_reason)" } else { "" }
    "- 任務 #$($_.id)（$mid｜負責：$($_.assignee)）：$($_.title)$note"
}

$promptText = @"
請透過 office MCP 處理以下我剛從 AI 雲端辦公室收下的任務：
$($taskLines -join "`n")

執行規範：
1. 先讀取對應會議的最近對話 (message_list) 補齊完整需求脈絡。
2. 依需求修改本機專案程式碼、驗證無誤後部署上線（如 Cloudflare Pages）。
3. 每完成一項任務，立即呼叫 office MCP 的 task_update 將狀態更新為 done，並在對應會議室呼叫 message_post 回報完成摘要與上線網址。
"@

# 嘗試偵測是否可透過本機 Antigravity ConversationService 直接建立新對話
$dispatchedDirect = $false
if ($env:ANTIGRAVITY_LS_ADDRESS -and $env:ANTIGRAVITY_CSRF_TOKEN) {
    try {
        $convBody = @{
            title = "雲端辦公室收單 ($($selected.Count) 筆)"
            tags = @("ai-cloud-office")
            prompt = @(@{ text = $promptText })
        } | ConvertTo-Json -Depth 5 -Compress
        $convHeaders = @{
            "Content-Type" = "application/json"
            "Connect-Protocol-Version" = "1"
            "x-antigravity-csrf-token" = $env:ANTIGRAVITY_CSRF_TOKEN
        }
        Invoke-RestMethod -Uri "http://$($env:ANTIGRAVITY_LS_ADDRESS)/product.v1.ConversationService/CreateConversation" -Method Post -Headers $convHeaders -Body ([System.Text.Encoding]::UTF8.GetBytes($convBody)) | Out-Null
        $dispatchedDirect = $true
    } catch {
        $dispatchedDirect = $false
    }
}

Set-Clipboard -Value $promptText
Write-Host ""
if ($dispatchedDirect) {
    Write-Host "🚀 已直接建立 Antigravity 新對話並開始施工！（同時已備份指令至剪貼簿）" -ForegroundColor Green
} else {
    Write-Host "✅ 已整理好 $($selected.Count) 筆施工指令並自動複製到剪貼簿！" -ForegroundColor Green
    Write-Host "👉 請切回 Antigravity 視窗，直接按 Ctrl+V 貼上並送出即可立刻施工。" -ForegroundColor Cyan
}
Write-Host ""
Read-Host "按 Enter 關閉視窗"
