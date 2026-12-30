@echo off
setlocal
cd /d "%~dp0"
echo.
echo DOMINION - Town10HD V6 browser destruction sandbox
echo Recommended 1080p Medium: http://127.0.0.1:5197/?map=town10^&quality=medium^&physics=cpu
echo Low for multitasking: http://127.0.0.1:5197/?map=town10^&quality=low^&physics=cpu
echo High optional: http://127.0.0.1:5197/?map=town10^&quality=high^&physics=cpu
echo Preserved Town10 V5: http://127.0.0.1:5197/?map=town10^&townVersion=5^&quality=low^&physics=cpu
echo Legacy Bistro: http://127.0.0.1:5197/?map=bistro^&quality=low^&physics=cpu
echo Keep this window open while playing. Ctrl+C stops it.
echo.
if not exist node_modules call npm install
call npm run dev
pause
