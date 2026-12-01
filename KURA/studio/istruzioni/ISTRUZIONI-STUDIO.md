# Istruzioni creative in KURA Studio

Questa è una versione candidata del portale e del watcher. L'attivazione sul PC e la pubblicazione dei due indirizzi Apps Script sono operazioni successive.

## Uso per la montatrice

In **Istruzioni** si consultano i testi, si crea un nuovo set, si duplica un set esistente e si esporta in JSON la revisione visualizzata. Il campo creativo guida la trasformazione di SRT e brief in una scena. Il campo stile raccoglie le regole visive da applicare alla scena pronta per il motore. Ogni salvataggio crea una revisione. Se un'altra persona ha modificato nel frattempo lo stesso set, il portale invita ad aggiornare il catalogo. Dopo una risposta persa si può ripetere il salvataggio.

| Set iniziale | Utilizzo |
| --- | --- |
| OMNI originale | Archivio bloccato del plugin 2.5.7, duplicabile. L'esportazione contiene i percorsi e i byte dei sei file originali. |
| OMNI short | Sintesi modificabile in formato Omni nativo. Rimane disponibile per studio, duplicazione ed esportazione. |
| Stile fisso KURA | Set modificabile nel formato Relay verificato. Usa la variante 05 delle prove del 1 dicembre. |

Per una nuova scena si sceglie il set accanto al brief o agli SRT. Per richiedere solo un altro seed, una durata o un formato si eredita il prompt del lavoro scelto. Per cambiare il set di una versione si seleziona la rigenerazione creativa. Un prompt Relay già completo passa integralmente al motore. Nei dettagli del lavoro si può distinguere tra set applicato da GPT, prompt fornito e prompt ereditato. Le versioni storiche prive di dati rimangono identificabili come tali.

La stella e la X sono condivise dall’intero studio. La X nasconde il lavoro dalla vista di entrambi e si può annullare dalla sezione Nascosti. I file e i link dei video restano disponibili. Le preferenze personali pregresse confluiscono al primo accesso, rispettando le scelte condivise già esplicite.

Le istruzioni per le nuove scene richiedono parole e supporto esatti per il lettering e rispettano il ruolo assegnato alle reference. La versione 05 conserva fedelmente i termini della prova. Il suo testo audio fa parte del materiale originale. Il programma mantiene la gestione esistente delle immagini di riferimento.

## Quale codice è stato controllato

- Portali verificati dopo l'aggiornamento della presenza. Il ramo principale della proposta discende dal commit f77e6516 (Giacomo, versione 15), quello di consenso da e87a617f (Kiwi, versione 14). Entrambi gli indirizzi appartengono allo stesso progetto Apps Script. Le due varianti di Code.gs conservano il rispettivo comportamento di accesso.
- Materiali creativi prelevati dal commit 31c48f20421f15a9e013f0581a5126f025a83591, percorsi KURA/studio/istruzioni/plugin-omni-originale-2.5.7 e stile-fisso-esperimenti-20261201. Gli originali sono incorporati come byte nel portale. Il generatore build_instruction_seeds.py permette di riprodurre il bundle.
- Il watcher di riferimento è la copia archiviata in windows/adattamenti-pc-20261201. Il grafo incorporato in due video di produzione, Test Mela V4 e PROVA V1, mostra il testo Relay GLOBAL/EVENT passato al nodo MiniMaxH3ReferenceToVideo e un'immagine di riferimento. Le prove separate di stile documentano un workflow diverso. Prima di attivare l'Omni nativo bisogna verificare il parser e i nodi sulla macchina di produzione.
- Il preparatore effettivo kura_prompt.py viene invocato dal watcher in un sottoprocesso sul PC. Il suo sorgente non compare nelle copie esaminate. Il percorso creativo della candidata ha un adattatore per il trasporto esistente. La prova locale usa un trasporto simulato e non certifica il preparatore installato sul PC.

## Coda, conservazione e ripartenza

La scheda Istruzioni conserva una riga immutabile per revisione, con identificativo, versione, impronta SHA-256 e contenuto JSON codificato in parti. La colonna Selezione istruzioni viene aggiunta dopo le intestazioni esistenti di Richieste. L'invio registra la revisione, la modalità e l'impronta prima di rendere la richiesta visibile al watcher. Questa operazione funziona anche a PC spento.

Al primo ritiro dal foglio, lo stesso commit SQLite che inserisce la richiesta registra la copia integrale nella nuova tabella kura_request_instructions_v1. Alla ripartenza si consulta quella copia. La modalità, i testi creativi e di stile, la scena Relay e il prompt composto rimangono distinti dai parametri di render. Se il contenuto del catalogo è incoerente con l'impronta, l'elaborazione viene sospesa. Il flusso storico attraverso Google Doc continua a usare la configurazione precedente. Il registro del catalogo funziona nel foglio e il watcher legge le revisioni accettate senza collegarsi a GitHub. L'esportazione manuale JSON è disponibile per ogni revisione.

## Prima di attivare

1. Dal PC Windows, dalla directory del candidato, eseguire il controllo in sola lettura con `py -I -B audit_kura_runtime.py`. Confrontare le impronte del watcher, del bridge e del workflow con i file effettivamente in esecuzione. La modalità `--offline` esamina soltanto i file. Il rapporto può rimanere sul PC.
2. Individuare nel vero kura_prompt.py l'ultima chiamata che invia il payload al provider esistente. Nel modulo dichiarare `KURA_PLANNER_CONTRACT = 1` e collegare `selected_planner.send_planning_payload(payload, send)` a quell’ultimo invio, conservando trasporto, modello e autenticazione. Verificare il testo inviato tramite un trasporto simulato, controllando che un solo invio riceva esattamente la revisione scelta. Ripetere il controllo con un prompt pronto e una revisione di seed, entrambi con zero invii.
3. A coda ferma, salvare localmente una copia consistente del database e dei file Windows effettivi. Installare il watcher verificato solo dopo approvazione. Conservare i percorsi e i servizi già in uso. Un eventuale lavoro marcato con la specifica coda Istruzioni resta in attesa per il watcher compatibile.
4. Dopo l'approvazione, aggiornare il progetto Apps Script con i file .gs e Studio.html della variante corretta. Eseguire una sola volta `inizializzaIstruzioni_` nell'editor del proprietario. Controllare le nuove intestazioni, creare due versioni del progetto e aggiornare separatamente i due deployment esistenti con le rispettive varianti, gli stessi indirizzi e le stesse impostazioni di accesso. La funzione di inizializzazione è ripetibile.
5. Per un ritorno alla configurazione precedente, sospendere i nuovi invii, attendere la conclusione delle richieste selezionate o riconciliare quelle in corso, poi ripuntare le distribuzioni alle versioni precedenti e ripristinare il watcher salvato. Conservare tabella SQLite, catalogo e righe già elaborate insieme alle versioni dei video.

File di configurazione locali, credenziali, database di produzione e rapporti diagnostici rimangono sul PC.
