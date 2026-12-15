@echo off
chcp 65001 >nul
title Orpheus - Jianpu Sight-Singing Studio
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
    echo [Error] Node.js not found. Please install Node.js from https://nodejs.org/
    pause
    exit /b 1
)

node scripts\launch.mjs %*
if errorlevel 1 (
    echo.
    echo [Error] Orpheus failed to start. See error details above.
    pause
    exit /b 1
)
