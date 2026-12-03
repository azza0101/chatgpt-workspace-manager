# KURA Studio — rilascio da GitHub

Il PC proprietario controlla il ramo privato `codex/kura-release-channel` ogni cinque minuti. L'aggiornamento usa i deployment Apps Script esistenti, mantiene i link e non usa GPT. Un ramo separato, `codex/kura-live-status`, contiene soltanto versioni e SHA-256 effettivi: `production-status.json`. Non contiene credenziali, contenuti dei lavori o percorsi del PC.

## Preparare un aggiornamento

1. Leggere `production-status.json` dal ramo `codex/kura-live-status` e partire dai sorgenti esistenti. Conservare permessi, manifest Apps Script, lavori e modifiche recenti. Verificare il codice senza generare video.
2. Committare il codice desiderato nel ramo `codex/kura-release-channel`. Un commit deve essere presente sul ramo **prima** che il relativo manifest possa indicarlo.
3. Per il portale, aggiornare `KURA/studio/releases/production.json`: aumentare `version`, impostare `approved: true` solo per una modifica effettivamente autorizzata, indicare per entrambi i target versione pubblicata e `headHash` letti dallo stato live, il commit immutabile e gli SHA-256 `before` e `after` di ciascun file. `after` deve essere l'hash dei byte UTF-8 restituiti da `git show`, non dei caratteri dopo conversione CRLF. Le sole sorgenti portale installabili sono `Code`, `Studio`, `Istruzioni`, `IstruzioniOriginali` e `Aggiornamenti`; il manifest e l'autenticazione non vengono sostituiti.
4. Per i componenti Windows, aggiornare `KURA/studio/releases/windows.json`: aumentare `version`, impostare `approved: true`, indicare il commit immutabile e, per ogni file, `area` (`watcher`, `updater` o `engine`), `name`, `before` (hash da stato live, oppure `null` solo per un file nuovo) e `after` (hash dei byte di `git show`). I sorgenti del motore sono in `KURA/studio/motore-kura/`. Gli unici file ammessi sono quelli elencati in `windows_release.py`. Niente database, credenziali, configurazioni, modelli o dati personali nel manifest.
5. Se un portale richiede una nuova versione Windows, impostare `requiresWindows` nel manifest di produzione. Il portale aspetta l'installazione di tale versione. Il LAB non viene aggiornato da questo canale.

Il proprietario ha autorizzato l'installazione automatica delle release approvate. Una semplice modifica ai sorgenti **non** basta: commit fissato e manifest approvato sono necessari per evitare distribuzioni accidentali.

## Comportamento e recupero

Il watcher riceve una richiesta di pausa, finisce il lavoro in corso e libera il suo lock. L'installatore verifica i file locali e gli hash, salva copie dei file e una copia consistente di SQLite, quindi applica i file e riavvia soltanto un watcher che era già acceso. Dopo un'interruzione durante la copia ripristina i file verificati; se trova modifiche sconosciute si ferma senza sovrascriverle. Le release interrotte sono bloccate e richiedono correzione e nuovo numero di versione.

Se la release modifica il motore KURA locale o il suo workflow, anche il motore impedisce nuovi invii durante la pausa e attende che le sue operazioni e la coda ComfyUI siano terminate. Viene riavviato soltanto se era già acceso. Il processo ComfyUI, i pesi, le reference e le configurazioni locali non vengono sostituiti.

Per il portale l'installatore verifica versione pubblicata, bozza e singoli file, salva un backup e mantiene i deployment. Dopo una pubblicazione aspetta che sia la vista singola sia la lista Google confermino la stessa versione. Se la risposta resta incerta, conserva il marker e non riprova alla cieca. Un errore nello stato GitHub viene riprovato al controllo successivo.

Per verificare senza modificare nulla: `node updater.cjs <config-locale> inspect` e `python windows_update.py <config-locale> inspect`. Non committare file di configurazione locali, token, log, backup o database. Le immagini modello e ComfyUI non vengono installati da questo canale.

## Aggiornamenti delle istruzioni KURA Base

Il controllo ogni cinque minuti verifica anche istruzioni/kura-base-v2/istruzioni-creative.txt
e GLOBAL-stile.txt sul ramo codex/kura-release-channel. Un cambiamento viene mostrato
nel portale e richiede il pulsante “Aggiorna istruzioni” nel portale proprietario.
L'app crea una nuova revisione e conserva le precedenti; se il catalogo è stato
cambiato anche nell'app, la proposta resta bloccata per evitare sovrascritture.
Questo controllo riguarda soltanto i contenuti del set e non avvia GPT o render.
Le modifiche al codice richiedono comunque commit e manifest approvati.