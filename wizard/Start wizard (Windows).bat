@echo off
rem Asks for administrator rights (needed to write a drive), then starts the wizard.
net session >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
cd /d "%~dp0"
where py >nul 2>&1 && (py -3 wizard.py & goto :end)
where python >nul 2>&1 && (python wizard.py & goto :end)
echo Python isn't installed. Get it from https://www.python.org/downloads/ ^(tick "Add python.exe to PATH"^), then try again.
:end
pause
