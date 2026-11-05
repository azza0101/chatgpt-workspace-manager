# Architettura

## V0.1
Chrome/Edge Manifest V3. Side panel con JS senza dipendenze, storage locale. Nessun backend; nessuna lettura del DOM ChatGPT.

## Evoluzione
UI: sidebar con albero cartelle, drag&drop, board di attività. Data layer: storage locale con migrazioni e schema validato. Sync: servizio separato con identità utente e crittografia, dopo definizione dei requisiti di privacy. GitHub: OAuth GitHub App, autorizzazioni minime, senza memorizzare token dentro il codice. Test: unità e e2e browser.

## Non-obiettivi
Non promettere spostamenti reali tra cartelle o progetti ChatGPT né lettura completa della cronologia tramite API non documentate.