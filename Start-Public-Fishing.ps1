param([ValidateRange(2,128)][int]$MaxPlayers = 8, [ValidateRange(1,32)][int]$MaxRooms = 1, [ValidateRange(1024,65535)][int]$Port = 8788)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$nodeCommand = Get-Command node -ErrorAction Stop
$tunnelCommand = Get-Command cloudflared -ErrorAction Stop
$runtime = Join-Path $PSScriptRoot '.runtime'
$hostScript = Join-Path $PSScriptRoot 'scripts\public-playtest.js'
$pidPath = Join-Path $runtime 'public-host.pid'
if (Test-Path -LiteralPath $pidPath) {
    $recordedProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $([int](Get-Content -LiteralPath $pidPath -Raw))"
    if ($recordedProcess -and $recordedProcess.Name -eq 'node.exe' -and $recordedProcess.CommandLine.Contains($hostScript)) {
        $state = Get-Content -LiteralPath (Join-Path $runtime 'public-host.json') -Raw | ConvertFrom-Json
        Write-Host "Public host is already running: $($state.url)"
        exit 0
    }
}
if (-not (Test-Path -LiteralPath 'node_modules')) {
    & npm.cmd ci
    if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
}
& npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw 'Build failed. Public host was not started.' }
New-Item -ItemType Directory -Path $runtime -Force | Out-Null
$arguments = @('"' + $hostScript + '"', [string]$MaxPlayers, [string]$MaxRooms, [string]$Port, '"' + $tunnelCommand.Source + '"')
$hostProcess = Start-Process -FilePath $nodeCommand.Source -ArgumentList $arguments -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $runtime 'public-host.log') -RedirectStandardError (Join-Path $runtime 'public-host.err.log')
Set-Content -LiteralPath $pidPath -Value $hostProcess.Id
Write-Host "Public host started (PID $($hostProcess.Id)). The URL will appear in .runtime/public-host.json and .runtime/public-host.log."
Write-Host 'Keep this PC awake. Run ./Stop-Public-Fishing.ps1 to take this playtest offline.'
