# KURA Studio TEST

Il laboratorio usa un progetto Apps Script e un foglio Google dedicati al proprietario. La candidata Kiwi di partenza è `f6fb6f5ac071fcafed9dbef13fc8225b9f56b9d2`. In `Code.gs` il portale controlla l’impronta dell’ID del foglio prima di aprirlo. Le proprietà condivise del progetto hanno un prefisso dedicato al laboratorio. Il manifest imposta `USER_ACCESSING` e `MYSELF`.

Il progetto Apps Script comprende `Code.gs`, `Studio.html`, `Istruzioni.gs`, `IstruzioniOriginali.gs`, `appsscript.json` e `Marca.html`. Per `Marca.html` si riutilizza l’asset grafico privato già presente nel progetto Apps Script. La copia usata per il laboratorio ha SHA-256 `08646e24c9860797c96aadbeb941ce84c8688d2cc5b12acaab96fcd44d4b4d69`.

## Provare la coda

1. Aprire il portale TEST con l’account proprietario. In **Istruzioni** duplicare il set **Stile fisso KURA** oppure creare un set Relay e salvarlo.
2. In **Componi** inserire la scena e il brief oppure i soli sottotitoli SRT. Selezionare la revisione del set e premere **Invia alla coda di test**.
3. Aprire **Lavori**, verificare lo stato e la versione delle istruzioni. Usare **Ritira dalla coda** per annullare la richiesta di prova.

Le scritture riguardano il foglio di collaudo. Il formato tecnico della richiesta permette di provarne la lettura in uno SQLite isolato. Il watcher di produzione continua a leggere il proprio foglio. Il portale del laboratorio non ha un watcher collegato per render o upload.

## Verifiche e promozione

Per ripetere le verifiche locali nella cartella `KURA/studio/apps-script` eseguire `node --test test*.cjs`. La suite usa servizi simulati. Per una promozione, portare sulla candidata di produzione solo le modifiche funzionali approvate. L’ID e l’impronta del foglio, la configurazione Apps Script, le proprietà e i dati di coda di questo laboratorio restano specifici del TEST.
