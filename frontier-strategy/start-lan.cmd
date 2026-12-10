@echo off
node "%~dp0lan-server.cjs" 0.0.0.0 3080
if errorlevel 1 pause
