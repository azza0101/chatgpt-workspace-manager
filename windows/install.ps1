# Chat Workspace setup for Windows - no admin, no browser policy changes.
$ErrorActionPreference = 'Stop'
$paths = @(
  (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
  (Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Google\Chrome\Application\chrome.exe'),
  (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')
)
$chrome = $paths | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $chrome) { throw 'Chrome non trovato. Installalo prima da https://www.google.com/chrome/' }
$base = 'https://raw.githubusercontent.com/azza0101/chatgpt-workspace-manager/main/safari/chat-workspace.user.js'
$store = 'https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo'
Write-Host 'Chat Workspace - installazione guidata' -ForegroundColor Cyan
Start-Process $chrome $store
Read-Host 'Installa Tampermonkey (se gia presente, non reinstallarlo), poi premi Invio' | Out-Null
Start-Process $chrome 'chrome://extensions/?id=dhdgffkkebhmkfjojejmpbldmpobfkfo'
Read-Host 'Attiva Consenti script utente / Allow user scripts, poi premi Invio' | Out-Null
Start-Process $chrome ($base + '?setup=' + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds())
Read-Host 'Conferma Installa o Aggiorna in Tampermonkey, poi premi Invio' | Out-Null
Start-Process $chrome 'https://chatgpt.com/?cw-setup=1'
Write-Host 'Accedi allo stesso account ChatGPT. Quando si apre il collegamento Workspace, incolla il codice generato dal primo PC.'
Write-Host 'Se il popup non si apre, usa Sync > Collega con codice.'
Write-Host 'Non incollare il codice di collegamento in PowerShell o in chat. Inseriscilo soltanto nel popup Workspace.'
Write-Host 'Verifica che Sync mostri una spunta. Le preferenze si associano alle chat riconosciute localmente.'
