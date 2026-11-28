@echo off
rem Opens Somatotipo Heath-Carter on Windows: starts the local server and opens the browser.
cd /d "%~dp0.."
set PY=py
where py >nul 2>nul || set PY=python
start "Somatotipo (servidor local)" /min %PY% tools\serve.py 8765
timeout /t 2 /nobreak >nul
start "" http://127.0.0.1:8765/
