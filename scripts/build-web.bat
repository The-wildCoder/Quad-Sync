@echo off
cd /d "%~dp0.."
call node scripts\build-web.js || exit /b 1
powershell -Command "Compress-Archive -Force -Path web-upload\* -DestinationPath quad-sync-web.zip"
echo Done. Upload the contents of quad-sync-web.zip to any web host.
pause
