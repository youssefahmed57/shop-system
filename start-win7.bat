@echo off
title Shop Management System
cd /d "%~dp0"

set "NODE_SKIP_PLATFORM_CHECK=1"
set "NODE_EXE="

echo ==========================================
echo   Shop Management System - Starting...
echo ==========================================
echo.

if exist "%~dp0runtime\node.exe" (
    set "NODE_EXE=%~dp0runtime\node.exe"
) else (
    where node >nul 2>nul
    if %errorlevel% equ 0 set "NODE_EXE=node"
)

if "%NODE_EXE%"=="" (
    echo [ERROR] Node.js not found!
    echo Please make sure runtime\node.exe exists in this folder.
    echo.
    pause
    exit /b 1
)

echo [1/3] Checking Node.js runtime...
"%NODE_EXE%" -v
if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Node.js failed to run on this Windows version.
    echo Exit code: %errorlevel%
    echo.
    pause
    exit /b 1
)

if not exist "server\dist\index.js" (
    echo [ERROR] server\dist\index.js is missing!
    pause
    exit /b 1
)

if not exist "client\dist\index.html" (
    echo [ERROR] client\dist\index.html is missing!
    pause
    exit /b 1
)

echo [2/3] Opening browser...
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
    start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" "http://localhost:3001"
) else if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" (
    start "" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" "http://localhost:3001"
) else if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" (
    start "" "%LocalAppData%\Google\Chrome\Application\chrome.exe" "http://localhost:3001"
) else if exist "%ProgramFiles%\Mozilla Firefox\firefox.exe" (
    start "" "%ProgramFiles%\Mozilla Firefox\firefox.exe" "http://localhost:3001"
) else if exist "%ProgramFiles(x86)%\Mozilla Firefox\firefox.exe" (
    start "" "%ProgramFiles(x86)%\Mozilla Firefox\firefox.exe" "http://localhost:3001"
) else (
    start "" "http://localhost:3001"
)

echo [3/3] Starting server on http://localhost:3001 ...
echo Keep this window open while using the system.
echo.
"%NODE_EXE%" "server\dist\index.js"

echo.
echo [STOPPED] Server exited with code %errorlevel%.
pause
