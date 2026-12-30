@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist "scripts\crm-local.ps1" (
  echo Extrae el ZIP completo antes de abrir el CRM.
  goto error
)
where npm.cmd >nul 2>&1
if errorlevel 1 (
  echo Instala Node.js 24 LTS con npm desde https://nodejs.org/ y vuelve a abrir este archivo.
  goto error
)
echo Iniciando CRM y Captacion. La primera vez requiere Internet y puede tardar varios minutos.
call npm.cmd run dev
if errorlevel 1 goto error
start "" "http://127.0.0.1:45430/captacion"
exit /b 0
:error
echo Revisa los requisitos y soluciones en README.md.
pause
exit /b 1
