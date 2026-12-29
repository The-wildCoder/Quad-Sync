@echo off
cd /d "%~dp0"
if not exist web-upload mkdir web-upload
copy /y "index.html" web-upload >nul
copy /y "web.js" web-upload >nul
copy /y "core.js" web-upload >nul
copy /y "motion.js" web-upload >nul
copy /y "edit.js" web-upload >nul
copy /y "timeline.js" web-upload >nul
copy /y "menu.js" web-upload >nul
copy /y "finder.js" web-upload >nul
copy /y "sync.js" web-upload >nul
copy /y "sponsor.js" web-upload >nul
copy /y "sponsor-ui.js" web-upload >nul
copy /y "music.js" web-upload >nul
copy /y "info.js" web-upload >nul
copy /y "presets.js" web-upload >nul
copy /y "layout-menu.js" web-upload >nul
copy /y "layout-editor.js" web-upload >nul
copy /y "editor.js" web-upload >nul
copy /y "settings.js" web-upload >nul
copy /y "projects.js" web-upload >nul
copy /y "i18n.js" web-upload >nul
copy /y "manifest.webmanifest" web-upload >nul
copy /y "icon.png" web-upload >nul
copy /y "icon-192.png" web-upload >nul
copy /y "icon.ico" web-upload >nul
copy /y "LICENSE" web-upload >nul
powershell -Command "Compress-Archive -Force -Path web-upload\* -DestinationPath quad-sync-web.zip"
echo Done. Upload the contents of quad-sync-web.zip to any web host.
pause
