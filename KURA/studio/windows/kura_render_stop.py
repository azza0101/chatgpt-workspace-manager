"""Supporto per il ciclo esistente del watcher. Nessuna rete, processo o polling autonomo."""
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
    prompt_id: str = ""

    @property
    def payload(self):
        if self.action == "interrupt" and _uuid(self.prompt_id):
            return {"prompt_id": self.prompt_id}
        return None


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

    def __init__(self, database, *, verified_stack=False):
        self._verified = verified_stack is True
        uri = Path(database).resolve().as_uri() + "?mode=rw"
        self._db = sqlite3.connect(uri, uri=True, isolation_level=None, timeout=3)
        self._db.execute("""CREATE TABLE IF NOT EXISTS kura_render_stop_v1 (
            request_id TEXT PRIMARY KEY, job_id TEXT NOT NULL UNIQUE,
            prompt_id TEXT NOT NULL UNIQUE, claimed INTEGER NOT NULL DEFAULT 0
        )""")

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        self._db.close()

    def record(self, request_id, job_id, prompt_id):
        """Registra solo l'associazione ricevuta alla creazione del lavoro dal bridge locale."""
        if not (_uuid(request_id) and _uuid(prompt_id) and
                isinstance(job_id, str) and re.fullmatch(r"[0-9a-f]{10}", job_id)):
            return False
        self._db.execute("""INSERT INTO kura_render_stop_v1 (request_id,job_id,prompt_id)
                         VALUES (?,?,?) ON CONFLICT DO NOTHING""", (request_id, job_id, prompt_id))
        match = self._db.execute("""SELECT 1 FROM kura_render_stop_v1
                                 WHERE request_id=? AND job_id=? AND prompt_id=?""",
                                 (request_id, job_id, prompt_id)).fetchone()
        return bool(match)

    def prompt_for(self, request_id):
        """ID locale da usare in GET /history/{prompt_id} durante la riconciliazione."""
        if not self._verified or not _uuid(request_id):
            return None
        row = self._db.execute("SELECT prompt_id FROM kura_render_stop_v1 WHERE request_id=?",
                               (request_id,)).fetchone()
        return row[0] if row and _uuid(row[0]) else None

    def poll(self, request_id, status, marker, queue, history):
        """Restituisce un'azione per il watcher. queue e history sono risposte locali ComfyUI."""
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
                return Decision("interrupt", prompt_id)
        return Decision()
