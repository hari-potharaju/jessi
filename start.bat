@echo off
echo Starting Jessi...
echo.

start "Jessi Backend" cmd /k "cd /d %~dp0backend && venv\Scripts\uvicorn main:app --reload --port 8000"
timeout /t 2 /nobreak > nul
start "Jessi Frontend" cmd /k "cd /d %~dp0frontend && npm run dev"

echo.
echo Backend: http://localhost:8000
echo Frontend: http://localhost:5173
echo API Docs: http://localhost:8000/docs
