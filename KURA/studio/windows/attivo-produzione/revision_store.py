"""Persistent submission and scene-version registry; does not launch renders."""
import hashlib
import sqlite3

class RevisionStore:
    def __init__(self,path):
        self.db=sqlite3.connect(str(path))
        self.db.executescript('''
            CREATE TABLE IF NOT EXISTS submissions (
                id INTEGER PRIMARY KEY, tab_id TEXT NOT NULL, ordinal INTEGER NOT NULL,
                body TEXT NOT NULL, body_hash TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending',
                UNIQUE(tab_id,ordinal));
            CREATE TABLE IF NOT EXISTS scene_versions (
                id INTEGER PRIMARY KEY, submission_id INTEGER NOT NULL REFERENCES submissions(id),
                scene_id TEXT NOT NULL, version INTEGER NOT NULL, prompt TEXT NOT NULL,
                reference TEXT, seed INTEGER, prompt_id TEXT, job_id TEXT, drive_id TEXT, drive_url TEXT,
                state TEXT NOT NULL DEFAULT 'planned',
                UNIQUE(submission_id,scene_id), UNIQUE(scene_id,version));
        ''')
        self.db.execute('PRAGMA foreign_keys=ON')
        self.db.commit()

    def register(self,tab_id,ordinal,body):
        if not tab_id or ordinal<1 or not body.strip(): raise ValueError('Richiesta non valida')
        digest=hashlib.sha256(body.encode('utf-8')).hexdigest()
        with self.db:
            self.db.execute('INSERT OR IGNORE INTO submissions(tab_id,ordinal,body,body_hash) VALUES(?,?,?,?)',
                            (tab_id,ordinal,body,digest))
            row=self.db.execute('SELECT id,body_hash FROM submissions WHERE tab_id=? AND ordinal=?',(tab_id,ordinal)).fetchone()
            if row[1]!=digest: raise ValueError('Una richiesta gia inviata e stata modificata; revisione manuale necessaria')
            return row[0]

    def add_scene(self,submission_id,scene_id,version,prompt,reference=None,seed=None):
        with self.db:
            self.db.execute('INSERT INTO scene_versions(submission_id,scene_id,version,prompt,reference,seed) VALUES(?,?,?,?,?,?)',
                            (submission_id,scene_id,version,prompt,reference,seed))

    def close(self): self.db.close()
