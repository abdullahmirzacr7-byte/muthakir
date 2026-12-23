@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo   Updating Muthakir from GitHub...
echo.
npm run update
echo.
pause
