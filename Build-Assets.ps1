param([string]$Blender = 'C:\Program Files\Blender Foundation\Blender 5.1\blender.exe')
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
if (-not (Test-Path -LiteralPath $Blender)) { throw "Blender was not found at $Blender. Pass -Blender with its executable path." }
New-Item -ItemType Directory -Force -Path art/blender | Out-Null
& node --input-type=module -e "import {RIVER_ROCKS} from './shared/river-rocks.js';import{writeFileSync}from'node:fs';writeFileSync('art/blender/world-input.json',JSON.stringify({rocks:RIVER_ROCKS}));"
if ($LASTEXITCODE -ne 0) { throw 'Could not export the shared collision geometry.' }
& $Blender --background --factory-startup --python-exit-code 1 --python scripts/build_blender_assets.py
if ($LASTEXITCODE -ne 0) { throw 'Blender asset generation failed.' }
& node --test test/blender-assets.test.js
if ($LASTEXITCODE -ne 0) { throw 'Asset validation failed.' }
Write-Host 'Blender models rebuilt and validated. Open /assets.html to inspect them.'
