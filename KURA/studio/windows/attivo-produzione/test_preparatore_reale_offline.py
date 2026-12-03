import contextlib
import hashlib
import importlib.util
import io
import json
import os
import pathlib
import shutil
import sys
import tempfile
import types
import unittest
from unittest import mock

import selected_planner

HERE = pathlib.Path(__file__).parent


class FakeResponse:
    ok = True
    def __init__(self, prompt='GLOBAL\nScene\nEVENT 0-5 | Action'): self.prompt=prompt
    def __enter__(self): return self
    def __exit__(self, *args): return False
    def iter_lines(self, decode_unicode=True):
        result = {'type':'response.completed','response':{'output':[{'content':[{'type':'output_text',
                  'text':json.dumps({'prompt':self.prompt})}]}],
                  'usage':{'input_tokens':7},'model':'fixture'}}
        yield 'data: '+json.dumps(result)
        yield 'data: [DONE]'


class RealPreparerOffline(unittest.TestCase):
    def run_preparer(self, selected, fmt='relay', prompt=None, style_separate=False):
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp)
            script = path/'kura_prompt.py'
            shutil.copyfile(HERE/'kura_prompt.py', script)
            if selected is not None:
                selected_planner.check_preparer(script)
                spec = path/'selection.json'
                spec.write_text(json.dumps({'instructions':selected,'sha256':hashlib.sha256(selected.encode()).hexdigest(),
                                            'format':fmt,'styleSeparate':style_separate}),encoding='utf-8')
                env = {selected_planner.CONTRACT_ENV:str(spec)}
            else:
                env = {selected_planner.CONTRACT_ENV:''}
            calls=[]
            def post(*args, **kwargs):
                calls.append(kwargs['json'])
                return FakeResponse(prompt) if prompt is not None else FakeResponse()
            fake_requests=types.SimpleNamespace(post=post)
            fake_models=types.SimpleNamespace(get_access_token=lambda:'test-token')
            name='temporary_preparer'
            module_spec=importlib.util.spec_from_file_location(name,script)
            module=importlib.util.module_from_spec(module_spec)
            with mock.patch.dict(sys.modules,{'requests':fake_requests,'chatgpt_models':fake_models}), \
                 mock.patch.dict(os.environ,env), mock.patch('sys.stdin',io.StringIO('Brief test')), \
                 contextlib.redirect_stdout(io.StringIO()),contextlib.redirect_stderr(io.StringIO()):
                module_spec.loader.exec_module(module)
                self.assertEqual(module.main(),0)
            return calls, (path/'selection.receipt').exists(), json.loads((path/'prova_vulcano_prompt.json').read_text(encoding='utf-8'))

    def test_selected_text_reaches_exactly_one_simulated_request(self):
        chosen='Selected V1\n🌊 testo esatto'
        calls,receipt,result=self.run_preparer(chosen)
        self.assertEqual(len(calls),1)
        self.assertTrue(calls[0]['instructions'].startswith(chosen))
        self.assertEqual(calls[0]['model'],'gpt-5.6-luna')
        self.assertEqual(calls[0]['reasoning'],{'effort':'low'})
        self.assertTrue(receipt)
        self.assertEqual(result['response']['prompt'],'GLOBAL\nScene\nEVENT 0-5 | Action')

    def test_legacy_request_keeps_original_instructions(self):
        calls,receipt,_=self.run_preparer(None)
        self.assertEqual(len(calls),1)
        self.assertIn('Create one English ComfyUI Prompt Relay',calls[0]['instructions'])
        self.assertFalse(receipt)

    def test_selected_instructions_also_require_the_actual_prompt_json_contract(self):
        chosen='Regole creative originali: conserva la scena.'
        calls,receipt,_=self.run_preparer(chosen)
        self.assertTrue(calls[0]['instructions'].startswith(chosen))
        self.assertIn('"prompt"',calls[0]['instructions'])
        self.assertIn('GLOBAL',calls[0]['instructions'])
        self.assertIn('EVENT',calls[0]['instructions'])
        self.assertTrue(receipt)

    def test_srt_is_editorial_only_with_selected_and_legacy_instructions(self):
        for selected in ('Regole creative selezionate.', None):
            calls, _, _ = self.run_preparer(selected)
            instructions = calls[0]['instructions'].lower()
            self.assertIn('srt is editorial reference only', instructions)
            self.assertIn('visible actions', instructions)
            self.assertIn('ambient sound and foley', instructions)
            self.assertIn('never reproduce', instructions)

    def test_native_omni_uses_real_preparer_and_preserves_returned_sections(self):
        from test_omni_pipeline import OMNI_SCENE
        calls, receipt, result = self.run_preparer('Regole OMNI.', fmt='omni', prompt=OMNI_SCENE, style_separate=True)
        self.assertEqual(len(calls), 1)
        self.assertTrue(receipt)
        self.assertIn('subject_definitions', calls[0]['instructions'])
        self.assertNotIn('timed EVENT start-end', calls[0]['instructions'])
        self.assertEqual(result['response']['prompt'], OMNI_SCENE)

    def test_native_omni_real_model_layout_is_normalized_before_validation(self):
        from test_omni_pipeline import OMNI_SCENE
        variant = OMNI_SCENE.replace(':\n', '\n').replace('[Shot 1] A medium', '[Shot 1 — 0:00–0:05] A medium')
        variant = variant.replace('Silent.', 'A cinematic soundtrack rises.')
        calls, _, result = self.run_preparer('Regole OMNI.', fmt='omni', prompt=variant, style_separate=True)
        prompt = result['response']['prompt']
        self.assertIn('subject_definitions:\n', prompt)
        self.assertIn('[Shot 1] 0:00–0:05 A medium', prompt)
        self.assertIn('non_diegetic_music:\nSilent.', prompt)
        self.assertNotIn('cinematic soundtrack', prompt)
        self.assertIn('subject_definitions:', calls[0]['instructions'])
        self.assertIn('non_diegetic_music: Silent.', calls[0]['instructions'])

    def test_native_omni_pipe_timing_and_inline_music_are_supported(self):
        from test_omni_pipeline import OMNI_SCENE
        variant = OMNI_SCENE.replace('[Shot 1] A medium', '[Shot 1 | 0.0–5.0s] A medium')
        variant = variant.replace('non_diegetic_music:\nSilent.', 'non_diegetic_music: Silent')
        _, _, result = self.run_preparer('Regole OMNI.', fmt='omni', prompt=variant, style_separate=True)
        prompt = result['response']['prompt']
        self.assertIn('[Shot 1] 0.0–5.0s A medium', prompt)
        self.assertIn('non_diegetic_music:\nSilent.', prompt)

if __name__=='__main__': unittest.main()
