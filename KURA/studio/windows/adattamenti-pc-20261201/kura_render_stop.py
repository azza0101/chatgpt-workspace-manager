"""Stop per il render corrente, dal ciclo esistente del watcher Windows."""
import http.client
import json
import re
import sqlite3
from dataclasses import dataclass
from pathlib import Path
from uuid import UUID


def _uuid(value):
    try:
        return isinstance(value, str) and str(UUID(value)) == value
    except ValueError:
        return False


@dataclass(frozen=True)
class Decision:
    action: str = "none"

class StackUnavailable(Exception):
    """Local verification failed before any cancellation request was sent."""


def _cancel_local_job(prompt_id):
    """Una sola POST locale. Il percorso ComfyUI identifica il job nel motore."""
    if not _uuid(prompt_id):
        raise ValueError("ID ComfyUI non valido")
    conn = http.client.HTTPConnection("127.0.0.1", 8188, timeout=4)
    try:
        conn.request("POST", "/api/jobs/" + prompt_id + "/cancel", body=b"")
        reply = conn.getresponse()
        body = reply.read(1025)
        if reply.status != 200 or len(body) > 1024:
            raise ValueError("Risposta ComfyUI non riconosciuta")
        value = json.loads(body)
        if not isinstance(value, dict) or type(value.get("cancelled")) is not bool:
            raise ValueError("Esito cancellazione non valido")
        return value["cancelled"]
    finally:
        conn.close()


def _running(queue, prompt_id):
    entries = queue.get("queue_running") if isinstance(queue, dict) else None
    return isinstance(entries, list) and any(
        isinstance(item, (list, tuple)) and len(item) > 1 and item[1] == prompt_id
        for item in entries
    )


def _interrupted(history, prompt_id):
    entry = history.get(prompt_id) if isinstance(history, dict) else None
    status = entry.get("status") if isinstance(entry, dict) else None
    if not isinstance(status, dict) or status.get("completed") is not False or status.get("status_str") != "error":
        return False
    messages = status.get("messages")
    return isinstance(messages, list) and any(
        isinstance(event, (list, tuple)) and len(event) == 2
        and event[0] == "execution_interrupted" and isinstance(event[1], dict)
        and event[1].get("prompt_id") == prompt_id
        for event in messages
    )


class RenderStop:
    """Richiede un DB SQLite esistente; usa una connessione propria in autocommit."""

    def __init__(self, database, *, verified_stack=False, cancel_job=_cancel_local_job):
        self._verified = verified_stack is True
        self._cancel_job = cancel_job
        uri = Path(database).resolve().as_uri() + "?mode=rw"
        self._db = sqlite3.connect(uri, uri=True, isolation_level=None, timeout=3)
        self._db.execute("""CREATE TABLE IF NOT EXISTS kura_render_stop_v1 (
            request_id TEXT PRIMARY KEY, job_id TEXT NOT NULL UNIQUE,
            prompt_id TEXT NOT NULL UNIQUE, claimed INTEGER NOT NULL DEFAULT 0
        )""")
        if 'stack_id' not in {col[1] for col in self._db.execute('PRAGMA table_info(kura_render_stop_v1)')}:
            self._db.execute('ALTER TABLE kura_render_stop_v1 ADD COLUMN stack_id TEXT')

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        self._db.close()

    def record(self, request_id, job_id, prompt_id, stack_id=None):
        """Registra solo l'associazione ricevuta alla creazione del lavoro dal bridge locale."""
        if not (_uuid(request_id) and _uuid(prompt_id) and
                isinstance(job_id, str) and re.fullmatch(r"[0-9a-f]{10}", job_id)):
            return False
        self._db.execute("""INSERT INTO kura_render_stop_v1 (request_id,job_id,prompt_id,stack_id)
                         VALUES (?,?,?,?) ON CONFLICT DO NOTHING""", (request_id, job_id, prompt_id, stack_id))
        # Preserve an existing claim and never rebind a previously pinned job.
        if stack_id is not None:
            self._db.execute("""UPDATE kura_render_stop_v1 SET stack_id=?
                             WHERE request_id=? AND job_id=? AND prompt_id=? AND stack_id IS NULL""",
                             (stack_id, request_id, job_id, prompt_id))
        match = self._db.execute("""SELECT 1 FROM kura_render_stop_v1
                                 WHERE request_id=? AND job_id=? AND prompt_id=?""",
                                 (request_id, job_id, prompt_id)).fetchone()
        return bool(match)

    def same_stack(self, prompt_id, stack_id):
        return bool(stack_id and self._db.execute(
            "SELECT 1 FROM kura_render_stop_v1 WHERE prompt_id=? AND stack_id=?",
            (prompt_id,stack_id)).fetchone())

    def prompt_for(self, request_id):
        """ID locale da usare in GET /history/{prompt_id} durante la riconciliazione."""
        if not self._verified or not _uuid(request_id):
            return None
        row = self._db.execute("SELECT prompt_id FROM kura_render_stop_v1 WHERE request_id=?",
                               (request_id,)).fetchone()
        return row[0] if row and _uuid(row[0]) else None

    def poll(self, request_id, status, marker, queue, history):
        """Invia al massimo una richiesta. Restituisce lo stato da riconciliare con il foglio."""
        if not self._verified or not _uuid(request_id) or status != "Render in corso":
            return Decision()
        row = self._db.execute("SELECT prompt_id, claimed FROM kura_render_stop_v1 WHERE request_id=?",
                               (request_id,)).fetchone()
        if row is None:
            return Decision()
        prompt_id, claimed = row
        if not _uuid(prompt_id):
            return Decision()
        if claimed:
            if marker == "Richiesto" and _interrupted(history, prompt_id):
                return Decision("confirm")
            return Decision()
        if not _running(queue, prompt_id):
            return Decision()
        if marker == "":
            return Decision("offer")
        if marker == "Richiesto":
            # La prenotazione durevole precede la rete, anche con due lettori o un riavvio.
            count = self._db.execute("""UPDATE kura_render_stop_v1 SET claimed=1
                                     WHERE request_id=? AND prompt_id=? AND claimed=0""",
                                     (request_id, prompt_id)).rowcount
            if count == 1:
                try:
                    dispatched = self._cancel_job(prompt_id)
                except StackUnavailable:
                    # The local guard returned before network I/O. A later poll
                    # may safely retry, unlike an ambiguous HTTP failure.
                    self._db.execute("UPDATE kura_render_stop_v1 SET claimed=0 WHERE request_id=? AND prompt_id=?",
                                     (request_id,prompt_id))
                    return Decision("disabled")
                except (OSError, ValueError, http.client.HTTPException):
                    # Il server potrebbe avere già ricevuto la POST. Riconciliare tramite history.
                    return Decision("uncertain")
                return Decision("sent" if dispatched else "noop")
        return Decision()





