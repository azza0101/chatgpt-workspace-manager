# Release 001 — pronta per approvazione dopo verifica del manifest

Base di produzione: commit 83497abb1db172585605c2426a5aab178eecf8a2, owner Apps Script v18 e Kiwi v19; Code.gs e Studio.html identici sui due deployment. Le modifiche funzionali sono state ricostruite sui sorgenti esportati da quel commit, non copiando integralmente la vecchia candidata.

## Funzioni
- Dettagli per singola versione, letti su richiesta. Brief, SRT, feedback, seed richiesto/effettivo, reference richiesta, prompt fornito, revisione del catalogo se registrata; ricevuta effettiva opzionale con controllo SHA-256 e lista di campi tecnici ammessi.
- Duplica e modifica apre una nuova bozza, senza invio. Conserva seed 0, brief/SRT, feedback, Relay disponibile; non promette replica dei parametri avanzati. Riusa prompt e seed apre la revisione parametrica esistente.
- Catalogo Stile e istruzioni, versioni modificabili e duplicabili, OMNI originale bloccato; tre nuovi set 2D Paper Flat, 2D Paper Cutout e 2D Paper Handmade. Inizializza / aggiungi preset 2D aggiunge solo revisioni mancanti nel catalogo.
- Aggiungi stile al Relay è un'azione esplicita, senza GPT; non aggiunge nuovamente un blocco KURA già presente. I Relay pronti restano immutati se il pulsante non viene premuto. La selezione automatica dei set nei brief e OMNI nativo non vengono abilitati prima della verifica del watcher.
- Validazione preventiva reference Drive; lasciare vuoto continua a usare il percorso predefinito. SRT-only ammesso come input.

## Preservazione
Aggiornamenti.gs, Marca.html, manifest, link, autenticazione e permessi non sono oggetto del manifest. Funzioni esistenti di invio, stop, presenza, polling e preferenze conservate. Durata 15 s e favicon conservate. Nessuna nuova colonna di coda. Nessuna modifica di PC, LAB, database o dati di produzione.

## Limiti
Il publisher Windows per il registro Dettagli generazione non è installato da questa release. Se manca la ricevuta, prompt effettivo e parametri avanzati sono esplicitamente non registrati. Il digest verifica integrità, non prova l'autenticità del produttore. Contratto della ricevuta in RELEASE-001-DRAFT.md. La resa visiva dei preset non è stata collaudata con render reali. Eseguire `node --test test_release_001.cjs` per ripetere i test offline. L'installatore deve verificare versioni e impronte attuali prima di installare; nessun rilascio diretto da questa chat.
