@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Muthakir - Local Server
if not exist node_modules (
  echo Installing dependencies...
  call npm install --omit=dev --no-audit --no-fund
)
echo.
echo   Starting Muthakir on http://localhost:3000
echo   Close this window to stop the server.
echo.
start "" http://localhost:3000
node server.js
pause
