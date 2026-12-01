# KURA Studio · Portale video

Registro tecnico interno per chi riprende il progetto da GitHub. Questo archivio documenta la distribuzione Google Apps Script **v6** del **1 dicembre 2026**. Le modifiche su Google o sul PC entrano nello storico Git quando qualcuno le registra con un nuovo commit.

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

### Come si rivede una scena

Da **Lavori** o **Ultimi lavori**, scegli **Crea revisione** accanto a un video **Pronto** con ID versione. Il modulo riporta scena, formato, durata e seed effettivo quando disponibile. Per una modifica parametrica cambia formato, durata o seed e lascia vuoto il feedback. Per un cambiamento creativo descrivi la correzione nel feedback. **Invia revisione** registra una nuova riga con il riferimento alla versione scelta. Il video precedente rimane disponibile su Drive.

## Cosa contiene questa cartella

- [apps-script](apps-script/) contiene `Code.gs`, `Studio.html`, il manifest `appsscript.json` e le istruzioni di attivazione. Per ripristinare il portale, nel progetto Apps Script serve anche un file HTML chiamato `Marca`, da copiare dalla cartella tecnica privata. [Apri Marca.html su Drive](https://drive.google.com/file/d/11QrZym6v-d2-ENcHDIIK-sBFks-NxXSD/view?usp=drivesdk). La web app usa l’identità di chi accede e verifica sul server il diritto di modifica sul foglio di produzione.
- [windows/kura_comfy_status.py](windows/kura_comfy_status.py) contiene la sonda locale e l’esempio di collegamento al client Google del watcher. Il comando `python kura_comfy_status.py --check` su Windows effettua una sola lettura locale.
- [storico/pannello-foglio](storico/pannello-foglio/) conserva il precedente pannello che si apriva dal menu del foglio Google. La GUI corrente ha un indirizzo proprio.

## Cronologia e verifiche

| Data | Versione | Riscontro |
| --- | --- | --- |
| 1 dic 2026 | v1 | Portale web autonomo distribuito sullo stesso indirizzo di produzione, con accesso iniziale riservato al proprietario. |
| 1 dic 2026 | v2 | Distinti il consenso Google incompleto, i problemi di identità e i permessi sul foglio. Il proprietario ha confermato l’apertura della GUI. |
| 1 dic 2026 | v3 | Pubblicato e verificato l’indicatore ComfyUI. La sonda interroga `GET /prompt` sul PC ogni 60 secondi. Scrive sul foglio al primo campione, quando cambia lo stato e ogni 180 secondi con stato stabile. Un campione scade dopo 240 secondi. La verifica di connettività non avvia render e non richiede crediti Codex. |
| 1 dic 2026, 10:56 ora di Roma | Segnale dal PC | Letto un campione `offline` con orario 10:56:47 in `'Stato servizi'!A2:B2`. La verifica eseguita sul PC conferma che il monitor si avvia insieme al watcher e che il primo segnale arriva fino al portale. Al momento della prova ComfyUI non rispondeva su `127.0.0.1:8188` e il portale mostrava **offline**. Il passaggio al verde resta da osservare al prossimo avvio di ComfyUI. |
| 1 dic 2026 | v4 | Pubblicata sullo stesso indirizzo `/exec` la grafica della BIBLE KURA. Nel portale sono stati verificati il logo originale, Giulia con la mappa, le illustrazioni e il font Montserrat. Una prova con SRT ha restituito **6,5 s** e la navigazione ha aperto la sezione **Lavori**. |
| 1 dic 2026 | v5 | Pubblicata sullo stesso `/exec` la spiegazione dello stato di coda prima dell’invio, nella ricevuta e negli elenchi. La GUI indica quando ComfyUI è offline sul PC di produzione e quando manca un segnale recente dal PC. In produzione sono stati osservati il foglio collegato e ComfyUI online. Una prova locale simulata ha verificato i messaggi con ComfyUI offline, online e con segnale scaduto, oltre agli invii di revisione parametrica e creativa. |
| 1 dic 2026 | v6 | Il portale scrive il rapporto d’aspetto nella colonna **Formato** in formato testo. Prima di passare da **Bozza** a **Da elaborare** rilegge il valore della cella e verifica che corrisponda esattamente alla stringa ricevuta. |

Sul foglio di produzione le due celle delle scene **Test Mela** e **Giulia a nuoto** mostravano `9:16` come orario. Le celle `F3:F4` sono state riscritte e rilette come stringhe `9:16`. La colonna `F2:F` è stata predisposta come testo, conservando il menu dei formati. La durata delle due scene è rimasta di 6 secondi e le righe conservano lo stato di errore del primo tentativo. Il confronto locale con il foglio simulato ha verificato il comportamento della v5 e della v6. La v6 è stata distribuita sullo stesso `/exec`. Il primo render successivo alla correzione resta da verificare.

Il verde indica che ComfyUI ha risposto all’interrogazione. Un render completo verifica anche il workflow, i modelli disponibili, il watcher e il caricamento su Drive. Restano da confermare il primo invio reale dalla nuova GUI fino al link del video e l’accesso della montatrice al portale. L’ultima distribuzione verificata aveva accesso `MYSELF` ed esecuzione `USER_ACCESSING`.

### Font e illustrazioni della v4

Il file privato `Marca.html` incorpora Montserrat variabile (pesi 500–900, WOFF2), la sua licenza SIL Open Font License e gli asset originali di KURA Viaggi (logo, Giulia con la mappa, montagne e valigia). Il browser li riceve insieme alla pagina. La montatrice può usare il portale senza installare font né scaricare immagini. Per un aggiornamento o un ripristino, salva `Marca.html`, `Studio.html` e `Code.gs` con questi stessi nomi nell’editor Apps Script prima di creare la versione.

### Consumi osservati

Le prove riferite per Codex CLI sullo stesso prompt minimo hanno misurato **16.581 → 7.479 token in ingresso**, con 0 token in cache e 13 in uscita in entrambi i casi. Il confronto riguarda la configurazione complessiva, non misura il costo di una scena reale. La lettura periodica della coda, il calcolo della durata SRT e il controllo ComfyUI sono operazioni senza inferenza.

## Ripresa del lavoro

Il sorgente integrale di `kura_watcher.py`, il modulo della coda SQLite e la configurazione effettiva del percorso GPT vanno ancora recuperati dal PC. Il percorso riportato per il watcher è `Documents/ChatGPT/REEL SOFT/kura-prototipo/`. Per completare il ripristino dal repository, acquisire i sorgenti applicativi e descrivere le dipendenze effettive. Credenziali Google o ChatGPT, database di produzione, log e media rimangono nei rispettivi ambienti.

Dopo una modifica al portale, aggiornare qui i sorgenti, annotare la versione che Google ha effettivamente distribuito e registrare un riscontro dal link di produzione. Per una modifica al watcher, annotare anche se è stata soltanto preparata oppure attivata e verificata sul PC.
