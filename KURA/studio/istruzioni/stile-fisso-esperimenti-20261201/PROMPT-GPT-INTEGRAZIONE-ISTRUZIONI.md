# Richiesta: sezione Istruzioni in KURA Studio

Esamina il portale, il watcher Windows e il workflow ComfyUI effettivamente in uso prima di modificare il sistema. Riutilizza Google e l'integrazione GPT già configurati, SQLite e la coda esistenti. Non cambiare autenticazione, modello, permessi, dati o workflow di produzione senza verifiche.

Materiale di riferimento nel repository privato azza0101/chatgpt-workspace-manager, ramo codex/kura-stop-registro-20261201:
- KURA/studio/istruzioni/plugin-omni-originale-2.5.7/ contiene il plugin originale completo.
- KURA/studio/istruzioni/stile-fisso-esperimenti-20261201/ contiene workflow salvato, stili e prove.

Voglio nella GUI una sezione ISTRUZIONI in italiano per vedere, creare, duplicare, modificare e salvare set con nome, per esempio OMNI originale, OMNI short e Stile fisso KURA. I set devono essere recuperabili e riutilizzabili dall'app anche dopo un riavvio, senza dipendere da GitHub. Mostra una descrizione chiara e una selezione singola del set per ogni nuova richiesta; nella revisione consenti di mantenere il set precedente o sceglierne un altro. Mantieni intatta una copia originale Omni, duplicabile.

Quando l'utente invia una richiesta, fissa identificativo, nome, versione e copia esatta del testo scelto: lo snapshot va conservato in SQLite insieme alla versione del lavoro. Una successiva modifica del set non deve alterare lavori già inviati, in coda o completati. Il portale e il watcher devono concordare sullo stesso snapshot anche se il PC è spento, gli utenti modificano il set contemporaneamente o il foglio viene riordinato. Preserva idempotenza e versioni.

Distingui chiaramente due cose: istruzioni creative usate da GPT per trasformare SRT e brief in prompt; stile fisso inserito nel prompt che arriva a ComfyUI. Salva e mostra la versione applicata di entrambe. Per testo già pronto e revisioni puramente parametriche preserva l'attuale percorso senza chiamate GPT. Evita doppie istruzioni di stile o contraddizioni quando arriva un prompt completo: definisci un comportamento chiaro e visibile, senza modificarlo silenziosamente.

Verifica il parser effettivo: Omni nativo e Relay sono formati diversi. Supporta solo il percorso verificato e segnala con chiarezza eventuali incompatibilità prima del render. La versione di prova del workflow Comfy salvato non è automaticamente il workflow del watcher: controlla l'integrazione reale prima di dichiararla funzionante.

Preferenze artistiche: formulazioni visive positive; indicare parole esatte e oggetto quando serve testo. Evita che le istruzioni generiche nominino oggetti che il modello può inserire spontaneamente. La reference di Giulia può contenere marchi: preserva il ruolo di stile o identità previsto per la scena.

Come funzionalità opzionale, valuta esportazione/sincronizzazione verso il repository GitHub privato: preferire salvataggio locale come fonte di verità e sincronizzazione manuale o esplicitamente autorizzata, con revisione dei cambi. Indica come si risolvono conflitti e cosa accade offline. Non inviare token, file privati, log o database al repository; non aggiungere credenziali al portale. Non introdurre servizi permanenti, API a pagamento o LLM locali.

Mantieni i lavori precedenti, i permessi e lo stop render. Prepara una soluzione reversibile e controlli locali su creazione, modifica, selezione, snapshot, riavvio, deduplicazione e zero chiamate GPT per i percorsi previsti. Nessun render di prova; usa un lavoro reale solo dopo aver verificato la compatibilità. Prima di pubblicare il portale o attivare nuovi servizi, dimmi cosa è pronto e cosa cambia.
