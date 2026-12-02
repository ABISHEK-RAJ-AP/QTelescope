@echo off
REM Double-click wrapper (no PowerShell execution-policy prompt).
setlocal
cd /d "%~dp0.."
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0Start-QTeleScope.ps1"
endlocal