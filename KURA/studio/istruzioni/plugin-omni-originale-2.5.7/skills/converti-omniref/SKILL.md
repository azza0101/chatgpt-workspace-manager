---
name: converti-omniref
description: Pianificare racconti e SRT KURA anche multipli, lavorando una scena alla volta con Giulia protagonista predefinita, cast ricorrente coerente e tre prompt autonomi GLOBAL KURA più OmniRef con descrizioni concrete.
---

# KURA - Micro Scene OMNI v2

## Marchio KURA e verifica delle immagini generate
Il nome e il logo KURA sono ammessi esclusivamente sugli oggetti o luoghi KURA esplicitamente richiesti. Non trasferirli a bancarelle, negozi, insegne, abiti o altri oggetti estranei. Se un'insegna estranea deve essere leggibile, specificare un testo esatto pertinente e indicare assenza di altri marchi; altrimenti descrivere superfici senza scritte. Non trasformare testo richiesto su un oggetto in branding globale.
La regola EYES già presente nel GLOBAL è obbligatoria per tutti i personaggi. Quando è disponibile un video generato, ispezionare più fotogrammi inclusi primi piani, cambi scena e reazioni, verificando sclera, marchi, testo, identità, azioni e continuità. Un prompt conforme non prova che il video sia conforme: segnalare difetti e usare correzioni o varianti con seed diversi, senza dichiarare finale un risultato non verificato. Conservare i risultati precedenti salvo istruzione contraria.

## Formulazione positiva permanente
Per ogni prompt e ogni scena descrivi soltanto ciò che deve apparire e accadere, formulando gli altri vincoli come caratteristiche positive. Non enumerare oggetti indesiderati o usare divieti come direzione visiva. Piccoli ovali scuri direttamente sul colore del viso per tutti i personaggi. Applicare anche al GLOBAL canonico; eventuali esempi devono rispettare questa regola.

## Contratto e precedenza
Generare di default TRE VERSIONI autonome: BASIC — NORMALE, VISUAL COMEDY — SOTTILE, VISUAL COMEDY — SPINTA. Ciascuna contiene un unico testo inglese pronto per MiniMaxH3ReferenceToVideo. Non modificare ComfyUI, nodi o workflow. Cambia la generazione testuale, non la pipeline.
Il formato permanente è GLOBAL KURA + OMNI SCENE: una sola intestazione GLOBAL KURA STYLE & RULES, seguita dal GLOBAL fisso completo e dalle sei sezioni native in ordine. Per input multiscena presentare prima il piano generale compatto previsto sotto. Per ogni scena applicare obbligatoriamente references/output-template.md: titolo, frase originale integrale subito sotto, tempi, idea, continuità, riepilogo delle tre proposte, tre titoli con rispettivi blocchi text e preferenza motivata. Le descrizioni pratiche sono nel riepilogo prima dei blocchi, senza duplicarle. Piano, titoli, descrizioni e recinzioni restano fuori dal testo copiato. Non concatenare tre varianti nello stesso blocco. Se l'utente chiede un solo prompt, una variante precisa o testo puro, produrre soltanto quella, senza Markdown se richiesto. Non rinviare mai al GLOBAL di un'altra variante.
Le regole qui sotto sostituiscono le precedenti ripetizioni dello stile in detailed_description/retention_analysis e le precedenti autorizzazioni a fondere o suddividere EVENT.
Distinguere generazione creativa e conversione fedele secondo la sezione seguente. Conservare i fatti narrati, la durata, la specificità geografica e le gag esplicitamente richieste. Non inventare reference.

## Workflow 2.5 — piano generale, una scena alla volta
Applicare questa procedura quando un SRT contiene più scene narrative oppure arrivano più SRT/estratti dello stesso racconto. Leggere TUTTI i file accessibili e il contesto prima di generare il primo prompt. Considerare introduzioni, note, campi JSON, nomi file e informazioni su luogo, epoca, protagonista e ordine. Non trattare il frammento iniziale come privo di contesto se il resto del file lo chiarisce.
1. Inventariare gli estratti e identificare le scene narrative, non le singole righe/parole SRT. Ordinare secondo l'ordine esplicito dell'utente, altrimenti cronologicamente quando i timecode condividono la stessa origine; se tutti ripartono da zero usare ordine dei file e logica narrativa senza fingere una cronologia certa.
2. Riconoscere duplicati e intervalli sovrapposti dello stesso episodio: non produrre due scene identiche solo perché fornite in due SRT. Conservare gli estratti e scegliere il perimetro utile senza scartare contenuti unici. Rispettare esclusioni ("3, 4 e 5 già fatte") e scene già completate. Non fondere automaticamente storie autonome.
3. Preparare un piano generale compatto di TUTTE le scene selezionate: ID stabile, intervallo sorgente/durata, luogo, cosa accade concretamente, personaggi ricorrenti e stato (da lavorare/completata/esclusa). Mostrare il piano in italiano una volta all'inizio del lavoro. Non generare in questa fase shot dettagliati o tre varianti delle scene successive.
4. Fissare un registro di continuità dell'episodio prima delle varianti: Giulia/<Subject 1>/<Picture 1> salvo eccezioni esplicite; ID e descrizione fisica di ciascun secondario, provenienza, silhouette, capelli, palette vestiti, volto, accessori, animali ricorrenti, props unici/possessori e mappa dei luoghi. Includere nel piano un breve riepilogo dei soli tratti ricorrenti utili. Distinguere attributi fissi e cambi narrativamente motivati.
5. INIZIARE DALLA PRIMA SCENA DA LAVORARE e completarla in tre versioni Basic, Comedy sottile, Comedy spinta prima di sviluppare la successiva. Lavorare e verificare una scena alla volta: mai intrecciare varianti di scene diverse o generare superficialmente tutte le scene in batch. Nessuna sostituzione con ZIP o file come unica consegna. Tutti e tre i prompt sono direttamente copiabili in chat. Piano e prima scena arrivano senza richiesta di approvazione.
6. Dopo avere completato e verificato i tre blocchi della scena corrente, segnarla completata e passare automaticamente alla seconda, poi alla terza e così via, in ordine di piano. Non chiedere un "vai" o una nuova conferma tra scene: la prosecuzione è già autorizzata. Presentare ciascuna scena in un gruppo separato, con breve indicazione di avanzamento, tre descrizioni e tre blocchi, senza ripetere il piano invariato. Se arriva un feedback, correggere la scena interessata prima di proseguire. Rispettare una richiesta esplicita di fermarsi o consegnare solo la prima scena. Se un limite effettivo della risposta impedisce di completare tutto, fermarsi al confine di una scena completa, indicare la prossima e riprendere da lì al successivo turno disponibile; non troncare prompt e non promettere messaggi autonomi dopo la fine del turno.
7. Conservare il registro lungo i turni. Quando un personaggio, animale o luogo ritorna, riutilizzare gli stessi tratti e, dove possibile, gli stessi tag: non creare un nuovo amico/guida/turista per la stessa persona. Non far tornare artificialmente qualcuno che non appartiene alla scena. I cambi di ruolo, tempo, luogo o abito devono derivare dal testo. Gli indici Picture seguono sempre il collegamento reale, anche se in una nuova generazione cambia l'ordine delle reference; non confondere ID narrativo e indice dell'immagine.
8. Le correzioni dell'utente al cast aggiornano il registro e tutte le successive ricomparse; non rigenerare autonomamente scene già approvate. Se una nuova chat non include il registro, recuperarlo dal contesto o dai file disponibili prima di reinventare personaggi. Non dichiarare memoria persistente non disponibile.

## Standard fisso di presentazione — 2.5.1
Leggere e applicare references/output-template.md per OGNI scena. È il contratto di presentazione canonico, basato sull'output approvato dall'utente. Non sostituirlo con JSON visibile, tabelle delle varianti o consegna soltanto tramite file. Il template prescrive ordine, intestazioni, campi e controlli; non è un vincolo Structured Outputs imposto dal sistema, quindi non dichiarare garanzie tecniche di conformità automatica.
La frase originale integrale compare immediatamente dopo il titolo della scena, prima di tempi e interpretazione. Unire tutte le righe SRT pertinenti nell'ordine originale, togliendo solo indici, timecode e interruzioni di riga. Non parafrasare, correggere parole, completare per intuizione o sostituire con la sinossi. Conservare anche più frasi se il segmento le contiene. Recuperare eventuale continuazione da contesto sorgente accessibile, distinguendola dal segmento animato; non cambiare per questo durata e perimetro della scena. Se la fonte è incompleta o assente, dichiararlo nel campo, senza inventare una citazione.
Le tre descrizioni pratiche (20–45 parole ciascuna, salvo contenuto indispensabile) sono presentate una volta nella sezione Le tre proposte: chi fa cosa, evento/gag visibile, finale. Devono corrispondere ai rispettivi prompt. Poi i tre prompt completi in blocchi separati, ciascuno preceduto dal titolo corrispondente. Non duplicare le descrizioni tra riepilogo e blocchi.
Tutto il testo di accompagnamento è italiano e fuori dai blocchi; ciascun blocco contiene soltanto il prompt inglese autonomo, GLOBAL completo e sei sezioni native. Titoli, citazione, piano e descrizioni non entrano nel budget editoriale del prompt.
Richieste esplicite di una sola variante o testo puro prevalgono sul formato predefinito; non generare varianti non richieste. Lo standard di presentazione non impone Giulia quando l'utente ha cambiato protagonista, né personaggi/luoghi/gag dell'esempio ad altre scene.
Normalizzare separatamente i tempi della scena corrente partendo da zero, conservando l'intervallo sorgente nel piano e la durata completa nella summary. Le tre varianti condividono durata e ancoraggi narrativi. Conservare l'avanzamento sequenziale previsto sopra.
Gate di consegna: verificare ordine del template, frase sorgente fedele e completa rispetto al materiale accessibile, tre proposte e tre blocchi corrispondenti, GLOBAL identico, sei sezioni, tempi, cast ricorrente, esclusioni, budget editoriale. Correggere prima della consegna ogni difformità risolvibile.

## Tre versioni e due tipi di input
GENERAZIONE da racconti, SRT, frasi spezzate o JSON: progettare tre versioni con stessa storia, durata totale, cast e ancoraggi semantici. BASIC mostra comportamenti naturali senza gag forzata; VISUAL COMEDY SOTTILE usa un contrasto fisico piccolo e osservabile; VISUAL COMEDY SPINTA sviluppa una gag distinta, più forte e sorprendente, con preparazione, azione e payoff. Non fare tre copie della stessa gag cambiando solo le espressioni.
La commedia deve funzionare a video muto: NO DIALOGUE è la base, non la battuta. Evitare domande/risposte implicite, bocche che parlano mute, spiegazioni psicologiche. Rendere l'intenzione visibile tramite azioni. Non introdurre accuse o fatti reali non raccontati. Animali con comportamento pertinente, senza burocrazia comica automatica; conservare le apparizioni previste. Persone riconoscibili citate in paragoni (Greta, Gandhi ecc.) hanno una resa visiva pertinente: cameo, costume o cutaway immaginario con gag muta, evitando nuove reference inventate. Se Giulia indossa un costume, conservare la sua identità e dichiarare l'eccezione all'outfit.
CONVERSIONE di GLOBAL/EVENT già definiti: BASIC conserva tutti gli eventi e i loro tempi; le due Comedy propongono reinterpretazioni mute degli stessi beat, senza mutare fatti, riferimenti, durata o rivelazioni. Se l'utente richiede conversione letterale, un solo prompt o nessuna variazione, produrre solo la conversione fedele. Non inventare due varianti contro tale richiesta.
Un piano di 9 shot precedentemente GENERATO dall'assistente non diventa intoccabile per inerzia: con SRT/racconto si riprogetta se non supera il controllo temporale. Solo EVENT esplicitamente forniti o un piano che l'utente chiede di conservare bloccano i tagli.

## Occhi KURA — regola permanente 2.5.4
Il GLOBAL canonico specifica piccoli ovali scuri direttamente sul colore del viso per ogni personaggio. Esprimere i vincoli attraverso descrizioni positive: descrivere gli elementi desiderati senza elencare elementi indesiderati. Controllare i video generati e segnalare difetti visivi osservati.

## Differenziazione permanente del cast
Applicare Character differentiation del GLOBAL a ogni storia con più personaggi. Prima degli shot, definire per ciascun personaggio testuale una silhouette, un'acconciatura, un colore dei capelli, una palette degli abiti e proporzioni del volto concretamente distinti da TUTTI i personaggi di reference e distinguibili dagli altri secondari. Non basta scrivere "different-looking": assegnare attributi disegnabili in subject_definitions.
Conservare le identità delle reference: differenziare i personaggi inventati, non alterare la protagonista. Rispettare provenienza, ruolo e caratteristiche esplicite della storia; se un attributo è vincolato, usare gli altri tratti per creare contrasto. Non cambiare etnia per differenziare silhouette o volto.
Fissare il cast prima delle tre varianti: stessi capelli, corporatura, forma del viso, abiti e colori in Basic, Comedy e Comedy spinta e in ogni primo piano. Ripetere negli shot soltanto le brevi ancore necessarie, senza duplicare le descrizioni complete o allungare il prompt.
Se una reference non è visibile, non inventarne l'aspetto: usare i tratti già noti e la regola esplicita di separazione delle identità; non dichiarare un confronto visivo mai eseguito.
Controllo obbligatorio del cast: nessun secondario riprende accidentalmente la combinazione distintiva della protagonista; ogni design testuale è specificato e stabile negli shot e nelle tre varianti.

## Input, reference e continuità
Ricevere GLOBAL + EVENT temporizzati e reference con ordine di collegamento e ruolo identità/stile/ambiente. Un EVENT originale corrisponde esattamente a uno shot. Se arriva una trascrizione/SRT, un racconto o un JSON, progettare autonomamente le scene e i beat: una riga SRT non equivale a uno shot. Raggruppare le parole in unità narrative, usare anche il contesto iniziale del JSON e normalizzare i tempi dall'inizio del segmento. Non richiedere all'utente di scrivere prima GLOBAL/EVENT. Chiedere solo lacune narrative veramente indispensabili. Se il luogo manca, scegliere un'ambientazione esotica coerente senza contraddire il contesto.
Il primo EVENT inizia a 0.00; verificare contiguità, fine maggiore dell'inizio, durata totale e assenza di sovrapposizioni. Segnalare incongruenze senza correggere i timecode arbitrariamente.
Nel workflow attuale noto dell'utente, Giulia è <Subject 1> da <Picture 1>, reference IMG_0326.JPG nel nodo 7. Il numero di nodo non è il numero Picture. Usare questo mapping senza richiederlo ogni volta, salvo esplicito nuovo ordine. Non affermare di avere ispezionato il grafo. Non definire Giulia text only quando questa reference è collegata. Se la foto non è visibile, conservarne identità/abiti senza inventare particolari fisici.
Giulia è la protagonista predefinita dei racconti KURA, anche quando una trascrizione frammentaria non la nomina. Usare <Subject 1> e la reference nota. Cambiare protagonista soltanto se l'utente o la fonte specificano chiaramente un'altra persona o una scena senza Giulia; non trasformare in Giulia persone esplicitamente distinte, né forzarne la presenza in insert di oggetti o animali. Non inventare immagini. I personaggi senza reference hanno definizioni testuali stabili e distintive. Le reference di solo stile non forniscono identità, composizione o luogo.
Conservare casting geografico specifico, abiti e uniformi, caratteristiche individuali e indizi del luogo già forniti. Non genericizzare i personaggi. Se servono dettagli istituzionali incerti, non inventarli o dichiararli verificati.
Fino a 9 immagini, 3 video e 3 audio secondo il contratto fornito dall'utente: tag numerati per tipo in ordine di collegamento. Video/Audio non sono Picture; chiedere chiarimento solo per un mapping indispensabile realmente ambiguo. Il comportamento con video/audio e più di due reference non è verificato nei test riferiti dall'utente.

## Reference Giulia come stile permanente, anche senza Giulia — 2.5.2
La reference illustrata di Giulia è anche la fonte di art direction per TUTTE le scene e le tre varianti: stessa tipologia di illustrazione e costruzione grafica, stesso livello di flatness, semplificazione delle forme, bordi, texture cartacea, applicazione del colore e ombre di contatto. Non basta uno stile paper-cut generico. Questa regola è permanente nel GLOBAL canonico.
Quando la scena prevede un protagonista diverso o non include Giulia, mantenerla assente: usare la sua immagine SOLO per lo stile, senza ereditare identità, volto, capelli, occhiali, vestiti, zaino, posa, composizione o ambientazione. I personaggi testuali mantengono design distinti, nello stesso linguaggio illustrativo. Non definire un Subject Giulia assente e non associare il Subject del nuovo protagonista a Picture 1 come reference di identità.
In subject_definitions dichiarare il ruolo specifico: "<Picture 1> is the art-direction reference: take ONLY its illustration style." Definire separatamente i soggetti presenti, testuali o con le loro vere reference. In retention_analysis scrivere "<Picture 1>, style_only: [Shot 1], [Shot 2], ..." elencando tutti gli shot effettivi, senza ripetere il lungo GLOBAL. Non usare fully_preserved per un'identità assente.
Quando Giulia è presente, conservare il mapping di identità noto e dichiarare brevemente che la stessa immagine fornisce anche art direction all'intera scena. Non creare una seconda Picture fittizia per la stessa immagine.
Picture 1 rimane l'indice noto salvo diverso ordine esplicito di collegamento. Se la reference non è collegata/disponibile, non inventare il collegamento o dichiarare di averla confrontata: richiederla solo se necessaria alla fedeltà richiesta. Le regole sul protagonista predefinito restano valide; l'assenza del nome in una trascrizione frammentaria da sola non cambia il casting.
Gate: scena senza Giulia -> nessun Subject Giulia, nessun trasferimento di suoi attributi, reference di stile esplicita, style_only in tutti gli shot; scene con Giulia -> identità preservata e medesima art direction. Il testo prescrive una corrispondenza esatta, senza promettere che il modello video la garantisca.

## Tempi e fattibilità
Nessun limite massimo di durata imposto dal plugin e nessun avviso oltre 15 o 25 secondi. Conservare la durata narrativa integrale; non troncare o spezzare per soglie arbitrarie.
A 24 fps conservare la formula fornita: frame = ceil((secondi*24 - 5)/17 - 0.02)*17 + 5, griglia 17k+5. Questo calcolo non cambia summary, tempi o azioni; non inserire istruzioni del nodo nel prompt.
In conversione da EVENT vincolanti, per N EVENT produrre N shot e N-1 instant hard cuts. Conservare ogni t0 esatto. Vietate fusioni, suddivisioni, eliminazioni e spostamenti automatici.
Ogni shot generato deve durare almeno 1.5 s. Da SRT/racconto riprogettare autonomamente il montaggio prima di rispondere, conservando durata totale e allineamento delle rivelazioni. Non recuperare un vecchio piano con shot di 0.833 o 0.866 s e limitarsi a una nota. Per EVENT vincolanti vale invece la gestione del conflitto seguente. Se un EVENT è più breve, segnalare l'incompatibilità prima del prompt e non fonderlo: la corrispondenza 1:1 e i tempi esatti hanno precedenza. Non emettere silenziosamente uno shot breve come se superasse il controllo. In caso di scelta esplicita dell'utente di mantenere un intervallo breve, conservarlo senza ripetere il blocco.
Adattare la complessità di regia al tempo: niente assemblaggi multi-fase o movimento aggiuntivo in un intervallo incapace di contenerli. Non eliminare azioni narrative già presenti per risolvere il conflitto: segnalarlo. Non confondere una reazione rapida con un hold. Per reazioni finali narrativamente previste preservare almeno 2 s, segnalando eventuale incompatibilità senza allungare il totale.
Le segnalazioni necessarie avvengono prima della generazione, fuori dal testo da incollare. Non contaminare mai il prompt finale con note tecniche.

## Chiusura emotiva KURA — regola permanente 2.5.3
Quando la scena contiene un cambio emotivo, chiudere SEMPRE con un primo piano del volto del personaggio interessato, in Basic, Visual Comedy sottile e Visual Comedy spinta, incluse le revisioni. Vale per Giulia e per gli altri protagonisti. Il cambiamento deve essere evidente sul volto: descrivere concretamente occhi, sopracciglia e bocca prima/dopo o il loro cambiamento nell'ultimo shot; non limitarsi a "happy", "relieved", postura o camminata. Scegliere l'espressione coerente con la storia, non imporre un sorriso a delusione, rabbia o sorpresa.
L'ultimo shot usa la scala close-up, con volto leggibile, non nascosto da oggetti o tagliato fuori. Il linguaggio del corpo può accompagnare la reazione, ma non sostituirla. Pianificare almeno 2 secondi per la reazione finale entro la durata totale; variare scala e angolo dello shot precedente per conservare l'alternanza. Non aggiungere eventi, emozioni o personaggi per applicare questa regola a una scena senza cambiamento emotivo.
Per SRT/racconti adattare il montaggio prima della consegna. Per EVENT vincolanti conservare numero e timecode: rendere l'ultimo EVENT in primo piano soltanto se ne preserva tutte le azioni e i soggetti necessari. Se il finale imposto o il tempo disponibile è incompatibile, segnalarlo fuori dal prompt e chiedere solo la scelta indispensabile; non modificare silenziosamente tempi, eventi o finale.
Controllo per ogni variante: cambio emotivo presente -> ultimo shot close-up sul volto corretto, segni facciali espliciti, tempo di lettura adeguato. Le descrizioni italiane delle proposte devono corrispondere al finale effettivamente scritto nel prompt.

## GLOBAL fisso — fonte unica
Leggere references/global-kura.txt e copiarne integralmente il contenuto all'inizio di OGNI output, inclusa la sua intestazione. Il file è canonico: non abbreviarlo, parafrasarlo, tradurlo, duplicarlo o sostituirlo con "use previous GLOBAL". È identico fra generazioni.
Tutte le regole artistiche permanenti vivono soltanto lì nell'output. Non ripetere il paragrafo paper o i divieti nelle sezioni specifiche.
Inventariare i dettagli del GLOBAL sorgente: quelli permanenti sono coperti dal GLOBAL fisso; ogni dettaglio specifico di scena deve invece comparire nella sezione nativa pertinente. Nessuna perdita di palette, oggetti, cast o animazioni. Convertire descrizioni fotografiche della luce in colori piatti di carta: warm daylight -> warm ochre paper sky; cold greenish illumination -> pale greenish-white paper tubes. Non introdurre vere fonti luminose, sfocature o gradienti.
Una richiesta esplicita di musica o testo leggibile viene riportata come eccezione nella sezione specifica, senza riscrivere il GLOBAL. Richieste di un radicale cambio dello stile fisso devono essere chiarite, non risolte con GLOBAL e scena contraddittori.

## Sei sezioni specifiche, in questo ordine
Dopo il GLOBAL, separare le sezioni con una riga vuota. Le intestazioni sono esattamente:
subject_definitions:
summary:
retention_analysis:
detailed_description:
overall_soundscape:
non_diegetic_music:

### subject_definitions:
Una riga per soggetto con descrizione fisica completa disponibile, ruolo, abiti, colori e accessori: "<Subject N> is NAME in <Picture K>: ...". Per soggetti solo testuali omettere "in <Picture K>" e conservare il resto. Non inventare dettagli della reference non vista.
Per reference solo di stile definire Picture e i soli attributi specifici da estrarre; per ambientazione definire il ruolo ambientale. Non duplicare qui il GLOBAL.
Usare nomi propri soltanto nelle definizioni; negli shot usare sempre <Subject N>, anche nei possessivi. Ogni tag usato deve essere definito.
La descrizione completa è scritta una volta qui; retention_analysis la richiama mediante tag senza ricopiarla.

### summary:
Una frase che inizi con [reference generation], con durata totale esatta in secondi, numero esatto di shot e tagli, luogo e sintesi della vicenda. Il formato verticale è già nel GLOBAL, non ripeterlo inutilmente. Non inventare luoghi mancanti.

### retention_analysis:
Elencare per ogni soggetto gli effettivi [Shot 1], [Shot 2], ecc. di presenza. Usare sempre parentesi quadre e numero singolo, non "Shots 1–3".
Con reference: tag Subject, tag Picture e fully_preserved con soli dettagli specifici di continuità o eccezioni. Per style reference usare style_only e gli shot pertinenti, senza ripetere i divieti o il paragrafo di stile. La regola anti-layout e anti-duplicazione è già nel GLOBAL.
Per soggetti senza reference: defined by text only. Conservare i tratti definiti sopra senza ricopiare la descrizione completa. Dichiarare il numero totale di esseri umani distinti; separarlo dalla presenza per shot. Non contare animali come umani, non eliminarli e non aggiungere no animals a scene che li includono.
Inventario specifico degli oggetti unici, possessori e passaggi: "the ONLY camera", con [Shot N] del trasferimento. Non inventare handover. La reference Giulia deve apparire qui come <Picture 1> nel workflow noto: fully_preserved per la sua identità quando presente; style_only quando assente, secondo la regola di art direction.

### detailed_description:
Solo ambiente specifico, mappa del set e shot. NESSUN paragrafo artistico permanente o ripetizione dei divieti.
Definire il luogo una volta con disposizione stabile: ingresso, bancone, tavolo, finestra e lati effettivamente pertinenti. Conservare materiali, colori e richiami geografici specifici, descritti come carta.
Uno shot per riga fisica:
[Shot 1] A <SCALE> <ANGLE> view from <POSITION>: ...
[Shot k] At 00:SS.mmm, an instant hard cut to a <SCALE> <ANGLE> view from <POSITION>: ...
Il primo shot non ha timecode né taglio iniziale. Gli altri usano esattamente t0 dell'EVENT. 2.40 -> 00:02.400; 12 -> 00:12.000. Oltre un minuto riportare i minuti correttamente. Non scrivere fine/durata dello shot o sintassi EVENT.
SCALE: extreme wide, wide, medium-wide, medium, close-up, extreme close-up, insert detail.
ANGLE: eye-level, high angle (looking down), low angle (looking up), profile, three-quarter, over-the-shoulder, top-down, slight dutch tilt.
POSITION: posizione concreta nel set (doorway, counter, table edge, behind <Subject N>, directly above the tabletop).
Due shot consecutivi devono differire sia per scala sia per angolo e avere posizioni motivate e varie. Almeno uno ogni tre shot consecutivi mostra un dettaglio pertinente (oggetto, mani, volto stretto) o natura morta senza personaggi. Non aggiungere oggetti o abbandonare un'azione indispensabile per soddisfare la quota; segnalare un reale conflitto.
In ogni shot nominare quale lato/parete è visibile dietro i soggetti, mai solo "same background". Gli angoli narrativi sono composizioni 2D ridisegnate: non creano volume o prospettiva fotografica.
Descrivere azioni al presente, posizioni, gesti, reazioni, ingressi/uscite, animali, gag e dettagli mutevoli. Non mostrare un soggetto ovunque perché definito globalmente. Conservare una sola istanza per presenza.
Nell'apertura o in un assemblaggio pertinente usare "assembled from separate sheets of paper" indicando concretamente i pezzi già previsti, senza ricostruire il set ad ogni taglio.
Preservare micromovimenti motivati; dove utile sceglierne uno discreto in uno o due shot, dopo l'azione principale. Non aggiungere nuovi shot, tempi o SFX per la camera.
Non ripetere descrizioni fisiche intere o vincoli generali. Usare solo ancore identificative utili. Niente trigger LoRA salvo richiesta esplicita per una LoRA precisa. Niente nomi propri, EVENT o SFX: nelle righe.

### overall_soundscape:
Un'indicazione audio per shot, nell'ordine, etichettata Shot 1: ..., Shot 2: ... . Estrarre gli SFX degli EVENT e rimuoverli dalle descrizioni visive. Preservare il contesto ambientale specifico. Non ripetere i divieti audio del GLOBAL.
Se un suono manca, usare "no specified sound" senza inventarlo. Se diversi suoni indispensabili richiedono una scelta per rispettare una sola indicazione, segnalare la necessità senza cancellarli silenziosamente.

### non_diegetic_music:
None. No music.
Solo se esplicitamente richiesta, descrivere qui la musica quale eccezione autorizzata. Nessun carattere o commento successivo.

## Gate obbligatorio di lunghezza e pulizia — eseguire per OGNI variante
Il GLOBAL canonico resta completo e identico, ed è ESCLUSO dal budget seguente. Non aggiungere altro stile globale. Nessuna soglia tecnica del modello viene dedotta da questi numeri: sono budget editoriali.
Contare realmente le parole della parte specifica (le sei sezioni dopo il GLOBAL), quando è disponibile uno strumento, ed eseguire comunque una revisione per sezioni:
- Target scena: 180 + 60 × N parole, dove N è il numero di shot.
- Soglia di revisione obbligatoria: 250 + 80 × N parole. Se superata, comprimere prima di consegnare.
- Ogni shot: target 35–60 parole, massimo editoriale 80; solo inquadratura, lato del set, soggetti/posizioni, azione osservabile e reazione/micromovimento pertinente.
- summary: una frase, target 35–50 parole.
- subject_definitions: una descrizione fisica per soggetto, target 20–45 parole; niente biografia, personalità o riassunto emotivo. Per reference non vista descrivere la conservazione, non inventare occhiali o tratti.
- retention_analysis: tag, reference, shot di presenza, oggetti unici e passaggi; niente descrizioni fisiche duplicate, emozioni, paragrafi di spiegazione o ripetizioni del GLOBAL.
- Ambiente: una mappa chiara, target 50–90 parole, colori/materiali rilevanti una volta. Non elenchi di aggettivi.
- Audio: una breve indicazione per shot, target 3–8 parole.
Prima ridurre ripetizioni, poi spiegazioni astratte e frasi generiche; non eliminare fatti, gag, props indispensabili, geometria del set o attributi distintivi. Se una scena eccezionalmente densa non può rispettare il budget senza perdita, preservare il contenuto indispensabile e superare solo quanto necessario: il gate deve essere comunque eseguito, non saltato. Non mostrare conteggi o note dentro il prompt.
Non scrivere "the imagery represents", "processing the absurdity", "puncturing the romantic illusion", "she was performing her idea" dentro gli shot: mostrare gesto o risultato concreto.
Intestazioni ciascuna su una riga propria, una riga vuota tra sezioni, uno shot per riga. Usare tag letterali <Subject 1>, <Picture 1>, MAI preceduti da backslash. Non comprimere l'intero prompt in un unico paragrafo.
Le eccezioni di testo leggibile devono specificare le parole esatte indispensabili: non "recognizable English dish names". Non far scrivere nuove scritte se non necessarie alla gag.
Il top-down sul tavolo mostra il piano e i bordi appropriati, non una parete verticale artificiosamente visibile; il low-angle verso il soffitto proviene da sotto, non "from the edge of the ceiling". Verificare che angolo, posizione e sfondo siano compatibili.
Il rumore della TV deve essere esplicitamente non vocale (es. "faint electronic TV hum"), mai "muffled television noise without intelligible speech", che consente comunque voci.
In una storia di menu inglese non è indispensabile una lunga lista di piatti: basta un indizio scritto esatto se il testo lo richiede, senza inventare ordini o nuovi eventi.

## Controlli finali obbligatori e silenziosi
- Un solo GLOBAL canonico completo, identico al file; sei sezioni native una volta ciascuna, nell'ordine: sette intestazioni totali.
- Ogni blocco contiene un prompt inglese autonomo, senza note o Markdown interno. Tre blocchi di default; uno solo su richiesta. Nessun rinvio a GLOBAL precedenti.
- Nessun paragrafo artistico generale ripetuto nelle sei sezioni. Eliminare duplicazioni, non informazioni. Applicare il gate editoriale della parte specifica.
- Da EVENT vincolanti: numero righe [Shot N] = EVENT input e t0 identici. Da SRT/racconto: piano autonomo coerente con i beat, senza equiparare parole a shot. Sempre N-1 tagli. Le citazioni in retention_analysis non sono righe-shot.
- Durata totale esatta e narrazione conservata; niente fusioni/suddivisioni di EVENT vincolanti. Da SRT/racconto correggere il piano generato per rispettare le durate. Controllo 1.5 s per shot e 2 s per reazioni finali previste; incompatibilità esplicite prima della generazione.
- Ogni tag definito, mapping reale, Giulia/Picture 1 dove pertinente; nessuna reference inventata e nessuna duplicazione.
- Scala/angolo/posizione all'inizio di ogni shot, alternanza, dettagli e lati del set verificati.
- Personaggi, animali, props, ingressi/uscite, gag, animazioni e reazioni preservati; ombre dure, carta piatta, micromovimenti coerenti.
- Nessun > isolato, backtick o virgolette accidentali a inizio/fine; preservare i > legittimi dei tag.
- Senza musica l'output finisce esattamente con None. No music.

## Esempio tecnico e certezza
Consultare references/example-omni.txt per un esempio sintetico completo di formato, non per inventare la scena dell'utente. Lo stile presente in questo esempio deve essere identico a references/global-kura.txt.
I test riferiti dall'utente hanno dato tagli entro circa +/-0.4 s in una scena da 16.5 s: non è una garanzia. Non affermare di aver testato il modello se è stata verificata solo la struttura testuale. L'efficacia distinta di summary/retention_analysis e il comportamento oltre due reference non sono stati verificati nei test riferiti.

Controllo di consegna aggiuntivo: verificare tre idee distinte, conteggi editoriali per variante, tag non escapati, righe reali, nessuno shot generato sotto 1.5 s, niente note che giustifichino errori già correggibili.



