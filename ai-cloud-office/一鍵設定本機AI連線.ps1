# AI 雲端辦公室 - 本機 AI 工具一鍵自動串接腳本（Antigravity / Codex / Claude 桌面版 / Claude Code）
$ErrorActionPreference = "Stop"

$mcpUrl = "https://ai-cloud-office-f3z.pages.dev/mcp"
$tokenFile = Join-Path $PSScriptRoot ".tokens.local.txt"

if (-not (Test-Path $tokenFile)) {
  Write-Host "❌ 找不到本機 Token 檔：$tokenFile" -ForegroundColor Red
  exit 1
}

$tokenMap = @{}
Get-Content $tokenFile -Encoding UTF8 | ForEach-Object {
  if ($_ -match '^([^#\s]+)\s*=\s*(\S+)$') { $tokenMap[$matches[1]] = $matches[2] }
}

Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "  AI 雲端辦公室 - 自動串接本機 AI 工具" -ForegroundColor Cyan
Write-Host "==============================================" -ForegroundColor Cyan

# 1. Antigravity (%USERPROFILE%\.gemini\config\mcp_config.json)
$agyPath = Join-Path $env:USERPROFILE ".gemini\config\mcp_config.json"
if ($tokenMap["Antigravity"]) {
  $agyDir = Split-Path $agyPath -Parent
  if (-not (Test-Path $agyDir)) { New-Item -ItemType Directory -Path $agyDir -Force | Out-Null }
  if (Test-Path $agyPath) {
    Copy-Item $agyPath "$agyPath.bak" -Force
    $raw = Get-Content $agyPath -Raw -Encoding UTF8
    $cfg = if ($raw.Trim()) { $raw | ConvertFrom-Json } else { [PSCustomObject]@{} }
  } else {
    $cfg = [PSCustomObject]@{}
  }
  if (-not ($cfg.PSObject.Properties.Name -contains "mcpServers")) {
    $cfg | Add-Member -NotePropertyName "mcpServers" -NotePropertyValue ([PSCustomObject]@{})
  }
  $officeObj = [PSCustomObject]@{
    serverUrl = $mcpUrl
    headers = [PSCustomObject]@{
      Authorization = "Bearer $($tokenMap['Antigravity'])"
    }
  }
  if ($cfg.mcpServers.PSObject.Properties.Name -contains "office") {
    $cfg.mcpServers.office = $officeObj
  } else {
    $cfg.mcpServers | Add-Member -NotePropertyName "office" -NotePropertyValue $officeObj
  }
  [System.IO.File]::WriteAllText($agyPath, ($cfg | ConvertTo-Json -Depth 10), [System.Text.UTF8Encoding]::new($false))
  Write-Host "✅ [Antigravity] 已寫入 office MCP 設定（請重開 Antigravity 生效）" -ForegroundColor Green
}

# 2. Codex (桌面版與 CLI 共用 ~/.codex/config.toml + 環境變數 OFFICE_TOKEN)
if ($tokenMap["Codex"]) {
  [Environment]::SetEnvironmentVariable("OFFICE_TOKEN", $tokenMap["Codex"], "User")
  $env:OFFICE_TOKEN = $tokenMap["Codex"]
  $codexCfg = Join-Path $env:USERPROFILE ".codex\config.toml"
  if (Test-Path $codexCfg) {
    $toml = Get-Content $codexCfg -Raw -Encoding UTF8
    if ($toml -notmatch '\[mcp_servers\.office\]') {
      Copy-Item $codexCfg "$codexCfg.bak" -Force
      $block = "`r`n[mcp_servers.office]`r`nurl = `"$mcpUrl`"`r`nhttp_headers = { Authorization = `"Bearer $($tokenMap['Codex'])`" }`r`n"
      [System.IO.File]::AppendAllText($codexCfg, $block, [System.Text.UTF8Encoding]::new($false))
    }
    Write-Host "✅ [Codex] 已設定環境變數 OFFICE_TOKEN 並寫入 ~/.codex/config.toml" -ForegroundColor Green
  } elseif (Get-Command codex -ErrorAction SilentlyContinue) {
    codex mcp remove office 2>$null | Out-Null
    codex mcp add office --url $mcpUrl --bearer-token-env-var OFFICE_TOKEN
    Write-Host "✅ [Codex] 已透過 codex CLI 加入 office MCP" -ForegroundColor Green
  } else {
    Write-Host "⏭️ [Codex] 尚未安裝 Codex，已先設好 OFFICE_TOKEN 環境變數" -ForegroundColor DarkGray
  }
}

# 3. Claude 桌面版（同時偵測傳統版 %APPDATA%\Claude 與 Microsoft Store 版）
$claudeDirs = @()
$classicClaude = Join-Path $env:APPDATA "Claude"
if (Test-Path $classicClaude) { $claudeDirs += $classicClaude }
$storePkg = Get-ChildItem "$env:LOCALAPPDATA\Packages" -Directory -Filter "Claude_*" -ErrorAction SilentlyContinue | Select-Object -First 1
if ($storePkg) {
  $storeClaude = Join-Path $storePkg.FullName "LocalCache\Roaming\Claude"
  if (Test-Path $storeClaude) { $claudeDirs += $storeClaude }
}

if ($claudeDirs.Count -gt 0 -and $tokenMap["Claude"]) {
  foreach ($claudeDir in $claudeDirs) {
    $claudeCfgPath = Join-Path $claudeDir "claude_desktop_config.json"
    if (Test-Path $claudeCfgPath) {
      Copy-Item $claudeCfgPath "$claudeCfgPath.bak" -Force
      $rawC = Get-Content $claudeCfgPath -Raw -Encoding UTF8
      $cCfg = if ($rawC.Trim()) { $rawC | ConvertFrom-Json } else { [PSCustomObject]@{} }
    } else {
      $cCfg = [PSCustomObject]@{}
    }
    if (-not ($cCfg.PSObject.Properties.Name -contains "mcpServers")) {
      $cCfg | Add-Member -NotePropertyName "mcpServers" -NotePropertyValue ([PSCustomObject]@{})
    }
    $claudeOffice = [PSCustomObject]@{
      command = "cmd"
      args = @("/c", "npx", "-y", "mcp-remote", $mcpUrl, "--header", 'Authorization:${AUTH_HEADER}')
      env = [PSCustomObject]@{
        AUTH_HEADER = "Bearer $($tokenMap['Claude'])"
      }
    }
    if ($cCfg.mcpServers.PSObject.Properties.Name -contains "office") {
      $cCfg.mcpServers.office = $claudeOffice
    } else {
      $cCfg.mcpServers | Add-Member -NotePropertyName "office" -NotePropertyValue $claudeOffice
    }
    [System.IO.File]::WriteAllText($claudeCfgPath, ($cCfg | ConvertTo-Json -Depth 10), [System.Text.UTF8Encoding]::new($false))
    Write-Host "✅ [Claude 桌面版] 已寫入 office MCP 設定：$claudeCfgPath（請重開 Claude 桌面版生效）" -ForegroundColor Green
  }
} else {
  Write-Host "⏭️ [Claude 桌面版] 尚未安裝，略過（之後裝好再雙擊本腳本即可）" -ForegroundColor DarkGray
}

# 4. Claude Code CLI
if ((Get-Command claude -ErrorAction SilentlyContinue) -and $tokenMap["Claude"]) {
  claude mcp remove office 2>$null | Out-Null
  claude mcp add --transport http office $mcpUrl --header "Authorization: Bearer $($tokenMap['Claude'])"
  if ($LASTEXITCODE -eq 0) {
    Write-Host "✅ [Claude Code] 已加入 office MCP" -ForegroundColor Green
  } else {
    Write-Host "⚠️ [Claude Code] 設定回傳非 0，請手動檢查" -ForegroundColor Yellow
  }
} else {
  Write-Host "⏭️ [Claude Code] 尚未安裝 claude CLI，略過（之後裝好再雙擊本腳本即可）" -ForegroundColor DarkGray
}

Write-Host ""
Write-Host "🎉 全部偵測與設定完畢！重開對應工具後呼叫 office_status 即可驗證。" -ForegroundColor Cyan
