@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 goto python
py -3 server\serve.py --port 18536
if errorlevel 1 pause
exit /b
:python
python server\serve.py --port 18536
if errorlevel 1 pause
