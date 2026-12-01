# KURA — stile fisso e prove del 1 dicembre 2026

Questa cartella raccoglie la copia del workflow ComfyUI salvato nei preferiti, le versioni del testo di stile e la scena di prova. Il plugin originale Omni 2.5.7 rimane nella cartella sorella `plugin-omni-originale-2.5.7`.

Il workflow contiene due box: stile fisso e scena. Il modello riceve il testo concatenato, mostrato nel nodo anteprima. La durata è estratta dalla scena; la seconda reference è mantenuta disattivata come nel workflow sorgente. Sono necessari i modelli, le immagini e i nodi già installati; le immagini di reference non sono incluse nel repository.

Il workflow salvato non è ancora collegato automaticamente al portale o al watcher KURA Studio. L'applicazione delle regole di stile non garantisce il risultato generato.

## Prove Giulia

Stessa scena, seed 826801, reference IMG_0326.JPG e workflow base. I soli testi di stile differiscono. I fotogrammi campionati sono un controllo parziale, non una garanzia sull'intera sequenza.

- 01 iniziale: [video](https://drive.google.com/file/d/12Lj5mykrme9EHZpX5PQLfdXJETUjWtkK/view?usp=drivesdk). KURA comparso su targa di un'auto non richiesta.
- 02 regola su marchi: [video](https://drive.google.com/file/d/1LqTTBa6BqY4_0WgskpszKJMbuw_LKUBl/view?usp=drivesdk). Comparsi vari marchi e oggetti non richiesti.
- 03 regola sulle superfici: [video](https://drive.google.com/file/d/1GWoP5kVvTNI86ZUXuHdZkwgi30wJc-kD/view?usp=drivesdk). Titolo della regola apparso su un cartello.
- 04 senza regola sulle scritte: [video](https://drive.google.com/file/d/1uVt8aWJR-rcXkthFBRvuM1Q52AOd2QgL/view?usp=drivesdk). Nei fotogrammi campionati la targa è senza testo, ma rimane un'auto non richiesta.
- 05 attuale, esempi generici di veicoli e traffico rimossi: [video](https://drive.google.com/file/d/1atKu6wqQzT3_7qMnMcKJj-555Pxb2Qep/view?usp=drivesdk). Nei fotogrammi campionati non compare l'auto; compare un cestino non richiesto.

Prove Infiniti con prompt intermedio e due reference: [prima](https://drive.google.com/file/d/1kqFgdIUZYs9x9DDVmn3Ap4OzsETvprKT/view?usp=drivesdk), [variante B](https://drive.google.com/file/d/1VDReuRN9EMgmF0DM-0B73gZc8RSNESoQ/view?usp=drivesdk). Il confronto non isola una sola variabile, perché cambia anche il seed.

Preferenza utente: indicazioni visive positive; descrivere esattamente eventuali scritte richieste, senza inserire liste di elementi indesiderati. Eccezioni esplicite per l'audio già presenti nel workflow.
