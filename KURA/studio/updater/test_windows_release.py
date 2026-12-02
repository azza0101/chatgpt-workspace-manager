import hashlib
import sqlite3
import tempfile
import unittest
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch
from windows_release import WindowsUpdater

def sha(b): return hashlib.sha256(b).hexdigest()

class FakeProcess:
    def __init__(self, running): self.running=running; self.starts=0
    def is_running(self): return self.running
    def start(self): self.running=True; self.starts+=1
    @contextmanager
    def guard(self):
        if self.running: raise ValueError('occupied')
        yield

class ReleaseTest(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.root=Path(self.tmp.name)
        self.worker=self.root/'worker'; self.worker.mkdir()
        self.updater=self.root/'updater'; self.updater.mkdir()
        self.data=self.root/'data'; self.data.mkdir()
        self.state=self.root/'state'; self.state.mkdir()
        (self.worker/'kura_names.py').write_bytes(b'old')
        db=sqlite3.connect(self.data/'kura-watcher.sqlite3'); db.execute('create table example(x)'); db.execute('insert into example values(3)'); db.commit(); db.close()
        self.release={'schema':1,'approved':True,'version':1,'commit':'a'*40,'files':[
            {'area':'watcher','name':'kura_names.py','before':sha(b'old'),'after':sha(b'new')}]}
        self.process=FakeProcess(True)
        self.runner=WindowsUpdater(self.worker,self.updater,self.data,self.state,lambda *_:b'new',self.process)
    def tearDown(self): self.tmp.cleanup()
    def test_waits_until_worker_cooperatively_stops_then_updates_and_restarts(self):
        self.assertEqual(self.runner.tick(self.release),'waiting')
        self.assertEqual((self.worker/'kura_names.py').read_bytes(),b'old')
        self.assertTrue((self.data/'windows-update-pause').exists())
        self.process.running=False
        self.assertEqual(self.runner.tick(self.release),'installed')
        self.assertEqual((self.worker/'kura_names.py').read_bytes(),b'new')
        self.assertFalse((self.data/'windows-update-inflight').exists())
        self.assertEqual(self.process.starts,1)
        self.assertEqual(self.runner.tick(self.release),'idle')
        db=sqlite3.connect(self.data/'kura-watcher.sqlite3'); self.assertEqual(db.execute('select x from example').fetchone()[0],3); db.close()
    def test_refuses_local_edits_without_stopping_or_overwriting(self):
        (self.worker/'kura_names.py').write_bytes(b'local edit')
        with self.assertRaisesRegex(ValueError,'impronta locale'): self.runner.tick(self.release)
        self.assertEqual((self.worker/'kura_names.py').read_bytes(),b'local edit')
        self.assertFalse((self.data/'windows-update-pause').exists())
    def test_edit_while_waiting_does_not_leave_original_watcher_stopped(self):
        self.assertEqual(self.runner.tick(self.release),'waiting')
        self.process.running=False
        (self.worker/'kura_names.py').write_bytes(b'local edit')
        with self.assertRaisesRegex(ValueError,'impronta locale'): self.runner.tick(self.release)
        self.assertEqual((self.worker/'kura_names.py').read_bytes(),b'local edit')
        self.assertFalse((self.data/'windows-update-pause').exists())
        self.assertEqual(self.process.starts,1)
    def test_rejects_paths_outside_the_fixed_file_allowlist(self):
        self.release['files'][0]['name']='../token.json'
        with self.assertRaisesRegex(ValueError,'consentito'): self.runner.tick(self.release)
    def test_unapproved_draft_never_pauses_or_installs(self):
        self.release['approved']=False
        self.assertEqual(self.runner.tick(self.release),'idle')
        self.assertFalse((self.data/'windows-update-pause').exists())
        self.assertEqual((self.worker/'kura_names.py').read_bytes(),b'old')
    def test_stopped_worker_stays_stopped(self):
        self.process.running=False
        self.assertEqual(self.runner.tick(self.release),'installed')
        self.assertEqual(self.process.starts,0)
        self.assertFalse(self.process.running)
    def test_interrupted_install_rolls_back_before_restarting(self):
        (self.worker/'kura_watcher.py').write_bytes(b'old-watcher')
        self.release['files'].append({'area':'watcher','name':'kura_watcher.py','before':sha(b'old-watcher'),'after':sha(b'new')})
        self.runner.tick(self.release); self.process.running=False
        import windows_release
        original=windows_release.os.replace
        def crash(src,dst):
            if Path(dst).name=='kura_watcher.py': raise KeyboardInterrupt()
            return original(src,dst)
        with patch.object(windows_release.os,'replace',side_effect=crash):
            with self.assertRaises(KeyboardInterrupt): self.runner.tick(self.release)
        self.assertEqual((self.worker/'kura_names.py').read_bytes(),b'new')
        self.assertEqual(self.runner.tick(self.release),'blocked')
        self.assertEqual((self.worker/'kura_names.py').read_bytes(),b'old')
        self.assertEqual((self.worker/'kura_watcher.py').read_bytes(),b'old-watcher')
        self.assertEqual(self.process.starts,1)

if __name__=='__main__': unittest.main()
