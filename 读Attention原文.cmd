@echo off
cd /d "%~dp0"
where node >nul 2>&1 || (echo Please install Node.js 22 or later. & pause & exit /b 1)
node launch.mjs --attention
if errorlevel 1 pause

