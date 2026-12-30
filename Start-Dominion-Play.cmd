@echo off
setlocal EnableExtensions DisableDelayedExpansion
rem Current selected DOMINION play release; legacy 5198 is npm run preview:legacy.
call "%~dp0Play-Iron-Covenant.cmd" %*
exit /b %errorlevel%
