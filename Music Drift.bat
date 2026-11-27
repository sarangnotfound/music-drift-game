@echo off
setlocal
title Music Drift
cd /d "%~dp0"

rem ============================================================
rem  Music Drift launcher - double-click to play.
rem  Starts the local game server (needed for YouTube links,
rem  lyrics and album art) and opens the game in its own window.
rem ============================================================

set "URL=http://localhost:8765"
rem curl.exe ships with Windows 10/11; 127.0.0.1 avoids slow IPv6/proxy lookups
set "PING=curl.exe -s -f -m 2 -o nul http://127.0.0.1:8765/api/ping"

rem ---- already running? reuse it if it is this version, otherwise replace it ----
set "SERVER_V=7"
%PING% >nul 2>nul
if not errorlevel 1 (
  curl.exe -s -m 2 http://127.0.0.1:8765/api/ping | findstr /c:"\"v\": %SERVER_V%" >nul && goto open
  echo Updating the game server...
  curl.exe -s -m 2 -o nul http://127.0.0.1:8765/api/quit
  ping -n 3 127.0.0.1 >nul
)

rem ---- find Python 3 ----
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY goto nopython

rem ---- YouTube support: install once, then keep it fresh weekly (YouTube changes often) ----
%PY% -c "import yt_dlp" >nul 2>nul
if errorlevel 1 (
  echo Setting up YouTube support - one-time install...
  %PY% -m pip install --quiet --upgrade yt-dlp
)
%PY% -c "import os,time,sys;p='cache/.ytdlp_updated';sys.exit(0 if os.path.exists(p) and time.time()-os.path.getmtime(p)<7*86400 else 1)" >nul 2>nul
if errorlevel 1 (
  echo Updating YouTube support...
  %PY% -m pip install --quiet --upgrade yt-dlp >nul 2>nul
  if not exist cache mkdir cache
  type nul > cache\.ytdlp_updated
)

rem ---- start the server hidden (no window to close by accident).
rem      It stops by itself ~15 minutes after the game window is closed. ----
echo Starting Music Drift...
set "PYW="
if "%PY%"=="py -3" where pyw >nul 2>nul && set "PYW=pyw -3"
if not defined PYW where pythonw >nul 2>nul && set "PYW=pythonw"
if defined PYW (
  start "" %PYW% server.py --no-browser --idle-exit 15
) else (
  start "Music Drift server" /min %PY% server.py --no-browser --idle-exit 15
)

rem ---- wait until it answers (up to ~20 s) ----
for /l %%i in (1,1,25) do (
  %PING% >nul 2>nul && goto open
  ping -n 2 127.0.0.1 >nul
)
echo The server did not start. See cache\server.log for details.
pause
exit /b 1

:open
rem ---- open as a game window: Chrome or Edge app mode, else default browser ----
set "CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME%" set "CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe"
set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"

if exist "%CHROME%" (
  start "" "%CHROME%" --app=%URL% --start-maximized
  exit /b 0
)
if exist "%EDGE%" (
  start "" "%EDGE%" --app=%URL% --start-maximized
  exit /b 0
)
start "" %URL%
exit /b 0

:nopython
echo.
echo  Music Drift needs Python 3 to run its local server.
echo  Opening the download page - install it, tick "Add python.exe to PATH",
echo  then double-click "Music Drift.bat" again.
echo.
start "" https://www.python.org/downloads/
pause
exit /b 1
