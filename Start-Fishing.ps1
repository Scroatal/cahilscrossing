param([int]$MaxPlayers = 16)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Install Node.js 22.12 or newer, then run this launcher again.' }
if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'node_modules'))) {
    & npm.cmd ci
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
}
$env:MAX_PLAYERS = [string][Math]::Max(2, [Math]::Min(128, $MaxPlayers))
Write-Host 'Cahills Crossing - Just One More Cast' -ForegroundColor Yellow
Write-Host 'Open http://localhost:5173 in your browser. Ctrl+C stops the game server.'
& node scripts/dev.js
exit $LASTEXITCODE
