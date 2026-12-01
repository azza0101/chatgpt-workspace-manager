"""One active-render scenario. No Google, ComfyUI, HTTP, model or GPU calls."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

import stop_stack_guard as security
from stop_integration import StopIntegration


class EarlyIntentTest(unittest.TestCase):
    def test_retry_verified_stack_then_stop_only_bound_prompt(self):
        rid = "11111111-1111-4111-8111-111111111111"
        rid_b = "22222222-2222-4222-8222-222222222222"
        prompt = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
        prompt_b = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
        job = "012345abcd"
        rows = [(rid, "intento"), (rid, "intento")]
        posts = []
        history = {}
        running = [prompt_b]

        class Ledger:
            def flags(self, target):
                return frozenset(event for key, event in rows if target == key)

            def append(self, target, event):
                nonlocal healthy
                rows.append((target, event))
                if event == "offerto":
                    healthy = False  # listener check fails once, before the POST

        def read_engine(path):
            if path == "/queue":
                return {"queue_running": [[0, running[0]]]}
            self.assertEqual(path, "/history/" + prompt)
            return history

        def send_stop(target):
            self.assertEqual(target, running[0])
            posts.append(target)
            running[0] = prompt_b
            raise TimeoutError("lost response after delivery")

        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "worker.db"
            with sqlite3.connect(db_path) as conn:
                conn.execute("""CREATE TABLE kura_render_stop_v1 (
                    request_id TEXT PRIMARY KEY,job_id TEXT UNIQUE,prompt_id TEXT UNIQUE,
                    claimed INTEGER NOT NULL DEFAULT 0)""")
                conn.execute("INSERT INTO kura_render_stop_v1 VALUES (?,?,?,0)", (rid, job, prompt))
            source = Path(tmp) / "server.py"
            source.touch()
            stamp = (datetime.now(timezone.utc) + timedelta(minutes=1)).isoformat()
            processes = {7860: (700, stamp), 8188: (800, stamp)}
            healthy = False

            def inspect_listeners():
                if not healthy:
                    raise OSError("bridge not ready")
                return dict(processes)

            with patch.object(security, "FILES", {source: "test"}), \
                 patch.object(security, "_valid_sources", return_value=True), \
                 patch.object(security, "_processes", side_effect=inspect_listeners):
                def open_control():
                    return StopIntegration(db_path, security.StackGuard(), None, None,
                                           ledger=Ledger(), get_json=read_engine, cancel_job=send_stop)

                control = open_control()
                self.addCleanup(control.close)
                self.assertIsNone(control.record(rid, job, prompt))
                healthy = True
                self.assertTrue(control.record(rid, job, prompt))
                self.assertEqual(control.poll(rid), "none")  # B still owns the GPU.
                running[0] = prompt
                processes[8188] = (801, stamp)
                self.assertEqual(control.poll(rid), "disabled")
                self.assertEqual(posts, [])
                processes[8188] = (800, stamp)
                self.assertEqual(control.poll(rid), "disabled")
                self.assertEqual(posts, [])
                healthy = True
                self.assertEqual(control.poll(rid), "uncertain")
                self.assertEqual(posts, [prompt])
                control.close()
                control = open_control()
                self.addCleanup(control.close)
                self.assertTrue(control.record(rid, job, prompt))
                rows.append((rid, "richiesto"))  # duplicate/legacy portal acknowledgement
                self.assertEqual(control.poll(rid), "none")
                history[prompt] = {"status": {"completed": False, "status_str": "error",
                    "messages": [["execution_interrupted", {"prompt_id": prompt}]]}}
                self.assertEqual(control.poll(rid), "confirmed")
                self.assertEqual(control.terminal(rid), "confirmed")
                self.assertEqual(posts, [prompt])
                self.assertEqual(rows.count((rid, "offerto")), 1)
                self.assertEqual(rows.count((rid, "interrotto")), 1)
                self.assertFalse(Ledger().flags(rid_b))
                self.assertEqual(running, [prompt_b])
                control.close()


if __name__ == "__main__":
    unittest.main()
