# ChatGPT Workspace Manager

**V0.2 — skin immersiva di ChatGPT (Chrome/Edge)**

Non è un sito alternativo né un iframe: l'estensione inserisce un'interfaccia di organizzazione **direttamente nella pagina originale** `chatgpt.com`. Quando apri una conversazione, usi sempre il ChatGPT nativo con le sue funzioni originali.

## Cosa puoi fare

- Dashboard full-page dark con panoramica progetti, conversazioni, preferiti e task.
- Sidebar personalizzata con cartelle e sottocartelle.
- Salvataggio della chat corrente, titoli personalizzati, note e tag.
- Importazione **volontaria** dei link alle chat visibili nella sidebar originale (non è una scansione completa dell'account).
- Preferiti, ricerca, drag & drop delle chat tra cartelle.
- Task Kanban `Da fare`, `In corso`, `Completato`, con priorità, scadenze e cartella.
- Backup JSON, importazione e modalità chiara per la dashboard.
- Commutazione tra skin e sito originale dall'icona dell'estensione o con `Ctrl+Shift+K`.
- `/` per cercare, `Esc` per chiudere un modulo.

## Installazione

1. Clona il repository sul branch `feat/extension-v0.1` in `%USERPROFILE%\Apps\ChatGPT-Workspace-Manager`.
2. Apri `chrome://extensions` (oppure `edge://extensions`) e abilita **Modalità sviluppatore**.
3. **Carica estensione non pacchettizzata** → scegli la cartella `extension` (quella contenente `manifest.json`).
4. Vai su `https://chatgpt.com`; la nuova interfaccia appare automaticamente.
5. Usa **ChatGPT originale** per vedere e usare la chat dietro alla nuova barra laterale.

## Aggiornamenti su Windows

Apri PowerShell e incolla:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$HOME\Apps\ChatGPT-Workspace-Manager\scripts\setup.ps1"
```

Dopo un aggiornamento premi **Ricarica** sulla scheda dell'estensione in `chrome://extensions`, quindi aggiorna `chatgpt.com` con Ctrl+R.

Il ramo di sviluppo resta `feat/extension-v0.1` per compatibilità con i cloni già installati. La PR verso `main` è intenzionalmente in bozza.

## Protezione dati e limiti

- Non sono utilizzate API non ufficiali o endpoint privati di ChatGPT. Non c'è lettura del contenuto dei messaggi.
- Le cartelle sono una classificazione **locale di collegamenti**: non sono cartelle native di ChatGPT e non trasferiscono la titolarità o il contenuto delle conversazioni.
- La cronologia nativa può essere caricata parzialmente nella pagina: il pulsante di importazione trova solo i link già presenti nel DOM.
- Le attività e le preferenze sono locali al profilo browser. Non esiste ancora sincronizzazione tra PC.
- Un backup JSON contiene titoli, URL e note personali: conservalo in luogo sicuro.
- In caso di incompatibilità con modifiche della UI ChatGPT, clicca l'icona dell'estensione per disattivare la skin, oppure rimuovila.
- Alcuni controlli della pagina originale possono essere coperti dalla skin; la modalità originale si ripristina con il pulsante o la scorciatoia.

## Struttura

- `extension/manifest.json`: Manifest V3
- `extension/skin.js`: UI, logica locale e interazioni
- `extension/skin.css`: sistema visivo
- `extension/background.js`: toggle sulla action dell'estensione
- `extension/panel.*`: prototipo V0.1 non più utilizzato dal manifest
- `scripts/setup.ps1`: updater sicuro su GitHub
- `tests/static-check.mjs`: controlli statici, non un test runtime completo
