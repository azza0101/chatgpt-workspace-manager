import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import kura_watcher

class UpdateGateTest(unittest.TestCase):
    def test_only_stops_when_update_requested(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(kura_watcher, 'BASE', Path(temp)):
            self.assertFalse(kura_watcher.update_pause_requested())
            (Path(temp)/'windows-update-pause').write_text('1')
            self.assertTrue(kura_watcher.update_pause_requested())
    def test_does_not_run_on_partial_installation(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(kura_watcher, 'BASE', Path(temp)):
            kura_watcher.check_update_consistent()
            (Path(temp)/'windows-update-inflight').write_text('1')
            with self.assertRaises(SystemExit): kura_watcher.check_update_consistent()

if __name__ == '__main__': unittest.main()
