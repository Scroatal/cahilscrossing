$ErrorActionPreference = 'Stop'
$pidPath = Join-Path $PSScriptRoot '.runtime/public-host.pid'
if (-not (Test-Path -LiteralPath $pidPath)) { Write-Host 'No public game host recorded.'; exit 0 }
$recordedPid = [int](Get-Content -LiteralPath $pidPath -Raw)
$recordedProcess = Get-CimInstance Win32_Process -Filter "ProcessId = $recordedPid"
$hostScript = Join-Path $PSScriptRoot 'scripts\public-playtest.js'
if (-not $recordedProcess) { Write-Host 'The public game host is already stopped.'; exit 0 }
if ($recordedProcess.Name -ne 'node.exe' -or -not $recordedProcess.CommandLine.Contains($hostScript)) { throw 'Recorded process does not match this project. No process was stopped.' }
& taskkill.exe /PID $recordedPid /T /F
if ($LASTEXITCODE -ne 0) { throw 'Windows could not stop the recorded public host.' }
Write-Host 'Public game and its temporary tunnel stopped.'
