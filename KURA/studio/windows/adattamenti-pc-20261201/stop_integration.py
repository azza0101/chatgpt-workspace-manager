"""Controllo del singolo render KURA tramite eventi immutabili nel foglio."""

import http.client
import json

from kura_render_stop import RenderStop, _cancel_local_job, _interrupted, _running, _uuid


class StopLedger:
    """Una riga autonoma per evento. Duplicati e ordine delle righe sono irrilevanti."""

    _RANGE = "'Registro stop'!A:A"
    _HEADER = ["Evento stop v1"]
    _EVENTS = frozenset({"offerto", "richiesto", "interrotto", "chiuso"})
    _WORKER_EVENTS = _EVENTS - {"richiesto"}

    def __init__(self, sheets, spreadsheet_id):
        self._values = sheets.spreadsheets().values()
        self._id = spreadsheet_id

    def flags(self, rid):
        if not _uuid(rid):
            raise ValueError("ID richiesta non valido")
        rows = self._values.get(
            spreadsheetId=self._id, range=self._RANGE, valueRenderOption="UNFORMATTED_VALUE"
        ).execute().get("values", [])
        if not rows or rows[0] != self._HEADER:
            raise ValueError("Registro stop assente o non riconosciuto")
        prefix = "v1|" + rid + "|"
        events = set()
        for row in rows[1:]:
            if not row or not isinstance(row[0], str) or not row[0].startswith(prefix):
                continue
            event = row[0][len(prefix):]
            if event in self._EVENTS:
                events.add(event)
        return frozenset(events)

    def append(self, rid, event):
        if not _uuid(rid) or event not in self._WORKER_EVENTS:
            raise ValueError("Evento watcher non valido")
        self._values.append(
            spreadsheetId=self._id, range=self._RANGE, valueInputOption="RAW",
            insertDataOption="INSERT_ROWS", body={"values": [["v1|" + rid + "|" + event]]}
        ).execute()


def _engine_json(path):
    connection = http.client.HTTPConnection("127.0.0.1", 8188, timeout=6)
    try:
        connection.request("GET", path)
        response = connection.getresponse()
        if response.status != 200:
            raise OSError("Lettura ComfyUI non riuscita")
        return json.load(response)
    finally:
        connection.close()


class StopIntegration:
    def __init__(self, database, guard, bridge, sheets, *, ledger=None, get_json=None, cancel_job=None):
        self.guard = guard
        self.ledger = ledger if ledger is not None else StopLedger(sheets, bridge.SPREADSHEET)
        self._get = get_json or _engine_json
        cancel = cancel_job or _cancel_local_job

        def guarded_cancel(prompt_id):
            if not guard.valid():
                raise ValueError("Stack modificato durante la richiesta di stop")
            return cancel(prompt_id)

        self.stopper = RenderStop(database, verified_stack=True, cancel_job=guarded_cancel) if guard.valid() else None

    def close(self):
        if self.stopper is not None:
            self.stopper.__exit__(None, None, None)
            self.stopper = None

    def record(self, rid, job, prompt):
        return bool(self.stopper and self.guard.valid() and self.stopper.record(rid, job, prompt))

    def flags(self, rid):
        return self.ledger.flags(rid)

    def poll(self, rid):
        if self.stopper is None or not self.guard.valid():
            return "disabled"
        prompt = self.stopper.prompt_for(rid)
        if not prompt:
            return "disabled"
        events = self.flags(rid)
        if "chiuso" in events:
            return "none"
        requested = {"offerto", "richiesto"} <= events
        if requested:
            history = self._get("/history/" + prompt)
            if _interrupted(history, prompt):
                return self._confirm(rid, events, history)
            if "interrotto" in events or (isinstance(history, dict) and prompt in history):
                return "none"
        elif "interrotto" in events or "richiesto" in events:
            return "none"
        queue = self._get("/queue")
        if not _running(queue, prompt):
            return "none"
        if not requested:
            if "offerto" not in events:
                self.ledger.append(rid, "offerto")
                return "offer"
            return "none"
        return self.stopper.poll(rid, "Render in corso", "Richiesto", queue, {}).action

    def _confirm(self, rid, events, history):
        if "chiuso" in events or not {"offerto", "richiesto"} <= events:
            return "uncertain"
        # Conferma solo con prenotazione SQLite e prova terminale dello stesso prompt.
        action = self.stopper.poll(rid, "Render in corso", "Richiesto", {}, history).action
        if action != "confirm":
            return "uncertain"
        if "interrotto" not in events:
            self.ledger.append(rid, "interrotto")
        return "confirmed"

    def terminal(self, rid):
        if not _uuid(rid):
            return "untracked"
        prompt = self.stopper.prompt_for(rid) if self.stopper else None
        if not prompt:
            return "uncertain" if self.flags(rid) else "untracked"
        if not self.guard.valid():
            return "uncertain"
        history = self._get("/history/" + prompt)
        entry = history.get(prompt) if isinstance(history, dict) else None
        status = entry.get("status") if isinstance(entry, dict) else None
        if not isinstance(status, dict):
            return "uncertain"
        events = self.flags(rid)
        if status.get("completed") is True and status.get("status_str") == "success":
            # Il chiamante recupera l'output finale e mantiene idempotente l'upload.
            if "chiuso" not in events:
                self.ledger.append(rid, "chiuso")
            return "done"
        if status.get("completed") is False and status.get("status_str") == "error":
            if _interrupted(history, prompt) and {"offerto", "richiesto"} <= events:
                return self._confirm(rid, events, history)
            if "chiuso" not in events:
                self.ledger.append(rid, "chiuso")
            return "failed"
        return "uncertain"


