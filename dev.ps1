# Lance CaddieMagic en développement : migrations, puis Django (8000) et Vite (5173).
# Usage (depuis la racine du dépôt) :  .\dev.ps1
# Après chaque `git pull`, relancez ce script : il applique les nouvelles migrations de base de données.
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$env:DJANGO_DEBUG = "true"

Write-Host "1/3 Migrations de la base..." -ForegroundColor Cyan
& "$root\backend\.venv\Scripts\python.exe" "$root\backend\manage.py" migrate
# Aliments d'Open Food Facts : une seule fois, sans bloquer le démarrage si le réseau manque.
$ErrorActionPreference = "Continue"
& "$root\backend\.venv\Scripts\python.exe" "$root\backend\manage.py" import_foods --if-empty
$ErrorActionPreference = "Stop"

Write-Host "2/3 Serveur Django sur http://127.0.0.1:8000" -ForegroundColor Cyan
Start-Process -FilePath "$root\backend\.venv\Scripts\python.exe" -ArgumentList "manage.py", "runserver", "127.0.0.1:8000" -WorkingDirectory "$root\backend"

Write-Host "3/3 Interface sur http://localhost:5173 (Ctrl+C pour arrêter l'interface)" -ForegroundColor Cyan
Set-Location "$root\frontend"
npm run dev -- --host 0.0.0.0 --port 5173
