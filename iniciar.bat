@echo off
REM Mantém o agente rodando: se ele cair, reabre em 30s.
cd /d "%~dp0"
if not exist dados mkdir dados
:loop
node src\index.js >> dados\log.txt 2>&1
if %errorlevel%==3 exit /b 0
REM espera ~30s (o "timeout" do Windows trava quando a janela está escondida)
ping -n 31 127.0.0.1 >nul
goto loop
