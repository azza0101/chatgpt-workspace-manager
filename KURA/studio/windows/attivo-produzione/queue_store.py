"""Persistent local queue; it does not start models or contact external services."""
import hashlib
import sqlite3

class QueueStore:
    def __init__(self, path):
        self.db = sqlite3.connect(str(path))
        self.db.execute('''CREATE TABLE IF NOT EXISTS jobs (
            id INTEGER PRIMARY KEY, request_id TEXT NOT NULL, content_hash TEXT NOT NULL,
            content TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
            UNIQUE(request_id, content_hash))''')
        self.db.commit()

    def add(self, request_id, content):
        if not request_id or not content.strip():
            raise ValueError('request_id and content are required')
        digest = hashlib.sha256(content.encode('utf-8')).hexdigest()
        with self.db:
            cur = self.db.execute('INSERT OR IGNORE INTO jobs(request_id,content_hash,content) VALUES(?,?,?)', (request_id,digest,content))
            row = self.db.execute('SELECT id FROM jobs WHERE request_id=? AND content_hash=?', (request_id,digest)).fetchone()
        return row[0], cur.rowcount == 1

    def count(self):
        return self.db.execute('SELECT COUNT(*) FROM jobs').fetchone()[0]

    def status(self, job):
        row = self.db.execute('SELECT status FROM jobs WHERE id=?', (job,)).fetchone()
        if not row:
            raise KeyError(job)
        return row[0]

    def mark_submitting(self, job):
        with self.db:
            cur = self.db.execute("UPDATE jobs SET status='submitting' WHERE id=? AND status='pending'", (job,))
            if cur.rowcount != 1:
                raise ValueError('job is not pending')

    def recover_uncertain(self):
        with self.db:
            return self.db.execute("UPDATE jobs SET status='needs_review' WHERE status='submitting'").rowcount

    def close(self):
        self.db.close()
