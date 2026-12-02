"""Stato di ComfyUI per il watcher Windows di KURA Studio.

Chiama start_comfy_monitor(publish) una sola volta all'avvio del watcher.
Il controllo locale avviene all’avvio e ogni 60 secondi. Il primo campione e
ogni variazione vengono inviati subito; a stato invariato, un campione viene
inviato ogni 180 secondi. Il callback gira in un thread dedicato: crea in quel thread un proprio client
Sheets (o una propria sessione HTTP), usando lo stesso accesso Google già
configurato. Non condividere il servizio/trasporto in uso sul thread principale.

Esempio con google-api-python-client, se già usato dal watcher:

    def make_publisher(new_sheets_service, spreadsheet_id):
        sheets = None
        def publish(status, checked_at_ms):
            nonlocal sheets
            if sheets is None:
                sheets = new_sheets_service()  # chiamata nel thread del monitor
            sheets.spreadsheets().values().update(
                spreadsheetId=spreadsheet_id,
                range="'Stato servizi'!A2:B2",
                valueInputOption="RAW",
                body={"values": [[status, checked_at_ms]]},
            ).execute(num_retries=0)
        return publish

    stop_monitor = start_comfy_monitor(make_publisher(make_sheets_client, sheet_id))
    # Allo spegnimento del watcher: stop_monitor.set()

make_sheets_client nell'esempio è la factory di autenticazione dell'app locale;
deve restituire un nuovo client con timeout finito. Con un writer HTTP già
esistente fai un'unica values.update RAW della stessa matrice nello stesso
intervallo. Gli errori di pubblicazione vengono ritentati al ciclo successivo
con una misura nuova. Una misura scaduta viene gestita dal portale.

Solo diagnosi locale, senza scritture e senza avviare il monitor:
    python kura_comfy_status.py --check
"""

import argparse
import http.client
import json
import logging
import sys
import threading
import time
from typing import Callable

_INTERVAL_SECONDS = 60
_HEARTBEAT_SECONDS = 180
_TIMEOUT_SECONDS = 3
_MAX_BYTES = 8192
_LOGGER = logging.getLogger(__name__)


def check_comfy_status() -> str:
    """Legge solo il conteggio della coda. Non invia prompt o lavori."""
    connection = http.client.HTTPConnection("127.0.0.1", 8188, timeout=_TIMEOUT_SECONDS)
    try:
        connection.request("GET", "/prompt", headers={"Accept": "application/json"})
        response = connection.getresponse()
        if response.status != 200:
            return "unknown"
        raw = response.read(_MAX_BYTES + 1)
    except OSError:
        return "offline"
    except http.client.HTTPException:
        return "unknown"
    finally:
        connection.close()

    if len(raw) > _MAX_BYTES:
        return "unknown"
    try:
        data = json.loads(raw)
    except (ValueError, UnicodeError, RecursionError):
        return "unknown"
    if not isinstance(data, dict) or not isinstance(data.get("exec_info"), dict):
        return "unknown"
    remaining = data["exec_info"].get("queue_remaining")
    if type(remaining) is not int or remaining < 0:
        return "unknown"
    return "online"


def start_comfy_monitor(publish: Callable[[str, int], None]) -> threading.Event:
    """Avvia la pubblicazione in background. L'evento restituito arresta il ciclo."""
    if not callable(publish):
        raise TypeError("publish deve essere una funzione.")
    stop = threading.Event()

    def run() -> None:
        last_sent_status = None
        last_sent_measurement = 0.0
        retry = False
        while not stop.is_set():
            try:
                status = check_comfy_status()
                measured_at = time.monotonic()
                if retry or status != last_sent_status or measured_at - last_sent_measurement >= _HEARTBEAT_SECONDS:
                    publish(status, int(time.time() * 1000))
                    last_sent_status = status
                    last_sent_measurement = measured_at
                    retry = False
            except Exception as exc:
                retry = True
                # Non includere dettagli della richiesta HTTP o delle credenziali.
                _LOGGER.warning("KURA: aggiornamento stato fallito (%s).", type(exc).__name__)
            stop.wait(_INTERVAL_SECONDS)

    threading.Thread(target=run, name="kura-comfy-status", daemon=True).start()
    return stop


def _main() -> int:
    parser = argparse.ArgumentParser(description="Verifica locale di ComfyUI per KURA.")
    parser.add_argument("--check", action="store_true", required=True,
                        help="effettua una sola lettura senza scrivere su Google")
    parser.parse_args()
    status = check_comfy_status()
    print(json.dumps({"status": status, "checked_at_ms": int(time.time() * 1000)}))
    return {"online": 0, "offline": 1, "unknown": 2}[status]


if __name__ == "__main__":
    sys.exit(_main())

