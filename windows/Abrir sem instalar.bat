@echo off
rem Abre o AutoEQ Meter direto desta pasta, sem instalar
start "" /min powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0servidor.ps1"
