@echo off
title Shop First Time Setup
cd /d "%~dp0"

set NODE_SKIP_PLATFORM_CHECK=1
set OPENSSL_CONF=

cls
echo ========================================================
echo        Shop Management System - First Time Setup
echo ========================================================
echo.

set "NODE_EXE="
if exist "%~dp0node.exe" set "NODE_EXE=%~dp0node.exe"
if not defined NODE_EXE if exist "%~dp0bin\runtime\node.exe" set "NODE_EXE=%~dp0bin\runtime\node.exe"
if not defined NODE_EXE if exist "%~dp0bin\node.exe" set "NODE_EXE=%~dp0bin\node.exe"

if not defined NODE_EXE (
    echo [ERROR] node.exe was not found in: %~dp0
    echo Please make sure node.exe is in the folder!
    pause
    exit /b 1
)

echo [1/2] Running setup...
"%NODE_EXE%" bin\setup.js

if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Setup encountered an issue.
    pause
    exit /b 1
)

echo.
echo [2/2] Setup complete! Launching application...
echo.

"%NODE_EXE%" bin\launch.js

if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Application stopped.
    pause
)
