@echo off
setlocal EnableExtensions
chcp 65001 >nul
title Factorio Knowledge Assistant

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"
cd /d "%ROOT%"

:: Keep all caches and temp files inside the project folder (avoids filling drive C:)
if not exist "%ROOT%\.build-cache\tmp" mkdir "%ROOT%\.build-cache\tmp"
if not exist "%ROOT%\.build-cache\npm" mkdir "%ROOT%\.build-cache\npm"
set "TEMP=%ROOT%\.build-cache\tmp"
set "TMP=%ROOT%\.build-cache\tmp"
set "npm_config_cache=%ROOT%\.build-cache\npm"
set "FKA_PORT=47821"
set "FKA_URL=http://127.0.0.1:%FKA_PORT%"

echo ========================================================
echo   Factorio Knowledge Assistant - Auto Launcher
echo ========================================================
echo.

:: 1. Verify Node.js
where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js not found. Install Node.js 22+ and try again.
    pause
    exit /b 1
)

:: 2. Install dependencies if missing
if not exist "%ROOT%\node_modules" (
    echo [1/4] Installing dependencies...
    call npm install --no-audit --no-fund
    if errorlevel 1 (
        echo [ERROR] Failed to install npm dependencies.
        pause
        exit /b 1
    )
)

:: 3. Extract real Factorio data if seed JSON is missing
if not exist "%ROOT%\data\vanilla-seed.json" (
    echo [2/4] Extracting Factorio data and icons...
    node "%ROOT%\scripts\extract-factorio-data.mjs"
    if errorlevel 1 (
        echo [ERROR] Failed to extract Factorio data.
        pause
        exit /b 1
    )
)

:: 4. Seed SQLite + FTS5 database if missing
if not exist "%ROOT%\data\fka.sqlite" (
    echo [3/4] Building SQLite FTS5 knowledge base...
    node "%ROOT%\server\seed-cli.mjs"
    if errorlevel 1 (
        echo [ERROR] Failed to initialize SQLite database.
        pause
        exit /b 1
    )
)

:: 5. Build frontend UI if missing
if not exist "%ROOT%\dist\index.html" (
    echo [4/4] Building frontend interface...
    call npm run build
    if errorlevel 1 (
        echo [ERROR] Frontend build failed.
        pause
        exit /b 1
    )
)

:: 6. Check if already running on port 47821
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -Uri '%FKA_URL%/api/integrity' -UseBasicParsing -TimeoutSec 1; exit 0 } catch { exit 1 }" >nul 2>&1
if not errorlevel 1 (
    echo [OK] Server is already running at %FKA_URL%
    goto :open_ui
)

:: 7. Start local SQLite FTS5 server in background window (inherits cwd, TEMP, TMP, FKA_PORT)
echo [OK] Starting Factorio Knowledge Assistant server...
start "FKA Server" /min node server\index.mjs

:: Wait up to 15 seconds for the server to become ready
echo [...] Waiting for server to be ready...
set "READY=0"
for /l %%i in (1,1,30) do (
    powershell -NoProfile -Command "try { Invoke-WebRequest -Uri '%FKA_URL%/api/integrity' -UseBasicParsing -TimeoutSec 1 | Out-Null; exit 0 } catch { exit 1 }" >nul 2>&1
    if not errorlevel 1 (
        set "READY=1"
        goto :server_ready
    )
    powershell -NoProfile -Command "Start-Sleep -Milliseconds 400" >nul
)

:server_ready
if "%READY%"=="0" (
    echo [WARN] Server did not respond in time. Check the "FKA Server" window.
)

:open_ui
:: Open as a standalone desktop-style app window (Edge/Chrome), or default browser as fallback
echo [OK] Opening %FKA_URL% ...
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
    start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app=%FKA_URL% --window-size=1440,900
    goto :done
)
if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
    start "" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" --app=%FKA_URL% --window-size=1440,900
    goto :done
)
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
    start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app=%FKA_URL% --window-size=1440,900
    goto :done
)
start "" %FKA_URL%

:done
echo.
echo Factorio Knowledge Assistant is running!
echo URL: %FKA_URL%
echo (To stop the server, close the minimized "FKA Server" window.)
exit /b 0
