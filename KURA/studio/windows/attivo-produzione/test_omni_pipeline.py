"""Offline regression coverage for native Omni and the existing Relay pipeline."""
import json
import unittest
from unittest import mock

import instruction_sets as sets
import sheets_queue as queue
import test_selected_instructions as existing

OMNI_SCENE = '''subject_definitions:
<Subject 1> is Giulia in <Picture 1>.

summary:
[reference generation] A 5-second scene in a street.

retention_analysis:
<Subject 1>: <Picture 1>, fully_preserved in [Shot 1].

detailed_description:
[Shot 1] A medium eye-level view: <Subject 1> walks and smiles.

overall_soundscape:
Shot 1: soft footsteps.

non_diegetic_music:
Silent.'''
OMNI_FULL = 'GLOBAL KURA STYLE & RULES\nFlat paper illustration.\n\n' + OMNI_SCENE


class OmniIntegration(existing.OfflineInstructions):
    def test_native_validation_preserves_duration_and_rejects_malformed(self):
        self.assertEqual(sets.validate_omni_scene(OMNI_FULL, require_global=True), 5)
        self.assertEqual(sets.validate_omni_scene(OMNI_SCENE, require_global=False), 5)
        with self.assertRaises(sets.InstructionError):
            sets.validate_omni_scene(OMNI_FULL.replace('retention_analysis:', 'other:'), require_global=True)
        with self.assertRaises(sets.InstructionError):
            sets.validate_omni_scene(OMNI_FULL.replace('5-second', '30-second'), require_global=True)

    def test_normalization_does_not_invent_missing_or_duplicate_sections(self):
        for bad in (OMNI_SCENE.replace('retention_analysis:', 'other:'),
                    OMNI_SCENE.replace('summary:', 'summary:\nsummary:')):
            self.assertEqual(sets.normalize_generated_omni(bad), bad)
            with self.assertRaises(sets.InstructionError):
                sets.validate_omni_scene(sets.normalize_generated_omni(bad), require_global=False)

    def test_creative_srt_reaches_planner_and_native_prompt_reaches_renderer(self):
        selected = existing.revision(10, fmt='omni', style_text='GLOBAL KURA STYLE & RULES\nFlat paper illustration.')
        script = existing.STUB_PREPARER.replace(repr(existing.SCENE), repr(OMNI_SCENE))
        (self.folder / 'kura_prompt.py').write_text(script, encoding='utf-8')
        rid, _ = self.request('creative', selected, SRT=existing.CUES, **{'Durata (s)': '5'})
        with self.assertRaises(existing.AtRenderBoundary):
            self.run_request(rid)
        outgoing = self.sent()
        self.assertEqual(len(outgoing), 1)
        self.assertIn('subject_definitions', outgoing[0]['instructions'])
        self.assertNotIn('timed EVENT start-end', outgoing[0]['instructions'])
        self.assertIn('KURA VIAGGI', outgoing[0]['instructions'])
        self.assertEqual(self.packets[-1]['prompt'], OMNI_FULL)
        self.assertEqual(self.packets[-1]['duration_seconds'], 5.0)
        snap = sets.read_snapshot(self.db, rid)
        self.assertEqual(snap.meta['format'], 'omni')

    def test_native_ready_prompt_passes_verbatim_without_gpt(self):
        selected = existing.revision(11, fmt='omni', style_text='GLOBAL KURA STYLE & RULES\nFlat paper illustration.')
        rid, _ = self.request('provided', selected, **{'Prompt già pronto': OMNI_FULL, 'Durata (s)': '5'})
        self.worker.run_prompt = mock.Mock(side_effect=AssertionError('unexpected GPT call'))
        with self.assertRaises(existing.AtRenderBoundary):
            self.run_request(rid)
        self.assertEqual(self.packets[-1]['prompt'], OMNI_FULL)
        self.worker.run_prompt.assert_not_called()

    def test_native_parametric_revision_preserves_prompt_without_gpt(self):
        selected = existing.revision(12, fmt='omni', style_text='GLOBAL KURA STYLE & RULES\nFlat paper illustration.')
        parent, _ = self.request('provided', selected, **{'Prompt già pronto': OMNI_FULL, 'Durata (s)': '5', 'Seed': '7'})
        with self.assertRaises(existing.AtRenderBoundary):
            self.run_request(parent)
        self.simulate_completed_parent(parent)
        child, _ = self.request('inherited', selected, parent=parent, **{'Durata (s)': '5', 'Seed': '8'})
        self.worker.run_prompt = mock.Mock(side_effect=AssertionError('unexpected GPT call'))
        with self.assertRaises(existing.AtRenderBoundary):
            self.run_request(child)
        self.assertEqual(self.packets[-1]['prompt'], OMNI_FULL)
        self.assertEqual(self.packets[-1]['seed'], 8)
        self.worker.run_prompt.assert_not_called()


if __name__ == '__main__':
    unittest.main()
