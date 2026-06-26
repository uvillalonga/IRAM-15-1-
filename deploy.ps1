# Script de despliegue para la Calculadora IRAM 15-1
Clear-Host
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Subiendo Calculadora IRAM 15-1 a GitHub y Vercel" -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. Verificar si Git está instalado
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Host "[!] Git no está instalado o no se encuentra en el PATH de Windows." -ForegroundColor Yellow
    Write-Host "[*] Abriendo la página de descarga de Git para Windows..." -ForegroundColor Cyan
    Start-Process "https://git-scm.com/download/win"
    Write-Host "Por favor, instala Git, reinicia esta consola y vuelve a ejecutar este script." -ForegroundColor Yellow
    Exit
}

Write-Host "[+] Git detectado correctamente." -ForegroundColor Green

# 2. Inicializar repositorio si no existe
if (-not (Test-Path .git)) {
    Write-Host "[*] Inicializando repositorio Git local..." -ForegroundColor Cyan
    git init
} else {
    Write-Host "[+] Repositorio Git local ya inicializado." -ForegroundColor Green
}

# 3. Configurar remoto
$remoteUrl = "https://github.com/uvillalonga/IRAM-15-1-.git"
$existingRemote = git remote get-url origin 2>$null

if ($null -eq $existingRemote) {
    Write-Host "[*] Asociando el repositorio remoto: $remoteUrl" -ForegroundColor Cyan
    git remote add origin $remoteUrl
} else {
    Write-Host "[*] Actualizando repositorio remoto existente a: $remoteUrl" -ForegroundColor Cyan
    git remote set-url origin $remoteUrl
}

# 4. Añadir archivos y hacer commit
Write-Host "[*] Preparando archivos para subir..." -ForegroundColor Cyan
git add .

Write-Host "[*] Creando commit inicial..." -ForegroundColor Cyan
git commit -m "Initial commit - Calculadora IRAM 15-1 Web" 2>$null

# 5. Configurar rama principal y hacer push
Write-Host "[*] Configurando rama principal (main)..." -ForegroundColor Cyan
git branch -M main

Write-Host "----------------------------------------------------------" -ForegroundColor Yellow
Write-Host "Se iniciará el push a GitHub." -ForegroundColor Yellow
Write-Host "Si se te solicita iniciar sesión, sigue las instrucciones en pantalla." -ForegroundColor Yellow
Write-Host "----------------------------------------------------------" -ForegroundColor Yellow
Write-Host ""

git push -u origin main

if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    Write-Host "==========================================================" -ForegroundColor Green
    Write-Host " [SUCCESS] ¡Proyecto subido con éxito a GitHub!" -ForegroundColor Green
    Write-Host "==========================================================" -ForegroundColor Green
    Write-Host ""
    Write-Host "Para desplegar gratis en Vercel:" -ForegroundColor Cyan
    Write-Host "1. Entra a https://vercel.com/ e inicia sesión con tu cuenta de GitHub." -ForegroundColor White
    Write-Host "2. Haz clic en 'Add New' -> 'Project'." -ForegroundColor White
    Write-Host "3. Importa tu repositorio 'IRAM-15-1-'." -ForegroundColor White
    Write-Host "4. Deja las opciones por defecto y haz clic en 'Deploy'." -ForegroundColor White
    Write-Host "5. ¡Listo! Vercel te dará un enlace público para acceder a la aplicación." -ForegroundColor Green
    Write-Host ""
    Start-Process "https://vercel.com"
} else {
    Write-Host ""
    Write-Host "[!] Error al subir a GitHub. Verifica tus credenciales o permisos en el repositorio." -ForegroundColor Red
}
