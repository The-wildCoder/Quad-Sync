@echo off
rem Builds the Windows installer. Admin rights avoid a "symbolic link" error of the build tool.
net session >nul 2>&1 || (powershell -Command "Start-Process -FilePath '%~f0' -Verb RunAs" & exit /b)
cd /d "%~dp0.."
set "PATH=%PATH%;%ProgramFiles%\nodejs"
where npm >nul 2>&1 || winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
where npm >nul 2>&1 || (echo Please install Node.js LTS from https://nodejs.org and start again. & pause & exit /b 1)
call npm install || goto fail
call npm run dist || goto fail
explorer dist
echo Done. The installer is "Quad Sync Setup" in the dist folder.
pause
exit /b 0
:fail
echo FAILED. Please add a screenshot of this window to your GitHub issue.
pause
exit /b 1
