@echo off
setlocal EnableExtensions DisableDelayedExpansion
echo DOMINION - Patrol - Private local play only
where.exe node.exe >nul 2>&1
if errorlevel 1 (
  echo Node.js was not found on PATH. This launcher needs a local Node.js installation.
  pause
  exit /b 1
)
if exist "%~dp0scripts\serve-patrol.mjs" (
  node.exe "%~dp0scripts\serve-patrol.mjs" --latest --port 5210 --open
) else if exist "%~dp0serve-patrol.mjs" (
  node.exe "%~dp0serve-patrol.mjs" --port 5210 --open
) else (
  echo Missing serve-patrol.mjs. Open the launcher in a complete Patrol release or the project.
  pause
  exit /b 1
)
set "result=%errorlevel%"
if not "%result%"=="0" pause
exit /b %result%
