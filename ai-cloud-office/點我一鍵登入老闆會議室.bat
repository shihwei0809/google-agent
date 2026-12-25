@echo off
chcp 65001 >nul
powershell -NoProfile -ExecutionPolicy Bypass -Command "$f = Join-Path '%~dp0' '.tokens.local.txt'; $tok = (Get-Content $f -Encoding UTF8 | Where-Object { $_ -match '^老闆\s*=\s*(\S+)$' } | ForEach-Object { $matches[1] }) | Select-Object -First 1; if (-not $tok) { Write-Host '找不到老闆 Token'; pause; exit 1 }; Start-Process ('https://ai-cloud-office-f3z.pages.dev/#token=' + $tok)"
