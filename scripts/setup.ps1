# ChatGPT Workspace Manager — install/update (Git clone already present).
# Run: powershell -NoProfile -ExecutionPolicy Bypass -File "$HOME\Apps\ChatGPT-Workspace-Manager\scripts\setup.ps1"
[CmdletBinding()]
param(
  [string]$Branch = "feat/extension-v0.1",
  [switch]$OpenExtensions
)
$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

$gitExe = (Get-Command git.exe -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Source)
if (-not $gitExe) {
  $candidates = @(
    "$env:ProgramFiles\Git\cmd\git.exe",
    "$env:ProgramFiles\Git\bin\git.exe",
    "$env:LOCALAPPDATA\Programs\Git\cmd\git.exe"
  )
  $gitExe = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $gitExe) {
  Write-Error "Git non trovato. Installa con: winget install --id Git.Git -e --source winget"
  exit 1
}

function Invoke-Git {
  & $script:gitExe @args
  if ($LASTEXITCODE -ne 0) { throw "Git ha restituito il codice $LASTEXITCODE." }
}

try {
  if (-not (Test-Path (Join-Path $root ".git"))) {
    throw "Cartella non clonata. Clona prima il repository GitHub."
  }

  Push-Location $root
  try {
    $origin = (& $gitExe remote get-url origin 2>$null)
    if ($LASTEXITCODE -ne 0 -or ($origin -notmatch '(^|[:/])azza0101/chatgpt-workspace-manager(\.git)?$')) {
      throw "Remote GitHub inatteso: $origin. Aggiornamento interrotto."
    }
    if ((& $gitExe status --porcelain).Length -gt 0) {
      throw "Sono presenti modifiche locali. Nessun file e' stato sovrascritto: salvale prima di aggiornare."
    }
    Write-Host "[Workspace Manager] Controllo aggiornamenti..." -ForegroundColor Cyan
    Invoke-Git fetch origin $Branch
    $currentBranch = (& $gitExe branch --show-current).Trim()
    if ($currentBranch -ne $Branch) {
      Invoke-Git switch $Branch
    }
    Invoke-Git merge --ff-only "origin/$Branch"
    $commit = (& $gitExe rev-parse --short HEAD).Trim()
    $manifestPath = Join-Path $root "extension\manifest.json"
    if (-not (Test-Path $manifestPath)) { throw "Manifest non trovato nel repository." }
    $version = (Get-Content $manifestPath -Raw | ConvertFrom-Json).version
    Write-Host "Workspace Manager $version aggiornato — commit $commit" -ForegroundColor Green
    Write-Host "Estensione installata in: $root\extension"
    Write-Host "Apri chrome://extensions e premi Ricarica. Poi aggiorna chatgpt.com (Ctrl+R)." -ForegroundColor Yellow
    if ($OpenExtensions) {
      $chrome = @(
        "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
        "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
        "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
      ) | Where-Object { Test-Path $_ } | Select-Object -First 1
      if ($chrome) { Start-Process -FilePath $chrome -ArgumentList "chrome://extensions/" }
    }
  } finally { Pop-Location }
} catch {
  Write-Error $_
  exit 1
}