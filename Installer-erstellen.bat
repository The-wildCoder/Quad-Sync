@echo off
rem Builds the Windows installer. Admin rights avoid a "symbolic link" error of the build tool.
net session >nul 2>&1 || (powershell -Command "Start-Process -FilePath '%~f0' -Verb RunAs" & exit /b)
cd /d "%~dp0"
set "PATH=%PATH%;%ProgramFiles%\nodejs"
where npm >nul 2>&1 || winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
where npm >nul 2>&1 || (echo Bitte Node.js LTS von https://nodejs.org installieren und erneut starten. & pause & exit /b 1)
call npm install || goto fail
call npm run dist || goto fail
explorer dist
echo Fertig. Der Installer ist "Quad Sync Setup" im Ordner dist.
pause
exit /b 0
:fail
echo FEHLER. Bitte einen Screenshot von diesem Fenster schicken.
pause
exit /b 1
