# KURA Studio · Portale video

Registro tecnico interno per chi riprende il progetto da GitHub. Questo archivio fotografa la distribuzione Google Apps Script **v3** del **1 dicembre 2026**. Le modifiche su Google o sul PC entrano nello storico Git quando qualcuno le registra con un nuovo commit.

| Per aprire | Collegamento |
| --- | --- |
| Portale di produzione | [Apri KURA Studio](https://script.google.com/macros/s/AKfycbzI1-UarJjnx2t1KlTvd944wAKCP5FpgEYgbdUxGesYrcJsVPL-VEQsW2GDPSTCukpnlw/exec) |
| Progetto Apps Script | [Apri l’editor Google](https://script.google.com/home/projects/1FgCJBDlZlVZtwDTc4QLYJp_Ex4Bwdtb6zcvH-lDVt5JQqtcxOD6q44tg/edit) |
| Coda di produzione | [Scheda Richieste](https://docs.google.com/spreadsheets/d/18Vm1I1SIF5IS3XN3CjKsuZ8rFn6tUre0Byob3P9TlHc/edit#gid=982436637) |
| Video e versioni | [Cartella di produzione su Drive](https://drive.google.com/drive/folders/1uo4na_lP3I32luf4nUHyMSwOIMQm6mkd) |
| Copia dei sorgenti operativi | [Cartella tecnica su Drive](https://drive.google.com/drive/folders/1s9QonnSUaskjFupovb5I8N6SI4_O6q78) |
| Server locale Kura Studio, workflow ComfyUI e installer | [azza0101/kura-studio](https://github.com/azza0101/kura-studio) |

## Come arriva un video

1. La montatrice inserisce una scena, un brief o un prompt Relay già pronto, SRT, formato, durata e seed. Il browser stima la durata dal primo ingresso all’ultima uscita dei sottotitoli, pause comprese. Una durata manuale ha la precedenza.
2. Il portale assegna un ID all’invio, registra i campi nella scheda **Richieste** e imposta **Da elaborare** quando la riga è completa. L’ID consente di ritentare lo stesso invio. Una revisione crea una nuova richiesta con l’ID della versione di partenza.
3. Secondo la configurazione riportata per Windows, `kura_watcher.py` legge la coda, conserva i lavori in SQLite e inoltra le richieste al server Kura Studio sulla porta `7860`. Il server usa ComfyUI sulla porta `8188`. Il percorso creativo può preparare il prompt con GPT. Un prompt Relay pronto o una revisione puramente parametrica possono saltare il passaggio GPT.
4. A caricamento completato, il programma scrive il collegamento in **Video Drive**. La cartella su Drive conserva i file delle versioni. La vecchia scheda **Studio** è nascosta. La scheda tecnica **Stato servizi** è nascosta e protetta.

## Cosa contiene questa cartella

- [apps-script](apps-script/) contiene i tre file del portale distribuito e le istruzioni di attivazione. La web app usa l’identità di chi accede e verifica sul server il diritto di modifica sul foglio di produzione.
- [windows/kura_comfy_status.py](windows/kura_comfy_status.py) contiene la sonda locale e l’esempio di collegamento al client Google del watcher. Il comando `python kura_comfy_status.py --check` su Windows effettua una sola lettura locale.
- [storico/pannello-foglio](storico/pannello-foglio/) conserva il precedente pannello che si apriva dal menu del foglio Google. La GUI corrente ha un indirizzo proprio.

## Cronologia e verifiche

| Data | Versione | Riscontro |
| --- | --- | --- |
| 1 dic 2026 | v1 | Portale web autonomo distribuito sullo stesso indirizzo di produzione, con accesso iniziale riservato al proprietario. |
| 1 dic 2026 | v2 | Distinti il consenso Google incompleto, i problemi di identità e i permessi sul foglio. Il proprietario ha confermato l’apertura della GUI. |
| 1 dic 2026 | v3 | Pubblicato e verificato l’indicatore ComfyUI. La sonda interroga `GET /prompt` sul PC ogni 60 secondi. Scrive sul foglio al primo campione, quando cambia lo stato e ogni 180 secondi con stato stabile. Un campione scade dopo 240 secondi. La verifica di connettività non avvia render e non richiede crediti Codex. |
| 1 dic 2026, 10:56 ora di Roma | Segnale dal PC | Letto un campione `offline` con orario 10:56:47 in `'Stato servizi'!A2:B2`. La verifica eseguita sul PC conferma che il monitor si avvia insieme al watcher e che il primo segnale arriva fino al portale. Al momento della prova ComfyUI non rispondeva su `127.0.0.1:8188` e il portale mostrava **offline**. Il passaggio al verde resta da osservare al prossimo avvio di ComfyUI. |

Il verde indica che ComfyUI ha risposto all’interrogazione. Un render completo verifica anche il workflow, i modelli disponibili, il watcher e il caricamento su Drive. Restano da confermare il primo invio reale dalla nuova GUI fino al link del video e l’accesso della montatrice al portale. L’ultima distribuzione verificata aveva accesso `MYSELF` ed esecuzione `USER_ACCESSING`.

### Consumi osservati

Le prove riferite per Codex CLI sullo stesso prompt minimo hanno misurato **16.581 → 7.479 token in ingresso**, con 0 token in cache e 13 in uscita in entrambi i casi. Il confronto riguarda la configurazione complessiva, non misura il costo di una scena reale. La lettura periodica della coda, il calcolo della durata SRT e il controllo ComfyUI sono operazioni senza inferenza.

## Ripresa del lavoro

Il sorgente integrale di `kura_watcher.py`, il modulo della coda SQLite e la configurazione effettiva del percorso GPT vanno ancora recuperati dal PC. Il percorso riportato per il watcher è `Documents/ChatGPT/REEL SOFT/kura-prototipo/`. Per completare il ripristino dal repository, acquisire i sorgenti applicativi e descrivere le dipendenze effettive. Credenziali Google o ChatGPT, database di produzione, log e media rimangono nei rispettivi ambienti.

Dopo una modifica al portale, aggiornare qui i sorgenti, annotare la versione che Google ha effettivamente distribuito e registrare un riscontro dal link di produzione. Per una modifica al watcher, annotare anche se è stata soltanto preparata oppure attivata e verificata sul PC.
