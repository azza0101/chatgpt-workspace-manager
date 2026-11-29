# KURA Viaggi · Filler verticale

Il montaggio viene ricostruito in locale da `episode.json` con Python e FFmpeg. Il file episodio raccoglie titolo, chiusura, mete, testi, asset di marca e tagli. Ogni taglio specifica ID Pexels, secondo di ingresso, durata e posizione orizzontale del crop (0 a sinistra, 1 a destra). Le durate sono espresse in multipli di un fotogramma a 25 fps.

1. Installa FFmpeg e FFprobe e aggiungili al PATH.
2. Installa le dipendenze con `python -m pip install pillow pymupdf numpy`.
3. Inserisci in `assets/` i filmati della variante e gli originali KURA autorizzati, mantenendo i nomi del file episodio.
4. Esegui `python render.py` dalla cartella del progetto. Per un altro episodio passa il percorso del relativo JSON.

Il renderer salva in `output/` i segmenti, la musica originale sintetizzata in locale, il master H.264 con audio AAC e un provino con un fotogramma per segmento. Il formato è 1080×1920 a 25 fps, 1000 fotogrammi. Verifica i tagli e la posizione dei soggetti sul provino e rivedi il risultato in riproduzione prima della consegna.

L’episodio interno usa Sarajevo al posto di Nagano per la disponibilità di riprese autentiche con provenienza documentabile. Gli asset, i font, la musica renderizzata e il master restano locali. I font Trial sono per questa lavorazione interna.
