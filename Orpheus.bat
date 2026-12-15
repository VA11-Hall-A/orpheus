@echo off
chcp 65001 >nul
title Orpheus - Jianpu Sight-Singing Studio
cd /d "%~dp0"

set "POWERSHELL_EXE=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
if not exist "%POWERSHELL_EXE%" (
    echo [Error] Windows PowerShell not found. Please use Windows 10/11 or enable Windows PowerShell.
    pause
    exit /b 1
)

"%POWERSHELL_EXE%" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\launch.ps1" %*
if errorlevel 1 (
    echo.
    echo [Error] Orpheus failed to start. See error details above.
    pause
    exit /b 1
)
