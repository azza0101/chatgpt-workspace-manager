# Stop individuale del render con registro per ID

Il watcher precedente resta attivo sul PC. Questo ramo contiene una proposta che richiede l'integrazione con i sorgenti Windows e il collaudo completo prima della messa in servizio. [Istruzioni per il MCP locale](PROMPT-MCP-STOP.md) · [Procedura tecnica e verifiche](RECUPERO-WINDOWS.md)

Il portale e il watcher aggiungono eventi autonomi con l'UUID della richiesta alla colonna A di **Registro stop**. La prima cella è **Evento stop v1**. Il portale può aggiungere `richiesto`. Il PC aggiunge `offerto`, `interrotto` e `chiuso`. Lo stato visualizzato deriva dagli eventi per UUID, indipendentemente dal loro ordine. **Registro stop** è un foglio tecnico da lasciare al programma. Un editor del file Google mantiene la facoltà di modificare o eliminare manualmente le celle.

La finestra tra prenotazione in SQLite e POST ha un esito intrinsecamente incerto in caso di arresto del processo. Il modulo attende la cronologia dello stesso prompt e conserva il suo effettivo esito. La scelta di privilegiare una sola POST implica che un lavoro per cui la POST non è mai partita può arrivare comunque a termine.

La classe `DeliveryJournal` in `delivery.py` serve al caso di un solo MP4 per richiesta. `ensure_video(rid, folder_id, filename, source)` riserva un ID Drive e verifica l'oggetto. Restituisce l'ID e il link. `complete(rid, file_id, url, mark_done)` registra anche la pubblicazione pendente nella stessa transazione che conclude il lavoro. La funzione `mark_done(db)` deve usare **la connessione ricevuta**, senza commit autonomo o scritture su altre connessioni. `replay(publish_by_request_id)` riprova le pubblicazioni pendenti a ogni avvio e durante la normale riconciliazione. Il callback restituisce True solo dopo aver riletto **lo stesso UUID, Pronto e il link atteso**.

Usare l'adattatore per invii nuovi, o dopo avere riconciliato l'identità di un upload preesistente. Una richiesta storica con un upload ambiguo va recuperata con l'identificativo persistito dal vecchio sistema. La prenotazione di un nuovo ID per quella richiesta potrebbe duplicare un file già caricato. Per le varianti multiple valgono i percorsi già esistenti finché è possibile identificare e recuperare ciascuna consegna in modo distinto.

## Verifiche disponibili sul ramo

Nella directory `windows`, `python -m unittest -v test_recovery` verifica i due scenari con il registro, la prenotazione SQLite, il comando mirato e la consegna. I trasporti di ComfyUI, Drive e Sheets sono doppi di prova. I byte usati per l'upload sono una fixture di trasporto. Nella directory `apps-script`, `node --test test_stop_portal.cjs` verifica gli stessi casi di concorrenza dal lato portale. Per il PC resta da collaudare il watcher completo insieme alle sue vere funzioni di upload, individuazione dell'output e pubblicazione.
