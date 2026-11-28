@echo off
REM ============================================================
REM  Uno with a Ladder - run.bat
REM  Double-click to play. It:
REM    1. Bypasses the PowerShell execution policy for this process
REM    2. Finds a suitable Python (>=3.9) with version switching
REM    3. Bootstraps pip, installs + updates requirements
REM    4. Runs env checks, then starts the local game server
REM
REM  If this window closes instantly, run it from a terminal to see
REM  the error:  cmd /k run.bat   (or open cmd here and type run.bat)
REM ============================================================
setlocal
cd /d "%~dp0"

REM ---- 0. Execution policy bypass (PowerShell companion scripts) ----
REM Required line - allows run.ps1 to execute without changing system settings:
powershell -NoProfile -ExecutionPolicy Bypass -Command "Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass" >nul 2>&1

set "PROJECT_DIR=%~dp0"
set "WANT_VER="
set "WANT_PY="
set "APP_PORT="
set "NO_BROWSER="
set "SKIP_UPDATE="
set "SKIP_CHECK="
set "EXTRA_ARGS="
set "PY="

REM ---- parse args ----
:parse_args
if "%~1"=="" goto args_done
set "A=%~1"
if "%A%"=="--no-browser" set "NO_BROWSER=1" & shift & goto parse_args
if "%A%"=="--skip-update" set "SKIP_UPDATE=1" & shift & goto parse_args
if "%A%"=="--skip-check" set "SKIP_CHECK=1" & shift & goto parse_args
echo %A% | findstr /B /C:"--python=" >nul 2>&1
if not errorlevel 1 set "WANT_PY=%A:~9%" & shift & goto parse_args
echo %A% | findstr /B /C:"--port=" >nul 2>&1
if not errorlevel 1 set "APP_PORT=%A:~7%" & shift & goto parse_args
echo %A% | findstr /R /C:"^3\.[0-9]*$" >nul 2>&1
if not errorlevel 1 set "WANT_VER=%A%" & shift & goto parse_args
set "EXTRA_ARGS=%EXTRA_ARGS% %A%"
shift
goto parse_args
:args_done

REM Env-var overrides (useful in CI / side-by-side installs)
if defined PYTHON_VERSION set "WANT_VER=%PYTHON_VERSION%"
if defined PYTHON set "WANT_PY=%PYTHON%"
if defined PORT set "APP_PORT=%PORT%"

echo.
echo  ============================================================
echo   Uno with a Ladder - environment check + launcher
echo  ============================================================
echo   Dir : %PROJECT_DIR%

REM ---- 1. Locate Python (with version switching) ----
REM 1a. Explicit --python= / %%PYTHON%% wins if it works
if defined WANT_PY (
  echo  [py] Trying explicit interpreter: %WANT_PY%
  call :probe "%WANT_PY%"
  if defined PY goto py_found
  echo  [py] WARNING: explicit interpreter failed, falling back to auto-detect.
)

REM 1b. Explicit version request, e.g. run.bat 3.11
if defined WANT_VER (
  echo  [py] Requested Python %WANT_VER%
  call :probe "py -%WANT_VER%"
  if defined PY goto py_found
  call :probe "python%WANT_VER%"
  if defined PY goto py_found
  echo  [py] WARNING: Python %WANT_VER% not found, auto-detecting newest instead.
)

REM 1c. Auto-detect newest-first (sequential probes, no loops with jumps)
call :probe "py -3.13"
if defined PY goto py_found
call :probe "py -3.12"
if defined PY goto py_found
call :probe "py -3.11"
if defined PY goto py_found
call :probe "py -3.10"
if defined PY goto py_found
call :probe "py -3.9"
if defined PY goto py_found
call :probe "py -3"
if defined PY goto py_found
call :probe "python"
if defined PY goto py_found
call :probe "python3"
if defined PY goto py_found
call :probe "python3.13"
if defined PY goto py_found
call :probe "python3.12"
if defined PY goto py_found
call :probe "python3.11"
if defined PY goto py_found
call :probe "python3.10"
if defined PY goto py_found
call :probe "python3.9"
if defined PY goto py_found

echo.
echo  [ERROR] No working Python 3.9+ found.
echo          Install Python 3.9+ from https://www.python.org/downloads/
echo          (tick "Add python.exe to PATH" and "py launcher"), then re-run run.bat
echo          Or pass one explicitly:  run.bat --python="C:\Python311\python.exe"
echo          Tip: open a terminal here and run  cmd /k run.bat  to see details.
pause
exit /b 1

:py_found
echo  [py] Using: %PY%
%PY% -c "import sys; print('  [py] Version:', sys.version.replace(chr(10), ' '))"
%PY% -c "import sys; raise SystemExit(0 if sys.version_info>=(3,9) else 1)" >nul 2>&1
if errorlevel 1 (
  echo  [ERROR] Python 3.9+ is required. Selected interpreter is too old.
  %PY% --version
  echo          Run with a newer one, e.g.:  run.bat 3.11
  pause
  exit /b 1
)

REM ---- 2. pip bootstrap + install/update dependencies ----
echo.
echo  [pip] Checking pip...
%PY% -m pip --version >nul 2>&1
if errorlevel 1 (
  echo  [pip] pip missing - bootstrapping with ensurepip...
  %PY% -m ensurepip --upgrade
  if errorlevel 1 (
    echo  [ERROR] Could not bootstrap pip. Reinstall Python with pip enabled.
    pause
    exit /b 1
  )
)

if defined SKIP_UPDATE (
  echo  [pip] --skip-update : leaving installed packages untouched.
) else (
  echo  [pip] Upgrading pip / setuptools / wheel...
  %PY% -m pip install --upgrade pip setuptools wheel
  if errorlevel 1 echo  [pip] WARNING: pip self-upgrade failed, continuing anyway.
  if exist requirements.txt (
    echo  [pip] Installing requirements.txt ...
    %PY% -m pip install -r requirements.txt
    if errorlevel 1 (
      echo  [ERROR] pip install -r requirements.txt failed. See errors above.
      pause
      exit /b 1
    )
    echo  [pip] Updating packages to latest allowed versions...
    %PY% -m pip install --upgrade -r requirements.txt
    if errorlevel 1 echo  [pip] WARNING: some packages could not be updated; continuing.
  ) else (
    echo  [pip] No requirements.txt - nothing to install.
  )
)

REM ---- 3. Environment check ----
if defined SKIP_CHECK (
  echo  [check] --skip-check : bypassed.
) else (
  echo.
  echo  [check] Running tools\check.py ...
  if not exist tools\check.py (
    echo  [ERROR] tools\check.py not found. Did you unzip the whole folder?
    echo          run.bat must sit next to index.html, tools\, source\.
    pause
    exit /b 1
  )
  %PY% tools\check.py
  if errorlevel 1 (
    echo.
    echo  [check] Environment check FAILED - fix the messages above, then re-run.
    pause
    exit /b 1
  )
)

REM ---- 4. Launch the game server ----
echo.
echo  [run] Starting local server (Ctrl+C to stop)...
if not exist tools\serve.py (
  echo  [ERROR] tools\serve.py not found. Did you unzip the whole folder?
  pause
  exit /b 1
)
set "SERVE_ARGS="
if defined APP_PORT set "SERVE_ARGS=--port %APP_PORT%"
if defined NO_BROWSER set "SERVE_ARGS=%SERVE_ARGS% --no-browser"
if defined EXTRA_ARGS set "SERVE_ARGS=%SERVE_ARGS%%EXTRA_ARGS%"

%PY% tools\serve.py %SERVE_ARGS%
set "RC=%ERRORLEVEL%"
echo.
echo  [run] Server stopped (exit code %RC%).
pause
exit /b %RC%

REM ============ helper: test one candidate interpreter ============
REM Usage: call :probe "py -3.11"   (quotes required if the command has a space)
REM Sets PY=... on success (Python runs AND version >= 3.9), else leaves PY alone.
:probe
set "CAND=%~1"
if "%CAND%"=="" exit /b 0
if defined PY exit /b 0
%CAND% -c "import sys; raise SystemExit(0 if sys.version_info>=(3,9) else 1)" >nul 2>&1
if errorlevel 1 exit /b 0
set "PY=%CAND%"
exit /b 0
