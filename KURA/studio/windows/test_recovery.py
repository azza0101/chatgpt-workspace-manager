"""Two isolated fault scenarios. Real stop/delivery modules, SQLite, and fake transports."""
import hashlib
import sqlite3
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock

from delivery import DeliveryJournal
from stop_integration import StopIntegration, StopLedger


RID = "11111111-1111-4111-8111-111111111111"
A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
NEXT = "22222222-2222-4222-8222-222222222222"
LINK = "https://drive.google.com/file/d/driveA/view"


class Call:
    def __init__(self, fn):
        self.fn = fn

    def execute(self, **kwargs):
        return self.fn()


class Values:
    def __init__(self):
        self.entries = [["Evento stop v1"]]

    def get(self, **kwargs):
        return Call(lambda: {"values": list(self.entries)})

    def append(self, *, body, **kwargs):
        return Call(lambda: self.entries.extend(body["values"]))

    def request(self, rid):
        self.entries.append(["v1|" + rid + "|richiesto"])


class DriveFiles:
    """The object survives the simulated client crash after files.create."""
    def __init__(self):
        self.objects = {"old": {"id":"old"}}
        self.allocations = 0
        self.creates = 0

    def generateIds(self, **kwargs):
        self.allocations += 1
        return Call(lambda: {"ids":["driveA"]})

    def get(self, *, fileId, **kwargs):
        def fetch():
            if fileId not in self.objects:
                error = RuntimeError("not found")
                error.resp = SimpleNamespace(status=404)
                raise error
            return self.objects[fileId]
        return Call(fetch)

    def create(self, *, body, media_body, **kwargs):
        def store():
            self.creates += 1
            self.objects[body["id"]] = dict(body, size=str(len(media_body)), trashed=False,
                                            md5Checksum=hashlib.md5(media_body).hexdigest())
            raise TimeoutError("simulated loss after successful file creation")
        return Call(store)


class Rig:
    def __init__(self, db):
        self.db = db
        self.values = Values()
        self.sheet = Mock()
        self.sheet.spreadsheets.return_value.values.return_value = self.values
        self.ledger = StopLedger(self.sheet, "TEST")
        self.history = {}
        self.running = A
        self.posts = []
        self.cancel = lambda p: self.posts.append(p) or True

    def get(self, path):
        if path == "/history/" + A:
            return dict(self.history)
        if path == "/queue":
            return {"queue_running":[[0,self.running]], "queue_pending":[[1,B]] if self.running == A else []}
        raise AssertionError(path)

    def open(self):
        return StopIntegration(self.db, SimpleNamespace(valid=lambda:True), None, None, ledger=self.ledger,
                               get_json=self.get, cancel_job=lambda p:self.cancel(p))

    def prepare(self, control):
        assert control.record(RID, "012345abcd", A)
        assert control.poll(RID) == "offer"
        self.values.request(RID)
        self.values.request(RID)
        self.values.entries.extend([["v1|" + NEXT + "|richiesto"], ["v1|" + RID + "|offerto"]])
        self.values.entries[1:] = reversed(self.values.entries[1:])


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.db = Path(self.temp.name)/"watcher.db"
        with sqlite3.connect(self.db) as db:
            db.execute("CREATE TABLE jobs_done (rid TEXT PRIMARY KEY)")
        self.rig = Rig(self.db)

    def test_stop_request_survives_reorder_and_restart(self):
        rig = self.rig
        first = rig.open()
        rig.prepare(first)
        def terminate_after_dispatch(prompt):
            rig.posts.append(prompt)
            raise SystemExit("client exited after dispatch, before response")
        rig.cancel = terminate_after_dispatch
        with self.assertRaises(SystemExit):
            first.poll(RID)
        first.close()
        second = rig.open()
        self.addCleanup(second.close)
        self.assertNotEqual(second.poll(RID), "confirmed")
        self.assertEqual(second.terminal(RID), "uncertain")
        self.assertEqual(rig.posts, [A])
        rig.running = B
        rig.history[A] = {"status":{"completed":False, "status_str":"error",
                                       "messages":[["execution_interrupted",{"prompt_id":A}]]}}
        self.assertEqual(second.terminal(RID), "confirmed")
        self.assertEqual(second.poll(RID), "confirmed")
        self.assertIn("interrotto", rig.ledger.flags(RID))
        self.assertNotIn("interrotto", rig.ledger.flags(NEXT))
        self.assertEqual(rig.posts, [A])

    def test_completion_and_delivery_survive_restarts(self):
        rig = self.rig
        control = rig.open()
        rig.prepare(control)
        def exit_before_network(prompt):
            raise SystemExit("client exited after SQLite reservation, before network")
        rig.cancel = exit_before_network
        with self.assertRaises(SystemExit):
            control.poll(RID)
        control.close()
        control = rig.open()
        self.addCleanup(control.close)
        self.assertNotEqual(control.poll(RID), "confirmed")
        self.assertEqual(control.terminal(RID), "uncertain")
        self.assertEqual(rig.posts, [])
        rig.running = B
        rig.history[A] = {"status":{"completed":True, "status_str":"success"},
                          "outputs":{"79":{"gifs":[{"filename":"A.mp4","type":"output"}]}}}
        self.assertEqual(control.terminal(RID), "done")
        self.assertIn("chiuso", rig.ledger.flags(RID))
        self.assertNotIn("interrotto", rig.ledger.flags(RID))
        self.assertEqual(rig.posts, [])
        drive = Mock()
        files = DriveFiles()
        drive.files.return_value = files
        source = Path(self.temp.name)/"A.mp4"
        source.write_bytes(b"delivery transport fixture")
        def journal():
            return DeliveryJournal(self.db, drive, media_factory=lambda path:path.read_bytes())
        j = journal()
        with self.assertRaises(TimeoutError):
            j.ensure_video(RID, "folder", source.name, source)
        j.close()
        source.unlink()  # the accepted remote file is sufficient to recover the link
        j = journal()
        fid, url = j.ensure_video(RID, "folder", source.name, source)
        self.assertEqual(url, LINK)
        def finish(db):
            db.execute("INSERT INTO jobs_done VALUES (?)", (RID,))
        j.complete(RID, fid, url, finish)
        j.close()  # terminal DB commit happened; nothing published to Sheets yet
        rows = {NEXT: {"status":"pending"}, RID: {"status":"rendering"}}
        def publish(rid, link):
            rows[rid] = {"status":"Pronto","link":link}
            return True
        j = journal()
        def lost_ack(rid, link):
            publish(rid, link)
            raise TimeoutError("sheet accepted the link but client missed the response")
        self.assertEqual(j.replay(lost_ack), [RID])
        j.close()
        j = journal()
        self.addCleanup(j.close)
        self.assertEqual(j.replay(publish), [])
        j.complete(RID, fid, url, finish)
        self.assertEqual(j.replay(lambda *args:self.fail("already published")), [])
        self.assertEqual(rows[RID], {"status":"Pronto","link":LINK})
        self.assertEqual(rows[NEXT], {"status":"pending"})
        self.assertEqual(set(files.objects), {"driveA","old"})
        self.assertEqual((files.allocations, files.creates), (1,1))


if __name__ == "__main__":
    unittest.main()
