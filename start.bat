@echo off
setlocal
title Employee Management System - Dev
cd /d "%~dp0"

echo ============================================================
echo  Employee Management System - starting the full project
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js was not found. Install Node.js 20.19 or newer and try again.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [1/3] Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo [ERROR] npm install failed. See the messages above.
    echo.
    pause
    exit /b 1
  )
) else (
  echo [1/3] Dependencies already installed.
)

if not exist "server\.env" (
  echo [2/3] server\.env was not found. Creating it from server\.env.example...
  copy "server\.env.example" "server\.env" >nul
  echo.
  echo [ACTION NEEDED] Open server\.env and set MONGODB_URI and JWT_SECRET.
  echo For a local database run "npm run dev:db" in another terminal window.
  echo Then run this file again.
  echo.
  pause
  exit /b 1
) else (
  echo [2/3] Found server\.env
)

echo [3/3] Starting the API on http://127.0.0.1:5000 and the client on http://localhost:5173
echo       Press Ctrl+C to stop both servers.
echo.
call npm run dev

echo.
echo Servers stopped.
pause
endlocal
