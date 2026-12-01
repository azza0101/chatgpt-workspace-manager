# Integrazione watcher Windows — registro stop

Adattamento dei file effettivamente in uso in `kura-prototipo`, con registro eventi stop, recupero consegna Drive e pubblicazione idempotente. Il portale Apps Script è stato aggiornato alla versione 10 sul deployment esistente; il foglio `Registro stop` è stato inizializzato con intestazione `Evento stop v1`.

## Verifiche

Due scenari simulati, senza render: stop selettivo e riavvio prima della chiamata di rete; completamento concorrente, risposta Drive persa e recupero dopo il riavvio, seguito da ripubblicazione del link per UUID. I test attraversano le funzioni reali del watcher, con servizi esterni e database di prova simulati. Entrambi sono passati. Nessun test rappresenta una prova di render o cancellazione reali.

Prima dell'attivazione, SQLite e ComfyUI risultavano senza lavori attivi. Il watcher è stato riavviato in un'unica istanza e il monitor ha pubblicato un nuovo segnale online. È conservata una copia locale dei sorgenti precedenti in `stop-registro-work/backup-originale`; la versione precedente del portale è disponibile nella cronologia Apps Script.

Questi file non includono credenziali, database o log di produzione.
