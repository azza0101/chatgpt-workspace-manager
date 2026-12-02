import asyncio
import atexit
import importlib.util
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

# Import the real server with tiny isolated config files; no local user settings
# or model files are copied to the repository or needed by these tests.
_fixture=tempfile.TemporaryDirectory();atexit.register(_fixture.cleanup)
_app=Path(_fixture.name)/'app';_app.mkdir()
for _name in ('server.py','updater.py'): shutil.copyfile(Path(__file__).with_name(_name),_app/_name)
for _name in ('options.json','workflow_api.json'): (_app/_name).write_text('{}',encoding='utf-8')
sys.path.insert(0,str(_app))
_spec=importlib.util.spec_from_file_location('kura_engine_test',_app/'server.py')
server=importlib.util.module_from_spec(_spec);_spec.loader.exec_module(server)

class EngineUpdateTest(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.old=server.UPDATE_DIR;server.UPDATE_DIR=Path(self.tmp.name)
        self.addCleanup(setattr,server,'UPDATE_DIR',self.old)
        self.old_lock=server.UPDATE_GATE;server.UPDATE_GATE=asyncio.Lock()
        self.addCleanup(setattr,server,'UPDATE_GATE',self.old_lock)
        server.JOBS.clear();self.addCleanup(server.JOBS.clear)
    def pause(self): (server.UPDATE_DIR/'engine-update-pause').write_text('1')
    async def test_paused_engine_rejects_new_generation_and_upload(self):
        self.pause()
        with patch.object(server,'_generate_impl',AsyncMock()) as generate,patch.object(server,'_upload_impl',AsyncMock()) as upload:
            self.assertEqual((await server.h_generate(None)).status,503)
            self.assertEqual((await server.h_upload(None)).status,503)
            generate.assert_not_awaited();upload.assert_not_awaited()
    async def test_guard_waits_until_jobs_and_comfy_are_idle(self):
        self.pause();server.JOBS['a']={'done':False}
        with patch.object(server,'_comfy_queue_idle',AsyncMock(return_value=True)):
            r=await server.h_update_guard(None);self.assertFalse(json.loads(r.text)['ready'])
            server.JOBS['a']['done']=True
            r=await server.h_update_guard(None);self.assertTrue(json.loads(r.text)['ready'])
        with patch.object(server,'_comfy_queue_idle',AsyncMock(return_value=False)):
            r=await server.h_update_guard(None);self.assertFalse(json.loads(r.text)['ready'])
    async def test_guard_waits_for_submission_already_in_progress(self):
        started=asyncio.Event();finish=asyncio.Event()
        async def submit(_):
            started.set();await finish.wait();server.JOBS['a']={'done':False};return 'submitted'
        with patch.object(server,'_generate_impl',submit),patch.object(server,'_comfy_queue_idle',AsyncMock(return_value=True)):
            job=asyncio.create_task(server.h_generate(None));await started.wait();self.pause()
            guard=asyncio.create_task(server.h_update_guard(None));await asyncio.sleep(0)
            self.assertFalse(guard.done());finish.set();self.assertEqual(await job,'submitted')
            self.assertFalse(json.loads((await guard).text)['ready'])
    async def test_guard_requires_a_local_pause_request(self):
        self.assertEqual((await server.h_update_guard(None)).status,409)
    async def test_partial_install_blocks_manual_start(self):
        server.check_update_consistent()
        (server.UPDATE_DIR/'windows-update-inflight').write_text('1')
        with self.assertRaises(SystemExit): server.check_update_consistent()

if __name__=='__main__': unittest.main()
