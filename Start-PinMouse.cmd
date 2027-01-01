@echo off
title PinMouse Studio Launcher
cd /d "%~dp0"

if not exist "bin\pinmouse_engine.exe" (
  echo Native engine not built yet. Running build.ps1...
  powershell -ExecutionPolicy Bypass -File "build.ps1"
  if errorlevel 1 (
    echo Build failed. Please check the error above.
    pause
    exit /b 1
  )
)

echo Starting PinMouse Studio...
node "server.mjs" --open
