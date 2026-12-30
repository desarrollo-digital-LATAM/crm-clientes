@echo off
setlocal
cd /d "%~dp0" || exit /b 1
call npm.cmd run dev:stop
if not errorlevel 1 exit /b 0
echo No se pudo confirmar el cierre. Revisa README.md.
pause
exit /b 1
