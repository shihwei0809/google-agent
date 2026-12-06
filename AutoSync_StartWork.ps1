# ==========================================
# AutoSync_StartWork.ps1
# 依據 Rule 5 & Rule 11 & Rule 12：
# 1. 軌道 1：檢查並套用 Rule 12 全域 Git 效能參數、同步中央大腦 (.ai) 並更新 .last_sync_date
# 2. 軌道 2：同步主程式庫 (google-agent) origin/main 並掃描較新遠端分支
# 3. 軌道 3：動態偵測 Google Drive，對齊最新收工快照中的二進位檔案 (.docx/.apk/.xlsx)
# ==========================================

$ErrorActionPreference = "Continue"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Write-Output "============================================================"
Write-Output "啟動開工三軌合一智慧對齊程序 (AutoSync_StartWork.ps1)"
Write-Output "============================================================"

$sourceRoot = if ($PSScriptRoot) { $PSScriptRoot } else { "C:\GOOGLE ANGET" }
$brainDir = Join-Path $env:USERPROFILE ".ai"
if (-not (Test-Path $brainDir)) {
    $fallbackBrain = Join-Path $sourceRoot "my-ai-brain"
    if (Test-Path $fallbackBrain) {
        $brainDir = $fallbackBrain
    }
}

# ------------------------------------------------------------
# 軌道 1：Rule 12 全域 Git 效能設定 + 中央大腦同步
# ------------------------------------------------------------
Write-Output "[軌道 1] 檢查 Rule 12 全域 Git 效能設定與同步中央大腦"
$gitConfigs = @{
    "status.showUntrackedFiles" = "normal"
    "pack.threads"              = "2"
    "grep.threads"              = "2"
    "core.fsmonitor"            = "true"
    "core.fscache"              = "true"
    "core.preloadindex"         = "true"
    "core.untrackedcache"       = "true"
}

foreach ($key in $gitConfigs.Keys) {
    $expected = $gitConfigs[$key]
    $current = (git config --global --get $key 2>$null)
    if ($current -ne $expected) {
        git config --global $key $expected
        Write-Output "  -> 已套用 git config --global $key = $expected"
    }
}
Write-Output "  -> Rule 12 全域 Git 效能設定確認完畢"

if (Test-Path (Join-Path $brainDir ".git")) {
    Write-Output "  -> 中央大腦目錄: $brainDir"
    git -C $brainDir pull origin main
} else {
    Write-Output "  -> [WARN] 找不到中央大腦 Git 目錄: $brainDir"
}

$todayStr = (Get-Date).ToString("yyyyMMdd")
if (Test-Path $brainDir) {
    $syncFile = Join-Path $brainDir ".last_sync_date"
    [System.IO.File]::WriteAllText($syncFile, $todayStr, [System.Text.UTF8Encoding]::new($false))
    Write-Output "  -> 已更新 .last_sync_date = $todayStr"
}

# ------------------------------------------------------------
# 軌道 2：主程式庫 (google-agent) 分支掃描與同步
# ------------------------------------------------------------
Write-Output "------------------------------------------------------------"
Write-Output "[軌道 2] 同步主程式庫 ($sourceRoot)"

git -C $sourceRoot fetch origin
$mainCommitTime = [datetimeoffset]::Parse((git -C $sourceRoot log -1 --format="%cI" origin/main))

Write-Output "  -> 最新 5 個遠端分支："
$recentBranches = git -C $sourceRoot branch -r --sort=-committerdate --format="%(refname:short)|%(committerdate:iso8601)|%(committerdate:iso-strict)" | Select-Object -First 5
$newerBranches = @()

foreach ($line in $recentBranches) {
    if (-not $line) { continue }
    $parts = $line -split "\|"
    $bName = $parts[0]
    $bDisp = $parts[1]
    $bIso  = $parts[2]
    Write-Output "     * $bName ($bDisp)"
    if ($bName -match "^origin/(feat/.+|dev)$") {
        try {
            $bTime = [datetimeoffset]::Parse($bIso)
            if ($bTime -gt $mainCommitTime) {
                $newerBranches += "$bName ($bDisp)"
            }
        } catch {}
    }
}

if ($newerBranches.Count -gt 0) {
    Write-Output "  -> [提示] 偵測到比 origin/main 更新的分支："
    foreach ($nb in $newerBranches) {
        Write-Output "     ! $nb"
    }
} else {
    Write-Output "  -> 無比 origin/main 更新的 feat/* 或 dev 分支"
}

git -C $sourceRoot pull origin main

$statusLines = @(git -C $sourceRoot status -s)
if ($statusLines.Count -gt 0) {
    Write-Output "  -> 本機未提交變更共 $($statusLines.Count) 筆（顯示前 10 筆）："
    $statusLines | Select-Object -First 10 | ForEach-Object { Write-Output "     $_" }
} else {
    Write-Output "  -> 本機工作區乾淨"
}

# ------------------------------------------------------------
# 軌道 3：Google Drive 實體二進位檔案對齊 (Rule 11)
# ------------------------------------------------------------
Write-Output "------------------------------------------------------------"
Write-Output "[軌道 3] 動態偵測 Google Drive 並對齊二進位檔案"

$driveRoot = $null
foreach ($d in (Get-PSDrive -PSProvider FileSystem)) {
    $p1 = Join-Path $d.Root "我的雲端硬碟"
    $p2 = Join-Path $d.Root "My Drive"
    if (Test-Path $p1) {
        $driveRoot = $p1
        break
    } elseif (Test-Path $p2) {
        $driveRoot = $p2
        break
    }
}

if (-not $driveRoot) {
    Write-Output "  -> [INFO] 未偵測到 Google Drive 掛載磁碟，略過二進位檔對齊"
} else {
    Write-Output "  -> 偵測到 Google Drive: $driveRoot"
    $snapRoot = Join-Path $driveRoot "GOOGLE ANGET\專案備份\00_最近7天收工快照"
    if (-not (Test-Path $snapRoot)) {
        Write-Output "  -> [INFO] 尚無快照目錄: $snapRoot"
    } else {
        $latest = Get-ChildItem -Path $snapRoot -Directory | Sort-Object Name -Descending | Select-Object -First 1
        if (-not $latest) {
            Write-Output "  -> [INFO] 快照目錄為空"
        } else {
            Write-Output "  -> 最新快照: $($latest.Name)"
            $exts = @(".docx", ".apk", ".xlsx")
            $binFiles = @(Get-ChildItem -Path $latest.FullName -Recurse -File -ErrorAction SilentlyContinue | Where-Object {
                $exts -contains $_.Extension.ToLower() -and
                $_.FullName -notmatch "\\(\.git|\.wrangler|node_modules|__pycache__)\\"
            })
            $syncedCount = 0
            foreach ($f in $binFiles) {
                $rel = $f.FullName.Substring($latest.FullName.Length).TrimStart('\')
                $localPath = Join-Path $sourceRoot $rel
                $need = $false
                $reason = ""
                if (-not (Test-Path $localPath)) {
                    $need = $true
                    $reason = "MISSING"
                } elseif ($f.LastWriteTimeUtc -gt (Get-Item $localPath).LastWriteTimeUtc.AddSeconds(2)) {
                    $need = $true
                    $reason = "NEWER"
                }
                if ($need) {
                    $dir = Split-Path $localPath -Parent
                    if (-not (Test-Path $dir)) {
                        New-Item -ItemType Directory -Path $dir -Force | Out-Null
                    }
                    Copy-Item -Path $f.FullName -Destination $localPath -Force
                    Write-Output "  -> [$reason] 已對齊: $rel"
                    $syncedCount++
                }
            }
            Write-Output "  -> 掃描二進位檔 $($binFiles.Count) 筆，補齊/更新 $syncedCount 筆"
        }
    }
}

Write-Output "============================================================"
Write-Output "開工三軌合一智慧對齊完成"
Write-Output "============================================================"
