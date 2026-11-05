# ChatGPT Workspace Manager - Windows PowerShell 5.1 compatible updater.
# Keep this file ASCII-only: Windows PowerShell 5.1 interprets UTF-8 without BOM as ANSI.
[CmdletBinding()]
param(
    [string]$Branch = "feat/extension-v0.1",
    [switch]$OpenExtensions
)
$ErrorActionPreference = "Stop"

$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$gitCommand = Get-Command git.exe -ErrorAction SilentlyContinue
$gitExe = if ($gitCommand) { $gitCommand.Source } else { $null }
if (-not $gitExe) {
    $candidates = @(
        "$env:ProgramFiles\Git\cmd\git.exe",
        "$env:ProgramFiles\Git\bin\git.exe",
        "$env:LOCALAPPDATA\Programs\Git\cmd\git.exe"
    )
    $gitExe = $candidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
}
if (-not $gitExe) {
    throw "Git non trovato. Prova: winget install --id Git.Git -e --source winget"
}

function Invoke-CheckedGit {
    & $script:gitExe @args
    if ($LASTEXITCODE -ne 0) {
        throw "Comando Git fallito (codice $LASTEXITCODE)."
    }
}

if (-not (Test-Path -LiteralPath (Join-Path $root ".git"))) {
    throw "Questa cartella non e' un clone Git: $root"
}

Push-Location -LiteralPath $root
try {
    $origin = (& $gitExe remote get-url origin 2>$null)
    if ($LASTEXITCODE -ne 0 -or $origin -notmatch '(^|[:/])azza0101/chatgpt-workspace-manager(\.git)?$') {
        throw "Remote GitHub inatteso. Nessun file modificato."
    }

    $dirty = @(& $gitExe status --porcelain)
    if ($LASTEXITCODE -ne 0) { throw "Impossibile leggere lo stato Git." }
    if ($dirty.Count -gt 0 -and $dirty[0]) {
        throw "Modifiche locali presenti: salva o annulla le modifiche prima di aggiornare."
    }

    Write-Host "Workspace Manager: controllo gli aggiornamenti..." -ForegroundColor Cyan
    Invoke-CheckedGit fetch origin $Branch

    $currentBranch = (& $gitExe branch --show-current).Trim()
    if ($LASTEXITCODE -ne 0) { throw "Impossibile identificare il branch Git." }
    if ($currentBranch -ne $Branch) {
        Invoke-CheckedGit switch $Branch
    }
    Invoke-CheckedGit merge --ff-only "origin/$Branch"

    $manifestPath = Join-Path $root "extension\manifest.json"
    if (-not (Test-Path -LiteralPath $manifestPath)) {
        throw "Il manifest dell'estensione non esiste: $manifestPath"
    }

    $version = (Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json).version
    $commit = (& $gitExe rev-parse --short HEAD).Trim()
    Write-Host ("Workspace Manager v{0} aggiornato (commit {1})." -f $version, $commit) -ForegroundColor Green
    Write-Host ("Cartella estensione: " + (Join-Path $root "extension"))
    Write-Host "Ora premi Ricarica in chrome://extensions e aggiorna chatgpt.com con Ctrl+R." -ForegroundColor Yellow

    if ($OpenExtensions) {
        $chrome = @(
            "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
            "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
            "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
        ) | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1

        if ($chrome) {
            Start-Process -FilePath $chrome -ArgumentList "chrome://extensions/"
        } else {
            Write-Host "Apri manualmente chrome://extensions nel browser."
        }
    }
}
finally {
    Pop-Location
}
