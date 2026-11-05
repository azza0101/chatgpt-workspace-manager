# ChatGPT Workspace Manager

**v0.6.4 — riconoscimento dell'URL reale dei Progetti e lettura delle chat interne**

L'estensione inserisce una nuova dashboard direttamente in `chatgpt.com`. La chat e le risposte rimangono quelle originali di ChatGPT.

## Funzionalità

- Dashboard personalizzata, sidebar con preferiti, link alle conversazioni, ricerca, tag e note.
- Cartelle e **sottocartelle illimitate**, drag & drop e palette personalizzata per ogni cartella.
- **Importa e sincronizza**: scorre progressivamente il menu nativo e le sezioni espandibili dei Progetti, raccoglie link alle conversazioni, evita i duplicati e prova a collegare le chat ai rispettivi Progetti.
- **Importazione cronologia ufficiale**: legge localmente il file `conversations.json` dell'esportazione dati ChatGPT (o file numerati) e salva solo ID, titolo e data; non importa né memorizza i messaggi. Soluzione alternativa quando lo scorrimento della sidebar non trova tutte le chat.
- **Scansione ogni 24 ore**: un allarme dell'estensione avvisa una scheda ChatGPT aperta; se non esistono schede, l'operazione si ripropone al successivo accesso. Richiede Chrome e ChatGPT attivi e non può garantire una scansione completa se il sito non rende accessibile l'intera cronologia.
- **Mappa a nodi**: grafo delle cartelle e sottocartelle e secondo grafo per le attività. Le linee tra attività sono vere dipendenze impostate dall'utente.
- Task Kanban, priorità, scadenze, dipendenze e backup JSON.
- Possibilità di creare una cartella in Workspace e aprire il modulo ufficiale di ChatGPT per creare il Progetto corrispondente; il salvataggio nativo avviene **solo con conferma dell'utente**.
- Possibilità di aprire una chat in ChatGPT per spostarla nel Progetto nativo dall'interfaccia originale.
- Shortcut `Ctrl+Shift+K` per disattivare la skin e tornare al sito originale.

## Installazione e aggiornamento Windows

Manteniamo il ramo di sviluppo originale `feat/extension-v0.1` per non modificare il tuo percorso di installazione. In PowerShell:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "$HOME\Apps\ChatGPT-Workspace-Manager\scripts\setup.ps1"
```

In Chrome: `chrome://extensions` → **Ricarica** Workspace Manager → ricarica `chatgpt.com` con `Ctrl + R`.

Per importare: **Importa e sincronizza** → **Scansiona adesso**. Per verificare il risultato, controlla i conteggi e le avvertenze, poi apri **Mappe a nodi**. La scansione è interrompibile e non elimina chat se non le ritrova.

## Significato di sincronizzazione

**Da ChatGPT a Workspace (automatico, best effort)**: quando vengono individuati Progetti e chat, crea/aggiorna i collegamenti locali e le cartelle specchio. La scansione non legge il testo dei messaggi.

**Da Workspace a ChatGPT (conferma e UI ufficiale)**: si possono collegare cartelle a Progetti esistenti o aprire la creazione di un Progetto, ma l'utente deve confermarlo su ChatGPT. Gli spostamenti di conversazioni richiedono l'interfaccia nativa, anche perché una chat spostata eredita istruzioni e memoria di Progetto. Non è implementata una scrittura silenziosa o una vera replica automatica bidirezionale.

**Struttura non equivalente**: ChatGPT gestisce Progetti e chat, ma non una gerarchia nativa arbitraria di sottocartelle colorate o task Kanban. Le sottocartelle, i colori e le mappe non sono scritti nei Progetti nativi.

**Limiti di scansione**: ChatGPT può caricare la sidebar parzialmente, richiedere navigazione nei Progetti o cambiare DOM. In questi casi l'importazione è parziale e viene segnalata; non utilizzare il conteggio come prova che non esistono altre chat. Nessun endpoint privato o scraping remoto viene utilizzato.

## Privacy

Tutti i dati organizzativi sono in `chrome.storage.local`, senza backend e senza credenziali OpenAI. I file JSON esportati contengono titoli, URL e note. Non vengono letti i contenuti dei messaggi. L'estensione richiede `tabs` soltanto per trovare la scheda ChatGPT e contattarla in occasione della scansione periodica.

## Sviluppo e test

`extension/skin.js` contiene l'interfaccia, `scanner.js` il rilevamento DOM, `graph.js` i grafi SVG, `background.js` l'allarme. `node tests/static-check.mjs` verifica i contratti statici; i controlli CI non sostituiscono test di integrazione sul tuo account.

PR #1 resta in bozza fino a uno smoke test su Chrome reale.

### Cronologia completa con esportazione ufficiale

In ChatGPT apri **Impostazioni → Controlli dati → Esporta dati**. Quando ricevi lo ZIP, estrai `conversations.json` e premi **Importa e sincronizza → Importa cronologia ufficiale**. La richiesta di esportazione potrebbe richiedere alcuni giorni. Questa operazione locale non sposta chat tra Progetti, non importa messaggi e non crea progetti; aggiunge soltanto link alle conversazioni esportate.

## Novita v0.4: Progetti non rilevati nella v0.3

Il problema principale era che la v0.3 scansionava la vecchia sidebar e non la pagina dedicata **Progetti** di ChatGPT. La v0.4 apre la pagina Progetti in una scheda temporanea in secondo piano e rileva i collegamenti, anche nelle righe cliccabili senza URL esplicito. Poi apre ogni Progetto per tentare di leggere le chat della relativa pagina. Non legge i contenuti dei messaggi e non usa endpoint privati.

**Avviare:** apri Workspace Manager, fai clic su **Scansiona progetti** nella sidebar oppure **Scansiona i miei Progetti** nella dashboard. Durante l'operazione viene mostrato l'avanzamento. Al termine, in **Importa e sincronizza**, compare un resoconto Progetto per Progetto. Le chat vengono associate soltanto se trovate all'interno della pagina del Progetto (o con URL che ne include l'ID). I progetti non raggiungibili, senza URL o con caricamento incompleto vengono marcati come tali; nessuna relazione viene inventata.

**Diagnostica:** clicca **Copia diagnostica** per copiare numero di progetti individuati, esito di ogni Progetto e avvertenze (senza il corpo dei messaggi). Incollalo nella chat di sviluppo se la scansione non trova qualcosa. Non contiene i contenuti delle conversazioni, ma può includere nomi dei Progetti.

La scansione di un sito dinamico non garantisce l'inventario completo. La v0.5.1 tenta di trovare autonomamente la pagina Progetti senza chiedere di aprirla manualmente. Se il DOM di ChatGPT cambia, la diagnostica registra il passaggio fallito. Il primo smoke test reale della v0.5.1 resta da fare.

## v0.5.1 - Skin della conversazione originale

La vista **Chat personalizzata** sostituisce visivamente la sidebar originale con quella del Workspace Manager. Il contenuto centrale, il composer e gli strumenti di ChatGPT restano i componenti veri del sito, non un iframe né un clone. Lo stylesheet dedicato `native-skin.css` si attiva solo quando la vista chat e' aperta; l'estensione conserva un modo di disattivare la skin senza cambiare la conversazione.

Non puo' garantire compatibilita' con tutte le future modifiche del DOM di ChatGPT: se la sidebar originale resta visibile, premi **Copia diagnostica** nella sezione Sincronizzazione e controlla `nativeLayout.sidebarFound`.

## Importazione Progetti senza aprire manualmente Progetti

Ordine di ricerca:
1. Se la pagina Progetti e' aperta in un'altra scheda, l'estensione ne riconosce il percorso senza toccare quella scheda.
2. Se autorizzata una volta la lettura della cronologia, cerca solo indirizzi di pagine ChatGPT con titolo "Progetti"/"Projects", li apre in una scheda temporanea e **verifica** il contenuto prima di usarli. Non invia la cronologia a nessun server.
3. Se non trova un percorso gia' visitato, apre la homepage in una scheda temporanea e usa la navigazione nativa, inclusi gli eventuali menu **Altro/More**.
4. Visita i Progetti rilevati e legge solo i link delle chat presenti nel contenuto specifico di ciascun Progetto.

Per il passaggio facoltativo 2: **Scansiona progetti → Rileva tramite cronologia browser → Autorizza ricerca nella cronologia**. Chrome chiede una conferma una sola volta. La permission `history` non e' concessa in fase di installazione; puoi revocarla nelle impostazioni dell'estensione.

**Diagnostica**: la funzione `Copia diagnostica` include gli esiti delle visite, gli elementi del menu potenzialmente rilevanti, il percorso mascherato e il riconoscimento della sidebar nativa. Non contiene il testo delle conversazioni e maschera gli identificativi degli URL delle chat nei metadati. Il report resta locale finche' non decidi di copiarlo.

## Aggiornamento e verifica

Lo script `scripts/setup.ps1` continua a scaricare aggiornamenti da GitHub, ma Chrome **non aggiorna automaticamente un'estensione non pacchettizzata** dopo un git pull: va premuto Ricarica in `chrome://extensions` e va aggiornata la pagina. La distribuzione tramite Chrome Web Store (anche non in elenco) e' il percorso corretto per gli aggiornamenti automatici senza un helper locale.

CI esegue test di sintassi, manifest, mock browser della scansione e test del layout nativo. I mock NON sono una prova di compatibilita' con le vere pagine dell'account.

## v0.5.2 — pagina Progetti verificata

L'indirizzo effettivo della pagina nativa, comunicato dall'utente, e' `https://chatgpt.com/projects`. Prima di esaminare cronologia e menu, Workspace Manager prova ora direttamente questo indirizzo in una scheda temporanea: **nessuna autorizzazione alla cronologia e nessuna navigazione manuale**. Verifica il contenuto nativo della pagina e riconosce anche un titolo `h2` Progetti. Gli URL delle chat vengono associati a un Progetto solo dopo la visita della relativa pagina.

Il permesso cronologia resta un fallback facoltativo per eventuali cambiamenti futuri di URL. Esegui `node tests/projects-route.mjs` per la regressione funzionale che riproduce la route esatta `/projects`.

## v0.6.0 — Debug Lab senza ricompilazione

Nella sidebar premi **Debug Lab**. Include:

1. **Selettori live**: inserisci un selettore CSS, premi `Esegui selettore` e ottieni quanti nodi corrispondono e una descrizione dei primi 40. Dalla stessa schermata, `Usa nello scanner` salva un selettore alternativo per le righe della pagina Progetti; viene applicato **alla scansione successiva, senza Git pull né ricaricare l'estensione**. `Disattiva override` ripristina il rilevamento integrato.
2. **JavaScript su snapshot isolato**: scrivi codice che usa `snapshot.nodes`, `snapshot.path` e `log()`. Premi `Esegui JavaScript` per vedere il risultato. Il codice viene valutato in una pagina sandbox separata, priva di accesso alle API dell'estensione e al DOM reale di ChatGPT. Il codice viene salvato localmente, ma non viene mai eseguito automaticamente all'avvio.
3. **CSS temporaneo**: inserisci CSS, premi `Applica CSS` per provarlo nella pagina corrente, e `Ripristina CSS` o ricarica ChatGPT per annullarlo.
4. **Registro copiabile**: il pulsante `Copia debug completo` copia la traccia degli ultimi eventi. La schermata **Scansiona progetti** mostra anche la traccia dell'ultima scansione, con i tentativi di navigazione, i nomi dei progetti individuati, il metodo utilizzato (link/riga/selettore personalizzato) e gli errori.

### Sicurezza e privacy

Il JavaScript non viene eseguito nel contesto privilegiato dell'estensione: Chrome Manifest V3 impone una Content Security Policy che lo vieta, mentre la pagina sandbox ha un'origine isolata e non può leggere i tuoi messaggi. Gli snapshot catturano dati strutturali e link con ID mascherati; nelle normali conversazioni non leggono testo o corpo dei messaggi. L'override usa soltanto un **selettore CSS**, mai JavaScript arbitrario.

Un ciclo JavaScript infinito nel sandbox può ancora compromettere temporaneamente la reattività della scheda; evita script non fidati. Il runner ha un timeout di feedback di quattro secondi, ma non equivale a un limite CPU garantito.

L'estensione conserva fino a 150 righe di debug in `chrome.storage.local`. Il contenuto resta sul tuo computer finché non decidi di copiarlo in chat.

### Test

Le CI verificano lo scanner e la sua idempotenza, il percorso canonico `/projects`, il caricamento ritardato della pagina Progetti, l'esecuzione di codice in sandbox, il mascheramento degli identificativi, la compilazione e la skin reversibile. Rimane indispensabile la prova sul browser reale per verificare che gli elementi della pagina Progetti siano riconoscibili nell'account specifico.

## v0.6.1 — Correzione delle righe senza URL

Il log reale della v0.6 mostrava 16 presunti Progetti, ma 4 erano marcatori temporali (\`6 g\`, \`3 s\`, \`4 s\`, \`1 m\`). Il nuovo scanner scarta questi valori e tiene soltanto i nomi sul lato sinistro delle righe Progetto.

La prima lettura può trovare i Progetti senza URL. Per ciascuno prova il clic sul **titolo**, aspetta la navigazione ufficiale e, se non cambia indirizzo, torna all'elenco e prova il **contenitore della riga**. Una volta recuperato l'indirizzo, apre il Progetto e importa soltanto i link alle chat verificabili nella relativa pagina. Entrambi i tentativi sono limitati nel tempo.

**Debug Lab** registra ora i tentativi con il metodo usato e il motivo di fallimento. Se ci sono ancora chat non rilevate, usa **Copia debug completo** e incolla qui le righe \`project-opened\`, \`project-open-failed\` e \`project\`. Non serve inviare il corpo delle conversazioni.

Il test \`tests/project-row-navigation.mjs\` riproduce righe come quelle del browser con etichette temporali, link mancanti e clic React. La CI verifica che gli identificativi delle chat rimangano associati al loro Progetto. Le cartelle errate delle versioni precedenti non vengono cancellate automaticamente, per preservare eventuali modifiche locali.

## v0.6.2 — Click sul componente React effettivo

La diagnostica fornita dall'utente ha identificato `APP REEL` nello SPAN di livello 0 e il componente effettivamente cliccabile nel DIV di **livello 3**: `role="presentation"`, `onclick: true`, larghezza ~995 pixel. Prima il programma cliccava il nome o una riga generica e non apriva il Progetto.

La nuova strategia percorre gli antenati del titolo e cerca il vero `onclick`, privilegiando `role="presentation"`. Il comando `.click()` viene eseguito in una microtask, evitando il precedente setTimeout che i browser possono rallentare nelle schede inattive. Se la pagina cambia, rimangono i fallback sul titolo e sul contenitore.

Il Debug Lab espone `project-opened` e `project-open-failed`, con strategia e `role` dell'elemento. Il test `tests/project-react-ancestor.mjs` riproduce la gerarchia osservata e verifica il cambio URL. I test precedenti conservano i fallback e l'isolamento delle chat per Progetto.

**Nota:** i test sono eseguiti con DOM simulato e non attestano che Chrome accetti il clic sintetico sull'account reale. La verifica della navigazione e dell'URL generato nel tuo browser resta necessaria.

## v0.6.3 — React MAIN world

Il log della versione 0.6.2 ha mostrato `handlerFound:false` anche quando l'analisi del DOM dalla Console di Chrome restituiva `onclick:true`. Questa differenza è compatibile con l'isolamento JavaScript dei content script delle estensioni.

Lo scanner usa ora `chrome.scripting.executeScript` con `world:"MAIN"` per eseguire una funzione predefinita che trova il titolo e il suo antenato `DIV[role="presentation"]` con un vero gestore `onclick`. Non esegue codice JavaScript arbitrario dell'utente in MAIN world: lo script del Debug Lab resta confinato in una sandbox separata.

La prima strategia di navigazione è `main-world`, seguita dalle vecchie alternative `handler`, `leaf` e `ancestor`. Per l'operazione di Chrome sono dichiarati il permesso `scripting` e gli host autorizzati limitati a `chatgpt.com` e `chat.openai.com`. Chrome potrebbe chiedere di confermare i nuovi permessi quando l'estensione viene ricaricata.

I test unitari simulati verificano la lettura dell'handler nel contesto MAIN, il recupero dell'URL dopo il clic, l'importazione della chat associata e la pulizia della scheda temporanea. La conferma sul browser reale è ancora necessaria.

## v0.6.4 — Riconoscimento del suffisso /project

Dallo screenshot reale dell'utente emerge che ChatGPT apre un Progetto su `/g/g-p-IDENTIFICATIVO/project`. Il parser precedente accettava soltanto `/g/g-p-IDENTIFICATIVO`, perciò **dichiarava falliti anche i clic riusciti**. Il nuovo parser accetta entrambi i formati, sia nel coordinatore Chrome sia nel riconoscimento della pagina da parte del content script.

Dopo ogni clic viene registrato anche il percorso osservato, con l'identificativo del Progetto oscurato (es. `/g/g-p-[id]/project`). Così un'eventuale navigazione che usi un percorso differente non verrà più confusa con un clic inefficace.

Durante la lettura della pagina Progetto vengono inoltre mostrati nel Debug Lab i conteggi di link alle chat `/c/`, collegamenti HTML generici e possibili righe: nessun contenuto dei messaggi viene letto. Se lo scanner trova zero conversazioni, questi conteggi aiutano a individuare il tipo di elemento da supportare.

Il test `tests/project-real-route.mjs` copre il percorso effettivo, la navigazione, il collegamento delle chat al rispettivo Progetto, il rifiuto di URL non validi e il mascheramento dell'ID nel registro. La prova sul tuo Chrome reale resta necessaria.
