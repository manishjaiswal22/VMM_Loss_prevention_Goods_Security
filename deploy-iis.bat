@echo off
setlocal
cd /d "%~dp0"
echo ======================================================
echo  IIS Deployment Launcher - Loss Prevention App
echo ======================================================

net session >nul 2>&1
if %errorlevel% == 0 (
    echo Running with Administrator privileges...
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy-iis.ps1"
) else (
    echo Requesting Administrator privileges...
    powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "Start-Process powershell.exe -ArgumentList '-NoProfile -ExecutionPolicy Bypass -File \"\"%~dp0deploy-iis.ps1\"\"' -Verb RunAs"
)
