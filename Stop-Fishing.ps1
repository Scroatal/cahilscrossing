$ErrorActionPreference = 'Stop'
$taskPidPath = Join-Path $PSScriptRoot '.runtime/dev.pid'
if (-not (Test-Path -LiteralPath $taskPidPath)) { Write-Host 'No background host recorded. For a terminal launch, use Ctrl+C in that terminal.'; exit 0 }
$taskPid = [int](Get-Content -LiteralPath $taskPidPath -Raw)
$taskHost = Get-CimInstance Win32_Process -Filter "ProcessId = $taskPid"
$taskScript = Join-Path $PSScriptRoot 'scripts\dev.js'
if (-not $taskHost) { Write-Host 'The recorded background host is already stopped.'; exit 0 }
if ($taskHost.Name -ne 'node.exe' -or -not $taskHost.CommandLine.Contains($taskScript)) { throw 'Recorded process does not match this project. No process was stopped.' }
& taskkill.exe /PID $taskPid /T /F
if ($LASTEXITCODE -ne 0) { throw 'Windows could not stop the recorded game host.' }
Write-Host 'Cahills Crossing background host stopped.'
