@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 goto python
py -3 serve.py --port 18536
if errorlevel 1 pause
exit /b
:python
python serve.py --port 18536
if errorlevel 1 pause
