import unittest

try:
    import kura_launcher
except ImportError:
    kura_launcher=None


class FakeStack:
    def __init__(self,comfy=False,engine=False,watcher=False,starting=False,fail=False,sheet=True):
        self.comfy,self.engine,self.watcher,self.starting,self.fail,self.sheet=comfy,engine,watcher,starting,fail,sheet
        self.events=[]
    def notify(self,*args): self.events.append(('status',)+args)
    def comfy_ready(self): return self.comfy
    def comfy_running(self): return self.starting
    def start_comfy(self): self.events.append('start_comfy')
    def wait_comfy(self):
        self.events.append('wait_comfy')
        if self.fail: raise RuntimeError('Comfy non pronto')
        self.comfy=True
    def engine_ready(self): return self.engine
    def engine_running(self): return False
    def start_engine(self): self.events.append('start_engine')
    def wait_engine(self): self.events.append('wait_engine');self.engine=True
    def watcher_ready(self): return self.watcher
    def start_watcher(self): self.events.append('start_watcher')
    def wait_watcher(self): self.events.append('wait_watcher');self.watcher=True
    def sheet_ready(self): self.events.append('sheet');return self.sheet
    def update_check(self): self.events.append('updater')


class LauncherTest(unittest.TestCase):
    def setUp(self): self.assertIsNotNone(kura_launcher)
    def test_comfy_is_ready_before_engine_and_watcher_start(self):
        fake=FakeStack();kura_launcher.start_stack(fake)
        steps=[x for x in fake.events if isinstance(x,str)]
        self.assertEqual(steps[:6],['start_comfy','wait_comfy','start_engine','wait_engine','start_watcher','wait_watcher'])
    def test_existing_services_are_not_duplicated(self):
        fake=FakeStack(comfy=True,engine=True,watcher=True);kura_launcher.start_stack(fake)
        self.assertFalse(any(x in fake.events for x in ('start_comfy','start_engine','start_watcher')))
    def test_comfy_already_starting_is_waited_for(self):
        fake=FakeStack(starting=True);kura_launcher.start_stack(fake)
        self.assertNotIn('start_comfy',fake.events);self.assertIn('wait_comfy',fake.events)
    def test_watcher_stays_stopped_if_comfy_never_starts(self):
        fake=FakeStack(fail=True)
        with self.assertRaises(RuntimeError): kura_launcher.start_stack(fake)
        self.assertNotIn('start_watcher',fake.events)
    def test_sheet_failure_does_not_prevent_local_services(self):
        fake=FakeStack(sheet=False);kura_launcher.start_stack(fake)
        self.assertTrue(fake.watcher)
        self.assertTrue(any(isinstance(e,tuple) and 'verificare' in ' '.join(map(str,e)).lower() for e in fake.events))


if __name__=='__main__': unittest.main()
