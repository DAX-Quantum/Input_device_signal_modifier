$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$gcc = "C:\msys64\ucrt64\bin\gcc.exe"
if (-not (Test-Path $gcc)) {
  $found = Get-Command gcc -ErrorAction SilentlyContinue
  if ($found) { $gcc = $found.Source } else { throw "gcc not found. Install MSYS2 UCRT64 gcc." }
}

$binDir = Join-Path $root "bin"
New-Item -ItemType Directory -Force -Path $binDir | Out-Null

$src = Join-Path $root "engine\pinmouse_engine.c"
$out = Join-Path $binDir "pinmouse_engine.exe"

Write-Host "Compiling PinMouse native engine..." -ForegroundColor Cyan
& $gcc -O2 -Wall -Wextra -Wno-unused-parameter -static -o $out $src `
  -luser32 -lgdi32 -lshell32 -lcfgmgr32 -ladvapi32 -lkernel32

if ($LASTEXITCODE -ne 0) {
  throw "Compilation failed with exit code $LASTEXITCODE"
}

$sizeKB = [Math]::Round((Get-Item $out).Length / 1KB, 1)
Write-Host "Built $out ($sizeKB KB)" -ForegroundColor Green
