# ChatGPT Workspace Manager - setup/update on Windows
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup.ps1
[CmdletBinding()]
param(
  [string]$Branch = "feat/extension-v0.1",
  [switch]$OpenExtensions
)
$ErrorActionPreference = "Stop"
$repo = "https://github.com/azza0101/chatgpt-workspace-manager.git"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path

function Invoke-Git {
  & git @args
  if ($LASTEXITCODE -ne 0) { throw "Git ha restituito il codice $LASTEXITCODE." }
}

try {
  if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Write-Host "Git non trovato. Installa Git for Windows con: winget install --id Git.Git -e --source winget" -ForegroundColor Yellow
    throw "Git richiesto. Riapri PowerShell dopo l'installazione."
  }

  if (-not (Test-Path (Join-Path $root ".git"))) {
    throw "Questa cartella non e' un clone Git. Usa il comando iniziale di installazione."
  }

  Push-Location $root
  try {
    $origin = (& git remote get-url origin 2>$null)
    if ($LASTEXITCODE -ne 0 -or ($origin -notmatch '(^|[:/])azza0101/chatgpt-workspace-manager(\.git)?$')) {
      throw "Remote origin inatteso: $origin. Aggiornamento interrotto."
    }
    if ((& git status --porcelain).Length -gt 0) {
      throw "Ci sono modifiche locali non salvate. Nessun file e' stato sovrascritto. Commit/stash prima di aggiornare."
    }

    Write-Host "Aggiornamento da GitHub ($Branch)..." -ForegroundColor Cyan
    Invoke-Git fetch origin $Branch
    $currentBranch = (& git branch --show-current).Trim()
    if ($currentBranch -ne $Branch) {
      Invoke-Git switch $Branch
    }
    Invoke-Git merge --ff-only "origin/$Branch"
    $commit = (& git rev-parse --short HEAD).Trim()
    Write-Host "Codice aggiornato. Commit: $commit" -ForegroundColor Green
    Write-Host "Estensione: $root\extension"
    Write-Host "In chrome://extensions o edge://extensions premi Ricarica sull'estensione." -ForegroundColor Yellow
    if ($OpenExtensions) { Start-Process "chrome://extensions/" }
  } finally { Pop-Location }
} catch {
  Write-Error $_
  exit 1
}