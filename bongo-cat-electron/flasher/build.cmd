@echo off
rem Packs cat_flasher.py into a program of its own: build\cat-update\flasher\cat-flasher.exe
rem Needs Python with pyinstaller and esptool; give its python.exe as the first argument, or have it on the PATH.
setlocal
set PY=%~1
if "%PY%"=="" set PY=python
cd /d "%~dp0"
rem First the flasher is tried on a pretend cat; a flasher that fails there is not packed
"%PY%" -m unittest test_cat_flasher
if errorlevel 1 exit /b 1
"%PY%" -m PyInstaller --noconfirm --clean --onedir --console --name cat-flasher --collect-data esptool ^
  --distpath "..\build\cat-update" --workpath "%TEMP%\cat-flasher-work" --specpath "%TEMP%\cat-flasher-work" cat_flasher.py
if errorlevel 1 exit /b 1
if exist "..\build\cat-update\flasher" rmdir /s /q "..\build\cat-update\flasher"
ren "..\build\cat-update\cat-flasher" flasher
