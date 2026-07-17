@echo off

cd /d "%~dp0"

echo.
echo =========================================
echo Team Rotation Manager - GitHub Sync
echo =========================================
echo.

node scripts\update-reports.js --git

echo.
pause