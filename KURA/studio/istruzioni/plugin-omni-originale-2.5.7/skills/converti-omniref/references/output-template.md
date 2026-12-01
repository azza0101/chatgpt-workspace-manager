# Template canonico di consegna KURA — 2.5.1

Applicare a ogni scena in chat. Sostituire tutti i segnaposto; non emettere questo documento o i segnaposto. Un eventuale piano generale precede la prima scena soltanto. Conservare esattamente ordine e livelli dei titoli seguenti.

## {numero_scena}. {titolo concreto}

**Testo originale:** «{tutto il testo sorgente della scena, senza omissioni o parafrasi}»

SRT {inizio_sorgente}–{fine_sorgente} · Durata {durata} secondi

{Una frase italiana che spiega l'idea narrativa della scena.}

{Una frase italiana su protagonista, ambientazione e continuità utile nelle tre versioni; rispettare eventuali eccezioni a Giulia.}

### Le tre proposte

1. **Basic — {titolo variante}.** {Descrizione pratica completa di azione e finale.}
2. **Visual Comedy sottile — {titolo variante}.** {Descrizione pratica completa di gag e finale.}
3. **Visual Comedy spinta — {titolo variante}.** {Descrizione pratica completa di gag e finale.}

### 1. BASIC — {titolo variante}

```text
{GLOBAL canonico completo + sei sezioni OmniRef della variante Basic}
```

### 2. VISUAL COMEDY — SOTTILE — {titolo variante}

```text
{GLOBAL canonico completo + sei sezioni OmniRef della variante sottile}
```

### 3. VISUAL COMEDY — SPINTA — {titolo variante}

```text
{GLOBAL canonico completo + sei sezioni OmniRef della variante spinta}
```

{Una o due frasi: variante preferita e motivo concreto riferito a leggibilità della gag/azione. Non affermare risultati video non testati.}

{Una frase sulla prossima scena effettiva del piano, poi proseguire secondo il workflow; se ultima, indicare che il piano è completato. Non inventare scene successive.}

## Regole sui campi e verifica
- Il primo contenuto dopo il titolo è sempre Testo originale, non durata o sinossi.
- Frase reale in lingua sorgente: unire le righe SRT con spazi preservando parole e ordine. Niente tagli con puntini di sospensione, salvo puntini realmente presenti. Nessun limite di lunghezza su questa citazione.
- Se una frase inizia/finisce fuori dall'estratto e la continuazione è accessibile, includere la frase intera e aggiungere separatamente una breve nota che distingue contesto citato e intervallo animato. Non ampliare i tempi.
- Fonte incompleta: riportare integralmente il disponibile e aggiungere “Estratto incompleto nella fonte disponibile.” Fonte assente: “Testo originale non disponibile nel materiale fornito.” Non ricostruire una frase reale partendo dal prompt o dalla descrizione dell'esempio.
- Senza SRT usare “Intervallo sorgente non fornito · Durata {durata} secondi”, senza inventare timecode. Durata mancante indispensabile: gestire prima della generazione.
- Elenco numerato Markdown reale, senza backslash davanti ai punti. Spazio vuoto tra titoli e contenuti; blocchi con linguaggio text, nessuna riga vuota prima del GLOBAL o dopo None. No music.
- Esattamente tre blocchi nel caso predefinito, in ordine Basic/sottile/spinta. La descrizione sta nel riepilogo precedente, non dentro il prompt.
- Ogni blocco inizia con GLOBAL KURA STYLE & RULES; ciascuno contiene il GLOBAL completo e identico al file canonico seguito dalle sei sezioni nell'ordine prescritto. Nessun “come sopra”.
- Il file approvato è riferimento di PRESENTAZIONE: non copiarne incongruenze di cast, variazioni del GLOBAL o inquadrature non conformi.
- Verificare che titolo, testo originale, idea, proposte e prompt descrivano lo stesso segmento. L'originale resta immutato anche se l'utente modifica il protagonista della resa visiva.
