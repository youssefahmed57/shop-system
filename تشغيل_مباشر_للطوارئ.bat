@echo off
title Shop Direct Start (Emergency)
cd /d "%~dp0"

set NODE_SKIP_PLATFORM_CHECK=1
set OPENSSL_CONF=

cls
echo ========================================================
echo        Shop Management System - Direct Start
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

if not exist "%~dp0server\dist\index.js" (
    echo [ERROR] server\dist\index.js not found!
    pause
    exit /b 1
)

echo Starting server directly on http://localhost:3001
echo.
echo Open your browser and go to: http://localhost:3001
echo.
echo Leave this window open while using the application.
echo ========================================================
echo.

start "" "http://localhost:3001"
"%NODE_EXE%" server\dist\index.js

echo.
echo Server stopped.
pause
