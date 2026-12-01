"""Idempotent delivery of a single-version MP4, using the watcher's existing SQLite and Drive."""
import hashlib
import re
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from uuid import UUID


def _video_link(file_id):
    if not re.fullmatch(r"[A-Za-z0-9_-]+", file_id):
        raise ValueError("ID file Drive non valido")
    return "https://drive.google.com/file/d/" + file_id + "/view"


def _status(error):
    return getattr(getattr(error, "resp", None), "status", None)


def _file_identity(path):
    digest = hashlib.md5(usedforsecurity=False)  # Drive's checksum for binary files
    size = 0
    with path.open("rb") as video:
        for chunk in iter(lambda: video.read(1024 * 1024), b""):
            digest.update(chunk)
            size += len(chunk)
    if not size:
        raise ValueError("Video vuoto")
    return size, digest.hexdigest()


def _media(path):
    from googleapiclient.http import MediaFileUpload
    return MediaFileUpload(str(path), mimetype="video/mp4", resumable=True)


class DeliveryJournal:
    def __init__(self, database, drive, *, media_factory=_media):
        uri = Path(database).resolve().as_uri() + "?mode=rw"
        self.db = sqlite3.connect(uri, uri=True, isolation_level=None, timeout=5)
        self.drive = drive
        self.media_factory = media_factory
        self.db.execute("""CREATE TABLE IF NOT EXISTS kura_video_delivery_v1 (
            request_id TEXT PRIMARY KEY, file_id TEXT NOT NULL UNIQUE, folder_id TEXT NOT NULL,
            filename TEXT NOT NULL, size INTEGER NOT NULL, md5 TEXT NOT NULL,
            phase TEXT NOT NULL CHECK (phase IN ('reserved','verified','pending','published'))
        )""")

    def close(self):
        self.db.close()

    @contextmanager
    def _transaction(self):
        self.db.execute("BEGIN IMMEDIATE")
        try:
            yield self.db
            self.db.execute("COMMIT")
        except BaseException:
            if self.db.in_transaction:
                self.db.execute("ROLLBACK")
            raise

    def _entry(self, request_id):
        return self.db.execute("""SELECT file_id,folder_id,filename,size,md5,phase
            FROM kura_video_delivery_v1 WHERE request_id=?""", (request_id,)).fetchone()

    def ensure_video(self, request_id, folder_id, filename, source):
        """Return verified Drive ID and URL. Resume the same ID after any lost response."""
        if str(UUID(request_id)) != request_id or not folder_id or not filename.lower().endswith(".mp4"):
            raise ValueError("Richiesta, cartella o nome MP4 non validi")
        path = Path(source)
        entry = self._entry(request_id)
        if entry is None:
            size, md5 = _file_identity(path)
            ids = self.drive.files().generateIds(count=1, space="drive").execute()["ids"]
            if len(ids) != 1:
                raise RuntimeError("Prenotazione dell'ID Drive non riuscita")
            _video_link(ids[0])
            with self._transaction() as db:
                db.execute("""INSERT INTO kura_video_delivery_v1 VALUES (?,?,?,?,?,?,'reserved')
                    ON CONFLICT(request_id) DO NOTHING""",
                    (request_id, ids[0], folder_id, filename, size, md5))
            entry = self._entry(request_id)
            if entry[3:5] != (size, md5):
                raise ValueError("Il contenuto differisce dal video prenotato per questa richiesta")
        file_id, stored_folder, stored_name, size, md5, phase = entry
        if (stored_folder, stored_name) != (folder_id, filename):
            raise ValueError("Destinazione diversa da quella registrata per questa richiesta")
        files = self.drive.files()
        fields = "id,name,size,md5Checksum,parents,mimeType,trashed,appProperties"
        def read():
            return files.get(fileId=file_id, fields=fields, supportsAllDrives=True).execute()
        try:
            video = read()
        except Exception as error:
            if _status(error) != 404 or phase != "reserved":
                raise
            if _file_identity(path) != (size, md5):
                raise ValueError("Il file locale è cambiato dopo la prenotazione")
            body = {"id":file_id, "name":filename, "parents":[folder_id], "mimeType":"video/mp4",
                    "appProperties":{"kura_request_id":request_id}}
            try:
                files.create(body=body, media_body=self.media_factory(path), fields="id",
                             supportsAllDrives=True).execute(num_retries=0)
            except Exception as create_error:
                if _status(create_error) != 409:
                    raise
            video = read()
        if (video.get("id") != file_id or video.get("name") != stored_name or video.get("trashed") is not False
                or video.get("mimeType") != "video/mp4" or folder_id not in video.get("parents", [])
                or video.get("appProperties", {}).get("kura_request_id") != request_id
                or str(video.get("size")) != str(size) or video.get("md5Checksum") != md5):
            raise RuntimeError("Il file Drive non corrisponde a questa consegna")
        self.db.execute("""UPDATE kura_video_delivery_v1 SET phase='verified'
            WHERE request_id=? AND phase='reserved'""", (request_id,))
        return file_id, _video_link(file_id)

    def complete(self, request_id, file_id, url, mark_done):
        """mark_done(db) must use this transaction, with no commit, I/O or separate connection."""
        with self._transaction() as db:
            entry = self._entry(request_id)
            if not entry or entry[0] != file_id or url != _video_link(file_id):
                raise ValueError("Consegna non registrata")
            if entry[5] in ("pending", "published"):
                return
            if entry[5] != "verified":
                raise ValueError("Il video attende la verifica su Drive")
            mark_done(db)
            db.execute("UPDATE kura_video_delivery_v1 SET phase='pending' WHERE request_id=?", (request_id,))

    def replay(self, publish_by_request_id):
        """Re-publish pending links, even for done jobs. Callback verifies UUID, status and link."""
        failed = []
        pending = self.db.execute("""SELECT request_id,file_id FROM kura_video_delivery_v1
            WHERE phase='pending' ORDER BY rowid""").fetchall()
        for rid, file_id in pending:
            try:
                if publish_by_request_id(rid, _video_link(file_id)) is not True:
                    failed.append(rid)
                    continue
            except Exception:
                failed.append(rid)
                continue
            self.db.execute("""UPDATE kura_video_delivery_v1 SET phase='published'
                WHERE request_id=? AND file_id=? AND phase='pending'""", (rid, file_id))
        return failed


