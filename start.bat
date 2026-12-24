@echo off
setlocal EnableExtensions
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

rem --- 1. Check if the project is already running -------------------------
set "API_UP=0"
set "CLIENT_UP=0"
where curl >nul 2>nul
if not errorlevel 1 (
  for /f %%s in ('curl -s -m 2 -o nul -w "%%{http_code}" http://127.0.0.1:5000/api/health') do set "API_UP=%%s"
  for /f %%s in ('curl -s -m 2 -o nul -w "%%{http_code}" http://127.0.0.1:5173/') do set "CLIENT_UP=%%s"
)

if "%API_UP%"=="200" if "%CLIENT_UP%"=="200" (
  echo The project is ALREADY RUNNING.
  echo   Client: http://localhost:5173
  echo   API:    http://127.0.0.1:5000
  echo.
  echo Open http://localhost:5173 in your browser.
  echo To stop the project, go to the first server window and press Ctrl+C.
  echo.
  pause
  exit /b 0
)

rem --- 2. Stop leftover servers that still hold port 5000 or 5173 ---------
set "STOPPED=0"
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /R /C:":5000 .*LISTENING" /C:":5173 .*LISTENING"') do (
  taskkill /F /T /PID %%p >nul 2>nul
  if not errorlevel 1 set "STOPPED=1"
)
if "%STOPPED%"=="1" (
  echo Stopped an old server process that was using port 5000 or 5173.
  timeout /t 2 /nobreak >nul
)

rem --- 3. Install dependencies if needed ----------------------------------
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

rem --- 4. Check the server environment file -------------------------------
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

rem --- 5. Start API and client together -----------------------------------
echo [3/3] Starting the API on http://127.0.0.1:5000 and the client on http://localhost:5173
echo       Press Ctrl+C to stop both servers.
echo.
call npm run dev

echo.
echo Servers stopped.
pause
endlocal
