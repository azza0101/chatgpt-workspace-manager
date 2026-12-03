import hashlib
import sqlite3
import tempfile
import unittest
from contextlib import contextmanager
from pathlib import Path
from unittest.mock import patch
from windows_release import WindowsUpdater, StartUncertain, WATCHER_FILES

def sha(b): return hashlib.sha256(b).hexdigest()

class FakeProcess:
    def __init__(self, running): self.running=running; self.starts=0
    def is_running(self): return self.running
    def start(self): self.running=True; self.starts+=1
    @contextmanager
    def guard(self):
        if self.running: raise ValueError('occupied')
        yield

class FakeEngine:
    def __init__(self): self.running=True;self.ready=False;self.stops=0;self.starts=0;self.paused=False
    def is_running(self): return self.running
    def pause(self): self.paused=True
    def unpause(self): self.paused=False
    def status(self): return {'ready':self.ready,'pid':123,'executable':'python.exe'}
    def stop(self,info):
        if not self.ready: raise ValueError('busy')
        self.running=False;self.stops+=1
    def start(self,executable): self.running=True;self.starts+=1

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
    def test_signed_clean_reference_asset_installs_without_overwriting_other_files(self):
        name='kura_giulia_reference_pulita.png'
        self.assertIn(name,WATCHER_FILES)
        self.release['files']=[{'area':'watcher','name':name,'before':None,'after':sha(b'new')}]
        self.process.running=False
        self.assertEqual(self.runner.tick(self.release),'installed')
        self.assertEqual((self.worker/name).read_bytes(),b'new')
        self.assertEqual((self.worker/'kura_names.py').read_bytes(),b'old')
    def test_unapproved_draft_never_pauses_or_installs(self):
        self.release['approved']=False
        self.assertEqual(self.runner.tick(self.release),'idle')
        self.assertFalse((self.data/'windows-update-pause').exists())
        self.assertEqual((self.worker/'kura_names.py').read_bytes(),b'old')
    def test_changed_release_cancels_wait_and_restarts_original_worker(self):
        self.assertEqual(self.runner.tick(self.release),'waiting')
        self.process.running=False
        draft=dict(self.release,version=2,approved=False)
        self.assertEqual(self.runner.tick(draft),'waiting')
        self.assertFalse((self.data/'windows-update-pause').exists())
        self.assertEqual((self.worker/'kura_names.py').read_bytes(),b'old')
        self.assertEqual(self.process.starts,1)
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
    def test_engine_update_waits_for_comfy_and_restarts_both_services(self):
        folder=self.root/'engine';folder.mkdir();(folder/'server.py').write_bytes(b'old-engine')
        self.release['files'].append({'area':'engine','name':'server.py','before':sha(b'old-engine'),'after':sha(b'new')})
        engine=FakeEngine()
        self.runner=WindowsUpdater(self.worker,self.updater,self.data,self.state,lambda *_:b'new',self.process,engine,folder)
        self.assertEqual(self.runner.tick(self.release),'waiting')
        self.process.running=False
        self.assertEqual(self.runner.tick(self.release),'waiting')
        self.assertEqual((folder/'server.py').read_bytes(),b'old-engine')
        self.assertTrue(engine.paused);self.assertEqual(engine.stops,0)
        engine.ready=True
        self.assertEqual(self.runner.tick(self.release),'installed')
        self.assertEqual((folder/'server.py').read_bytes(),b'new')
        self.assertEqual((engine.stops,engine.starts,self.process.starts),(1,1,1))
        self.assertFalse(engine.paused)
    def test_engine_offline_stays_offline(self):
        folder=self.root/'engine';folder.mkdir();(folder/'server.py').write_bytes(b'old-engine')
        self.release['files']=[{'area':'engine','name':'server.py','before':sha(b'old-engine'),'after':sha(b'new')}]
        engine=FakeEngine();engine.running=False;self.process.running=False
        runner=WindowsUpdater(self.worker,self.updater,self.data,self.state,lambda *_:b'new',self.process,engine,folder)
        self.assertEqual(runner.tick(self.release),'installed');self.assertEqual(engine.starts,0)
    def test_interrupted_engine_update_restores_files_and_both_services(self):
        folder=self.root/'engine';folder.mkdir();(folder/'server.py').write_bytes(b'old-engine')
        self.release['files'].append({'area':'engine','name':'server.py','before':sha(b'old-engine'),'after':sha(b'new')})
        engine=FakeEngine();engine.ready=True
        runner=WindowsUpdater(self.worker,self.updater,self.data,self.state,lambda *_:b'new',self.process,engine,folder)
        runner.tick(self.release);self.process.running=False
        import windows_release
        original=windows_release.os.replace
        def crash(src,dst):
            if Path(dst)==folder/'server.py': raise KeyboardInterrupt()
            return original(src,dst)
        with patch.object(windows_release.os,'replace',side_effect=crash):
            with self.assertRaises(KeyboardInterrupt):runner.tick(self.release)
        self.assertFalse(engine.running)
        self.assertEqual(runner.tick(self.release),'blocked')
        self.assertEqual((self.worker/'kura_names.py').read_bytes(),b'old')
        self.assertEqual((folder/'server.py').read_bytes(),b'old-engine')
        self.assertTrue(engine.running);self.assertEqual(engine.starts,1)
        self.assertEqual(self.process.starts,1);self.assertFalse(engine.paused)
    def test_uncertain_start_never_spawns_a_second_worker_or_rolls_back_running_code(self):
        self.runner.tick(self.release);self.process.running=False
        def uncertain(): self.process.starts+=1;raise StartUncertain('unknown')
        self.process.start=uncertain
        with self.assertRaises(StartUncertain):self.runner.tick(self.release)
        self.assertEqual((self.worker/'kura_names.py').read_bytes(),b'new')
        self.assertEqual(self.runner.tick(self.release),'blocked')
        self.assertEqual(self.process.starts,1)

if __name__=='__main__': unittest.main()
