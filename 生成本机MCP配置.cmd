@echo off
cd /d "%~dp0"
node launch.mjs --config
if errorlevel 1 pause
