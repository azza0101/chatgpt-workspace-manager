"""Controllo del singolo render KURA tramite eventi immutabili nel foglio."""

import http.client
import json

from kura_render_stop import RenderStop, StackUnavailable, _cancel_local_job, _interrupted, _running, _uuid


class StopLedger:
    """Una riga autonoma per evento. Duplicati e ordine delle righe sono irrilevanti."""

    _RANGE = "'Registro stop'!A:A"
    _HEADER = ["Evento stop v1"]
    _EVENTS = frozenset({"offerto", "intento", "richiesto", "interrotto", "chiuso", "non_supportato"})
    _WORKER_EVENTS = _EVENTS - {"richiesto", "intento"}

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
            if not self.stopper.same_stack(prompt_id, self._verified_identity()):
                raise StackUnavailable("Verifica locale non disponibile prima dello stop")
            return cancel(prompt_id)

        self._database = database
        self._cancel = guarded_cancel
        self.stopper = None

    def _verified_identity(self):
        if not self.guard.valid():
            return None
        return self.guard.identity

    def close(self):
        if self.stopper is not None:
            self.stopper.__exit__(None, None, None)
            self.stopper = None

    def record(self, rid, job, prompt):
        stack_id = self._verified_identity()
        if not stack_id:
            return None  # Retry while active, without resubmitting the render.
        if self.stopper is None:
            self.stopper = RenderStop(self._database, verified_stack=True, cancel_job=self._cancel)
        return self.stopper.record(rid, job, prompt, stack_id)

    def flags(self, rid):
        return self.ledger.flags(rid)

    def unsupported(self, rid):
        events = self.flags(rid)
        if not events.intersection({"non_supportato", "chiuso", "interrotto"}):
            self.ledger.append(rid, "non_supportato")

    def poll(self, rid):
        if self.stopper is None:
            return "disabled"
        prompt = self.stopper.prompt_for(rid)
        if not prompt:
            return "disabled"
        events = self.flags(rid)
        if "chiuso" in events or "non_supportato" in events:
            return "none"
        requested = bool(events.intersection({"intento", "richiesto"}))
        if requested:
            history = self._get("/history/" + prompt)
            if "offerto" in events and _interrupted(history, prompt):
                return self._confirm(rid, events, history)
            if "interrotto" in events or (isinstance(history, dict) and prompt in history):
                return "none"
        elif "interrotto" in events or "offerto" in events:
            return "none"
        queue = self._get("/queue")
        if not _running(queue, prompt):
            return "none"
        if "offerto" not in events:
            if not self.stopper.same_stack(prompt, self._verified_identity()):
                return "disabled"
            self.ledger.append(rid, "offerto")
        if not requested:
            return "offer"
        return self.stopper.poll(rid, "Render in corso", "Richiesto", queue, {}).action

    def _confirm(self, rid, events, history):
        if "chiuso" in events or "offerto" not in events or not events.intersection({"intento", "richiesto"}):
            return "uncertain"
        prompt = self.stopper.prompt_for(rid)
        if not self.stopper.same_stack(prompt, self._verified_identity()):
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
            events = self.flags(rid)
            return "uncertain" if "offerto" in events and "non_supportato" not in events else "untracked"
        if not self.stopper.same_stack(prompt, self._verified_identity()):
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
            if _interrupted(history, prompt) and "offerto" in events and events.intersection({"intento", "richiesto"}):
                return self._confirm(rid, events, history)
            if "chiuso" not in events:
                self.ledger.append(rid, "chiuso")
            return "failed"
        return "uncertain"


