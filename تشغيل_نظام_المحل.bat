@echo off
title Shop Management System
cd /d "%~dp0"

set NODE_SKIP_PLATFORM_CHECK=1
set OPENSSL_CONF=

cls
echo ========================================================
echo        Shop Management System - Starting...
echo ========================================================
echo.

set "NODE_EXE="
if exist "%~dp0node.exe" set "NODE_EXE=%~dp0node.exe"
if not defined NODE_EXE if exist "%~dp0bin\runtime\node.exe" set "NODE_EXE=%~dp0bin\runtime\node.exe"
if not defined NODE_EXE if exist "%~dp0bin\node.exe" set "NODE_EXE=%~dp0bin\node.exe"

if not defined NODE_EXE (
    echo [ERROR] node.exe is MISSING in: %~dp0
    echo Please make sure node.exe is in the folder!
    echo.
    dir /b "%~dp0"
    echo.
    pause
    exit /b 1
)

if not exist "%~dp0server\dist\index.js" (
    echo [ERROR] Server files missing in: %~dp0server\dist\
    echo.
    pause
    exit /b 1
)

echo [1/2] node.exe found: %NODE_EXE%
echo [2/2] Starting application...
echo.
echo The browser will open automatically at http://localhost:3001
echo Leave this window open while working.
echo ========================================================
echo.

"%NODE_EXE%" bin\launch.js

if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Application stopped or encountered an issue.
    echo You can open your browser manually at: http://localhost:3001
    pause
)
