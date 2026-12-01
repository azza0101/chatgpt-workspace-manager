# Ferma render — bozza non attiva

Stato: **NON ATTIVARE**. Il watcher sul PC è stato ripristinato alla versione precedente; la patch è soltanto una proposta.

La build locale ComfyUI espone `/api/jobs/{job_id}/cancel` e la funzione `interrupt_if_running` controlla l'ID e interrompe sotto lo stesso mutex. Il bridge locale restituisce già `job`, `seed` e `prompt_id` e non richiede la patch prevista per la versione storica.

Due simulazioni isolate hanno verificato il comando su A con B intatto, deduplicazione, riapertura del database dopo conferma e completamento prima dello stop. La seconda simulazione ha verificato la conservazione del risultato nella cronologia simulata, ma non ha esercitato il caricamento Drive attraverso il watcher completo. Non sono stati avviati render reali.

Blocco di sicurezza: nel prototipo la lettura del valore di `Stop render` e la scrittura successiva non sono un confronto e sostituzione atomico. Un editor o un altro aggiornamento concorrente possono cambiare il valore tra controllo e scrittura. Non si può dichiarare garantito che un `Richiesto` non venga sovrascritto. Serve una soluzione di aggiornamento condizionato che mantenga anche l'identità della riga in caso di riordino, poi una verifica completa del watcher inclusi riavvio tra prenotazione e invio e completamento con upload. Non usare l'endpoint globale `/interrupt`.

La cartella non contiene credenziali, database o log di produzione. Non applicare la patch alla produzione finché il blocco non è risolto e verificato.

