# ==============================================================================
# IIS Automated Deployment Script for Loss Prevention & Goods Security SPA
# ==============================================================================

param(
    [ValidateSet("wwwroot", "site")]
    [string]$Mode = "wwwroot",
    [int]$SitePort = 8081,
    [string]$SiteName = "LossPreventionApp"
)

# 1. Elevate to Administrator if running in standard user context
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

if (-not $isAdmin) {
    Write-Host "`n[INFO] Checking for elevated Administrator privileges..." -ForegroundColor Cyan
    $scriptPath = $MyInvocation.MyCommand.Path
    try {
        Start-Process powershell.exe -ArgumentList ("-NoProfile -ExecutionPolicy Bypass -File `"{0}`" -Mode {1} -SitePort {2} -SiteName `"{3}`"" -f $scriptPath, $Mode, $SitePort, $SiteName) -Verb RunAs -ErrorAction Stop
        Write-Host "  -> Elevated PowerShell process launched in interactive session." -ForegroundColor Green
        exit 0
    } catch {
        Write-Host "`n[NOTICE] Elevation prompt could not be opened automatically in this non-interactive shell." -ForegroundColor Yellow
        Write-Host "Please do one of the following to complete deployment:" -ForegroundColor Cyan
        Write-Host "  1. Right-click 'deploy-iis.bat' and select 'Run as Administrator'" -ForegroundColor White
        Write-Host "  2. OR open PowerShell as Administrator, cd to this folder, and run:" -ForegroundColor White
        Write-Host "     .\deploy-iis.ps1`n" -ForegroundColor Green
        exit 1
    }
}

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $projectRoot

Write-Host "======================================================" -ForegroundColor Green
Write-Host " Loss Prevention & Goods Security - IIS Deployment " -ForegroundColor Green
Write-Host "======================================================" -ForegroundColor Green
Write-Host "[1/6] Project Directory: $projectRoot" -ForegroundColor Yellow

# 2. Build the production React SPA
Write-Host "`n[2/6] Building production bundle (npm run build)..." -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) {
    Write-Host "[ERROR] npm run build failed!" -ForegroundColor Red
    Pause
    exit 1
}

$distPath = Join-Path $projectRoot "dist"
if (-not (Test-Path $distPath)) {
    Write-Host "[ERROR] dist directory does not exist at $distPath!" -ForegroundColor Red
    Pause
    exit 1
}

# 3. Ensure ARR (Application Request Routing) Proxy is enabled in IIS
Write-Host "`n[3/6] Configuring IIS Application Request Routing (ARR) Proxy..." -ForegroundColor Cyan
$appCmd = "$env:SystemRoot\system32\inetsrv\appcmd.exe"

if (Test-Path $appCmd) {
    try {
        & $appCmd set config -section:system.webServer/proxy /enabled:True /commit:apphost 2>&1 | Out-Null
        Write-Host "  -> ARR proxy successfully enabled for /api/ reverse proxying." -ForegroundColor Green
    } catch {
        Write-Host "  -> Note: Could not set ARR proxy via appcmd: $_" -ForegroundColor Yellow
    }
}

# 4. Grant NTFS Permissions for IIS
Write-Host "`n[4/6] Setting NTFS directory permissions for IIS_IUSRS and IUSR..." -ForegroundColor Cyan
try {
    icacls $distPath /grant "IIS_IUSRS:(OI)(CI)RX" /t /c /q | Out-Null
    icacls $distPath /grant "IUSR:(OI)(CI)RX" /t /c /q | Out-Null
    Write-Host "  -> Granted Read & Execute to IIS_IUSRS & IUSR on $distPath" -ForegroundColor Green
} catch {
    Write-Host "  -> Warning: Failed to set NTFS permissions: $_" -ForegroundColor Yellow
}

# 5. Deploy files according to chosen Mode
if ($Mode -eq "wwwroot") {
    $targetPath = "C:\inetpub\wwwroot"
    Write-Host "`n[5/6] Deploying compiled assets directly to $targetPath..." -ForegroundColor Cyan

    if (-not (Test-Path $targetPath)) {
        New-Item -ItemType Directory -Path $targetPath -Force | Out-Null
    }

    # Remove default placeholder files if present
    @("iisstart.htm", "iisstart.png") | ForEach-Object {
        $placeholder = Join-Path $targetPath $_
        if (Test-Path $placeholder) {
            Remove-Item $placeholder -Force -ErrorAction SilentlyContinue
        }
    }

    # Copy build artifacts including web.config
    Copy-Item -Path "$distPath\*" -Destination $targetPath -Recurse -Force
    Write-Host "  -> Successfully deployed dist files to $targetPath" -ForegroundColor Green
} else {
    Write-Host "`n[5/6] Configuring dedicated IIS Website '$SiteName' on port $SitePort..." -ForegroundColor Cyan
    Import-Module WebAdministration -ErrorAction SilentlyContinue

    if (Get-Website | Where-Object { $_.name -eq $SiteName }) {
        Write-Host "  -> Stopping and removing existing website '$SiteName'..." -ForegroundColor Yellow
        Stop-Website -Name $SiteName -ErrorAction SilentlyContinue
        Remove-Website -Name $SiteName -ErrorAction SilentlyContinue
    }

    New-Website -Name $SiteName -Port $SitePort -PhysicalPath $distPath -ApplicationPool "DefaultAppPool" -Force | Out-Null
    Start-Website -Name $SiteName -ErrorAction SilentlyContinue
    Write-Host "  -> Dedicated website '$SiteName' created and started on port $SitePort pointing to $distPath" -ForegroundColor Green
}

# 6. Restart/Recycle IIS
Write-Host "`n[6/6] Recycling IIS Application Pools & restarting World Wide Web service..." -ForegroundColor Cyan
try {
    & "$env:SystemRoot\system32\iisreset.exe" /noforce | Out-Null
    Write-Host "  -> IIS restarted successfully." -ForegroundColor Green
} catch {
    Write-Host "  -> Note: iisreset had a warning: $_" -ForegroundColor Yellow
}

Write-Host "`n======================================================" -ForegroundColor Green
Write-Host " Deployment Completed Successfully! " -ForegroundColor Green
Write-Host "======================================================" -ForegroundColor Green
if ($Mode -eq "wwwroot") {
    Write-Host "Open in browser: http://localhost/" -ForegroundColor Yellow
} else {
    Write-Host "Open in browser: http://localhost:$SitePort/" -ForegroundColor Yellow
}
Write-Host ""
Pause
