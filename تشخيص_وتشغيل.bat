@echo off
title Shop System - Diagnostic and Launcher
cd /d "%~dp0"
color 0E

cls
echo ========================================================
echo        Shop Management System - Diagnostic
echo ========================================================
echo Current Folder: %~dp0
echo.

set "MISSING=0"

echo Checking required files...
echo.

if exist "%~dp0node.exe" (
    echo [OK] node.exe found in root.
) else if exist "%~dp0bin\runtime\node.exe" (
    echo [OK] node.exe found in bin\runtime.
) else (
    echo [FAIL] node.exe is MISSING!
    set "MISSING=1"
)

if exist "%~dp0server\dist\index.js" (
    echo [OK] Server build files found.
) else (
    echo [FAIL] Server build files missing in server\dist\
    set "MISSING=1"
)

if exist "%~dp0client\dist\index.html" (
    echo [OK] Client build files found.
) else (
    echo [FAIL] Client build files missing in client\dist\
    set "MISSING=1"
)

if exist "%~dp0bin\launch.js" (
    echo [OK] bin\launch.js found.
) else (
    echo [FAIL] bin\launch.js missing.
    set "MISSING=1"
)

echo.
echo ========================================================

if "%MISSING%"=="1" (
    color 0C
    echo.
    echo [ERROR] Some critical files are missing!
    echo.
    echo Current folder contents:
    dir /b "%~dp0"
    echo.
    echo Please make sure you copied the ENTIRE 'omer' folder
    echo including node.exe (approx 60MB).
    echo.
    pause
    exit /b 1
)

color 0A
echo [SUCCESS] All files are present!
echo.
echo Starting application now...
echo.

set "NODE_EXE="
if exist "%~dp0node.exe" set "NODE_EXE=%~dp0node.exe"
if not defined NODE_EXE set "NODE_EXE=%~dp0bin\runtime\node.exe"

set NODE_SKIP_PLATFORM_CHECK=1
set OPENSSL_CONF=

"%NODE_EXE%" bin\launch.js

if %errorlevel% neq 0 (
    echo.
    echo Application stopped.
    pause
)
