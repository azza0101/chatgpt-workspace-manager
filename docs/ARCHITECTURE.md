# Architettura v0.3

- Manifest V3, content scripts isolati: `scanner.js`, `graph.js`, `skin.js`.
- `skin.js`: store locale con migrazione v0.1 → v0.2 → v0.3. Folder nesting, color, link ai Progetti ufficiali, task con dipendenze, grafo SVG.
- `scanner.js`: browser DOM-only, scorrimento progressivo e limitato della sidebar, pulsanti "mostra altro" individuati, sezioni Progetti espandibili, deduplicazione. AbortController e feedback. Non esegue network.
- `background.js`: Chrome alarms ogni 24h e invio messaggio a una scheda ChatGPT, oppure pendente per la prossima visita. Nessuna scansione quando Chrome è chiuso.
- `graph.js`: layout deterministico delle cartelle e dei task, SVG no CDN né librerie.
- Privacy: nessuna lettura del corpo chat e nessuna API privata.
- Coerenza: ordinamento e cartelle locali sono distinti dai Progetti nativi. Progetti nativi possono essere rispecchiati, ma write-back viene avviato con conferma dell'utente nell'interfaccia ufficiale.
- Limite: scorrimento di sole sezioni caricate nella pagina. Nessuna scansione completa garantita, nessun accesso all'archivio nativo non visibile.
- TODO: test end-to-end con fixture DOM per le variazioni della sidebar; regole di risoluzione conflitti e sincronizzazione cloud tra PC.