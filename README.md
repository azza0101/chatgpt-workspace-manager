# ChatGPT Workspace Manager

**v0.3 — interfaccia immersiva, scansione dei Progetti ChatGPT e mappe workflow**

L'estensione inserisce una nuova dashboard direttamente in `chatgpt.com`. La chat e le risposte rimangono quelle originali di ChatGPT.

## Funzionalità

- Dashboard personalizzata, sidebar con preferiti, link alle conversazioni, ricerca, tag e note.
- Cartelle e **sottocartelle illimitate**, drag & drop e palette personalizzata per ogni cartella.
- **Importa e sincronizza**: scorre progressivamente il menu nativo e le sezioni espandibili dei Progetti, raccoglie link alle conversazioni, evita i duplicati e prova a collegare le chat ai rispettivi Progetti.
- **Importazione cronologia ufficiale**: legge localmente il file `conversations.json` dell'esportazione dati ChatGPT (o file numerati) e salva solo ID, titolo e data; non importa né memorizza i messaggi. Soluzione alternativa quando lo scorrimento della sidebar non trova tutte le chat.
- **Scansione ogni 24 ore**: un allarme dell'estensione avvisa una scheda ChatGPT aperta; se non esistono schede, l'operazione si ripropone al successivo accesso. Richiede Chrome e ChatGPT attivi e non può garantire una scansione completa se il sito non rende accessibile l'intera cronologia.
- **Mappa a nodi**: grafo delle cartelle e sottocartelle e secondo grafo per le attività. Le linee tra attività sono vere dipendenze impostate dall'utente.
- Task Kanban, priorità, scadenze, dipendenze e backup JSON.
- Possibilità di creare una cartella in Workspace e aprire il modulo ufficiale di ChatGPT per creare il Progetto corrispondente; il salvataggio nativo avviene **solo con conferma dell'utente**.
- Possibilità di aprire una chat in ChatGPT per spostarla nel Progetto nativo dall'interfaccia originale.
- Shortcut `Ctrl+Shift+K` per disattivare la skin e tornare al sito originale.

## Installazione e aggiornamento Windows

Manteniamo il ramo di sviluppo originale `feat/extension-v0.1` per non modificare il tuo percorso di installazione. In PowerShell:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$HOME\Apps\ChatGPT-Workspace-Manager\scripts\setup.ps1"
```

In Chrome: `chrome://extensions` → **Ricarica** Workspace Manager → ricarica `chatgpt.com` con `Ctrl + R`.

Per importare: **Importa e sincronizza** → **Scansiona adesso**. Per verificare il risultato, controlla i conteggi e le avvertenze, poi apri **Mappe a nodi**. La scansione è interrompibile e non elimina chat se non le ritrova.

## Significato di sincronizzazione

**Da ChatGPT a Workspace (automatico, best effort)**: quando vengono individuati Progetti e chat, crea/aggiorna i collegamenti locali e le cartelle specchio. La scansione non legge il testo dei messaggi.

**Da Workspace a ChatGPT (conferma e UI ufficiale)**: si possono collegare cartelle a Progetti esistenti o aprire la creazione di un Progetto, ma l'utente deve confermarlo su ChatGPT. Gli spostamenti di conversazioni richiedono l'interfaccia nativa, anche perché una chat spostata eredita istruzioni e memoria di Progetto. Non è implementata una scrittura silenziosa o una vera replica automatica bidirezionale.

**Struttura non equivalente**: ChatGPT gestisce Progetti e chat, ma non una gerarchia nativa arbitraria di sottocartelle colorate o task Kanban. Le sottocartelle, i colori e le mappe non sono scritti nei Progetti nativi.

**Limiti di scansione**: ChatGPT può caricare la sidebar parzialmente, richiedere navigazione nei Progetti o cambiare DOM. In questi casi l'importazione è parziale e viene segnalata; non utilizzare il conteggio come prova che non esistono altre chat. Nessun endpoint privato o scraping remoto viene utilizzato.

## Privacy

Tutti i dati organizzativi sono in `chrome.storage.local`, senza backend e senza credenziali OpenAI. I file JSON esportati contengono titoli, URL e note. Non vengono letti i contenuti dei messaggi. L'estensione richiede `tabs` soltanto per trovare la scheda ChatGPT e contattarla in occasione della scansione periodica.

## Sviluppo e test

`extension/skin.js` contiene l'interfaccia, `scanner.js` il rilevamento DOM, `graph.js` i grafi SVG, `background.js` l'allarme. `node tests/static-check.mjs` verifica i contratti statici; i controlli CI non sostituiscono test di integrazione sul tuo account.

PR #1 resta in bozza fino a uno smoke test su Chrome reale.

### Cronologia completa con esportazione ufficiale

In ChatGPT apri **Impostazioni → Controlli dati → Esporta dati**. Quando ricevi lo ZIP, estrai `conversations.json` e premi **Importa e sincronizza → Importa cronologia ufficiale**. La richiesta di esportazione potrebbe richiedere alcuni giorni. Questa operazione locale non sposta chat tra Progetti, non importa messaggi e non crea progetti; aggiunge soltanto link alle conversazioni esportate.
