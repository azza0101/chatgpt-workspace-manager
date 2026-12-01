# Stop durante il render sul PC Windows

Il modulo `kura_render_stop.py` è pronto per l'integrazione nel ciclo già esistente di `kura_watcher.py`. Usa la libreria standard e una piccola tabella nello stesso database SQLite. Il sorgente del watcher installato e la versione in esecuzione sul PC non erano disponibili per la verifica.

## Quando abilitare il pulsante

Sul repository `azza0101/kura-studio`, il file `app/server.py` su `main` e `regole-animazione-kura` inoltra un interrupt globale. Su `v2` accetta il job KURA e cerca il corrispondente prompt ComfyUI. La risposta di generazione di entrambi i bridge restituisce solo `job` e `seed`; la risposta `/api/events/{job}` non espone `prompt_id`. Il nome del branch, il seed, il titolo del lavoro e il numero di righe nella coda non identificano un'esecuzione.

Lasciare `verified_stack=False` e la cella S vuota finché il processo realmente in ascolto sul PC non soddisfa queste condizioni.

1. Il watcher riceve nello stesso esito di generazione locale l'ID del job KURA e l'esatto `prompt_id` restituito da ComfyUI al bridge. Una modifica minima al bridge v2 può restituire al watcher `data["prompt_id"]` insieme a `job_id` e `seed`, usando i dati che già salva in `JOBS[job_id]`. I due ID restano sul PC.
2. La versione di ComfyUI effettivamente avviata accetta un interrupt mirato con un `prompt_id`, ignora gli ID non in esecuzione e consente di distinguere l'evento di interruzione dello stesso ID nella sua cronologia. Verificare il processo e la versione caricata prima dell'abilitazione e dopo un aggiornamento. Nella configurazione del watcher la destinazione deve essere il motore locale verificato sulla porta 8188.

## Punti di integrazione

- All'avvio, aprire `RenderStop(percorso_sqlite, verified_stack=...)` nel thread che già controlla i render. L'abilitazione deriva esclusivamente dalla verifica dell'installazione locale.
- Subito dopo la risposta positiva di generazione, chiamare `record(id_richiesta, job_kura, prompt_comfy)`. Se restituisce `False`, lasciare S vuota. La coppia è immutabile anche dopo un riavvio.
- Nel normale ciclo del render, rileggere la stessa riga del foglio per ID. Con `prompt_for(id_richiesta)` si recupera l'ID locale dopo un riavvio. Passare a `poll(id_richiesta, stato, valore_S, queue, history)` il JSON di `GET /queue` e, se serve riconciliare uno stop richiesto, di `GET /history/{prompt_id}` del motore locale. Per una cronologia non ancora richiesta si può passare un dizionario vuoto.
- Con `offer`, valorizzare S da vuota a `Disponibile` solo se la riga ha ancora lo stesso ID e lo stato `Render in corso`. Con `interrupt`, effettuare una sola POST al motore verificato, percorso `/interrupt`, body JSON esattamente uguale a `decision.payload`. Il modulo riserva l'invio in SQLite prima di restituire l'azione. Disattivare i retry HTTP sulla POST e non usare il percorso KURA `/api/cancel`.
- Con `confirm`, registrare S come `Confermato` e lo stato di annullamento previsto dal portale, aggiornando la riga per ID con controllo dello stato. Completare prima la normale verifica del risultato video. Se il render si è concluso producendo il video, conservare il risultato e il link. Con `none`, proseguire il normale monitoraggio. Una risposta HTTP 200, una richiesta scomparsa dalla coda o un generico errore del bridge non costituiscono conferma.
- Se il watcher si interrompe dopo la prenotazione e prima dell'invio, l'esito resta incerto. Alla ripartenza si riconcilia la cronologia; il modulo non ripete l'interrupt. Una lettura di rete fallita o un database occupato non autorizzano a dichiarare annullato il video. Se la richiesta è già uscita da `Render in corso`, vale l'esito terminale del normale flusso.

Lo stop in esecuzione viene offerto soltanto per un prompt presente nella lista `queue_running`. Il ritiro di una richiesta ancora nel foglio è gestito separatamente dal portale.
