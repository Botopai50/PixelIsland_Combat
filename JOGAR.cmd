@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instale o Node.js e abra este arquivo novamente.
  pause
  exit /b 1
)
node jogar.mjs
if errorlevel 1 pause
