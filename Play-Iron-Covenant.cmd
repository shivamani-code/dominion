@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "launch=%~dp0artifacts\Patrol-20261227T043858673Z-48d09ce16486\Start-DOMINION.cmd"
if not exist "%launch%" (
  echo DOMINION - The Iron Covenant needs its matching artifacts folder.
  echo Keep this launcher in the Doom Sandbox project.
  exit /b 1
)
if /i "%~1"=="--check" (
  where.exe node.exe >nul 2>&1
  if errorlevel 1 exit /b 1
  echo DOMINION - The Iron Covenant is installed. Local port 5210.
  exit /b 0
)
call "%launch%"
exit /b %errorlevel%
