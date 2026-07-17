@echo off

cd /d "%~dp0"

echo.
echo =========================================
echo Team Rotation Manager - Administrador
echo =========================================
echo.

echo Actualizando reportes de viernes...
node scripts\update-reports.js

if errorlevel 1 (
  echo.
  echo Ocurrio un error actualizando los reportes.
  pause
  exit /b 1
)

echo.
echo Iniciando servidor local...
echo.

node scripts\serve.js

pause