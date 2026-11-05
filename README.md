# ChatGPT Workspace Manager

Estensione Chrome/Edge per organizzare link a conversazioni ChatGPT in cartelle, mantenendo l'interfaccia originale e senza modificare i dati di ChatGPT.

## Prototipo V0.1

- Pannello laterale tramite Chrome Side Panel
- Cartelle personalizzate
- Salvataggio manuale del link alla chat corrente
- Ricerca locale
- Import/export JSON
- Persistenza locale tramite chrome.storage.local

## Installazione

1. Apri `chrome://extensions` (o `edge://extensions`).
2. Attiva la modalità sviluppatore.
3. Premi **Carica estensione non pacchettizzata** e scegli la cartella `extension`.
4. Apri una conversazione su `chatgpt.com` e premi l'icona dell'estensione.

## Limiti

La V0.1 salva **collegamenti** alle chat, non sposta né modifica progetti o conversazioni native di ChatGPT. Non effettua sincronizzazione cloud, login o scraping. I dati restano nel browser e possono essere esportati come JSON. Nessuna chiave o token va inserito nell'estensione.

## Roadmap

- V0.2: drag & drop, tag e preferiti, multi-selezione
- V0.3: task e Kanban, dashboard
- V0.4: sincronizzazione cifrata opzionale tra dispositivi, autenticazione e backup
- V0.5: collegamenti GitHub con autorizzazione dedicata

## Privacy e sicurezza

Il permesso `tabs` viene usato esclusivamente per leggere l'URL e il titolo della scheda corrente quando l'utente salva una conversazione. Niente accesso ai contenuti delle chat. Export JSON da conservare con cura: include titoli e URL.