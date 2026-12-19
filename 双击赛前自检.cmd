@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>&1 || (echo Please install Node.js 22 or later. & pause & exit /b 1)
node preflight.mjs
set RESULT=%errorlevel%
pause
exit /b %RESULT%
