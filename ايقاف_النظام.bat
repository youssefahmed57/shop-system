@echo off
title Shop System - Stop
cd /d "%~dp0"

set NODE_SKIP_PLATFORM_CHECK=1
set OPENSSL_CONF=

set "NODE_EXE="
if exist "%~dp0node.exe" set "NODE_EXE=%~dp0node.exe"
if not defined NODE_EXE if exist "%~dp0bin\runtime\node.exe" set "NODE_EXE=%~dp0bin\runtime\node.exe"
if not defined NODE_EXE if exist "%~dp0bin\node.exe" set "NODE_EXE=%~dp0bin\node.exe"

if not defined NODE_EXE (
    echo [ERROR] node.exe was not found in: %~dp0
    pause
    exit /b 1
)

"%NODE_EXE%" bin\stop.js
pause
