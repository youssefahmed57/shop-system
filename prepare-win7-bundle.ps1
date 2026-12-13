# سكريبت تجهيز نسخة محمولة (Portable) متوافقة تماماً مع ويندوز 7 (32-bit و 64-bit)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "1. Building client and server (npm run build)..." -ForegroundColor Cyan
npm run build

# Node.js v13.14.0 هو آخر إصدار يدعم ويندوز 7 رسمياً بدون أي تحديثات أو ملفات DLL ناقصة
$nodeVersion = "v13.14.0"
$zipName = "node-$nodeVersion-win-x86.zip"
$url = "https://nodejs.org/dist/$nodeVersion/$zipName"
$runtimeDir = Join-Path $PSScriptRoot "runtime"
$tempZip = Join-Path $env:TEMP $zipName
$tempExtract = Join-Path $env:TEMP "node-win7-extract"

if (!(Test-Path $runtimeDir)) {
    New-Item -ItemType Directory -Path $runtimeDir | Out-Null
}

Write-Host "2. Downloading Node.js $nodeVersion (Native Win7 x86)..." -ForegroundColor Cyan
Invoke-WebRequest -Uri $url -OutFile $tempZip

if (Test-Path $tempExtract) {
    Remove-Item $tempExtract -Recurse -Force
}

Write-Host "3. Extracting node.exe into runtime\ ..." -ForegroundColor Cyan
Expand-Archive -Path $tempZip -DestinationPath $tempExtract -Force

$extractedNodeExe = Join-Path $tempExtract "node-$nodeVersion-win-x86\node.exe"
Copy-Item $extractedNodeExe (Join-Path $runtimeDir "node.exe") -Force

Remove-Item $tempZip -Force -ErrorAction SilentlyContinue
Remove-Item $tempExtract -Recurse -Force -ErrorAction SilentlyContinue

Write-Host "4. Testing runtime\node.exe with sql.js..." -ForegroundColor Cyan
& (Join-Path $runtimeDir "node.exe") -e "const init = require('./server/node_modules/sql.js'); init().then(() => console.log('SQL.JS + NODE v13 OK!')).catch(e => { console.error(e); process.exit(1); });"

Write-Host ""
Write-Host "Done! Copy the folder to Windows 7 and run start-win7.bat" -ForegroundColor Green
