@echo off
cd /d "%~dp0"
echo Installing dependencies if needed...
call npm install
echo Starting Task Widget...
npx electron .
pause
