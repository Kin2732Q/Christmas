@echo off
chcp 65001 >nul
title Snow Valley LAN Server
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo [X] Node.js not found. Install Node.js from https://nodejs.org/ and run this file again.
  echo.
  pause
  exit /b 1
)
node "%~dp0lan-server.mjs" %*
echo.
echo Server stopped.
pause
