import unittest

import selected_planner
from selected_planner import validate_editorial_relay
from instruction_sets import Snapshot, compose_scene
from instruction_sets import InstructionError


CUES = [{'start_ms': 0, 'end_ms': 1000, 'text': '10 giorni in una'},
        {'start_ms': 1000, 'end_ms': 2000, 'text': 'capitale europea'}]


class EditorialSrtTest(unittest.TestCase):
    def test_brand_notes_are_only_in_the_explicit_matching_scene(self):
        self.assertNotIn('backpack', selected_planner.EDITORIAL_SRT_CONTRACT.lower())
        self.assertEqual(selected_planner.scene_specific_brand_note('Giulia guarda il cielo.'), '')
        self.assertEqual(selected_planner.scene_specific_brand_note('Giulia usa uno zaino e vede un cartello KURA.'), '')
        self.assertEqual(selected_planner.scene_specific_brand_note('Uno zaino non è di KURA.'), '')
        self.assertEqual(selected_planner.scene_specific_brand_note('Giulia non porta uno zaino KURA.'), '')
        self.assertIn('KURA VIAGGI', selected_planner.scene_specific_brand_note('Giulia apre lo zaino KURA.'))

    def test_editorial_note_variants_are_removed_without_losing_action(self):
        notes = ('Leave the narration and the subtitles to the video editor.',
                 'Narration and subtitles will be added later by the editor.',
                 'The editor will add subtitles during editing.')
        for note in notes:
            with self.subTest(note=note):
                scene = 'GLOBAL\nGiulia packs medicines. '+note+'\nEVENT 0-3 | She smiles.'
                clean = selected_planner.editorial_scene_for_render(scene, 'Giulia prepara i farmaci.')
                self.assertIn('Giulia packs medicines.', clean)
                self.assertNotIn(note, clean)
                validate_editorial_relay(clean, [], 'Giulia prepara i farmaci.')

    def test_editorial_wording_in_requested_sign_is_not_stripped(self):
        note='The editor will add subtitles during editing.'
        scene='GLOBAL\nA sign reads "'+note+'".\nEVENT 0-3 | Giulia points at it.'
        self.assertEqual(selected_planner.editorial_scene_for_render(scene,scene),scene)
        validate_editorial_relay(scene,[],scene)

    def test_usage_keeps_unknown_fields_unknown_across_retries(self):
        measured={'input_tokens':100,'input_tokens_details':{'cached_tokens':10},'output_tokens':20,
                  'output_tokens_details':{'reasoning_tokens':5},'total_tokens':120}
        combined=selected_planner.combine_usage([measured,None])
        self.assertIsNone(combined['input_tokens'])
        self.assertIsNone(combined['input_tokens_details']['cached_tokens'])
        self.assertIsNone(combined['total_tokens'])

    def test_editor_instruction_echo_does_not_block_or_reach_render(self):
        scene = 'GLOBAL\nGiulia packs medicines. Leave narration and subtitles to the editor.\nEVENT 0-3 | She smiles.'
        clean = selected_planner.editorial_scene_for_render(scene, 'Giulia prepara i farmaci.')
        self.assertNotIn('Leave narration', clean)
        self.assertIn('Giulia packs medicines', clean)
        validate_editorial_relay(clean, [], 'Giulia prepara i farmaci.')
    def test_subtitles_are_rejected_even_without_srt(self):
        text = 'GLOBAL\nGiulia opens a window.\nEVENT 0-3 | Display subtitles showing the weather.'
        with self.assertRaises(InstructionError):
            validate_editorial_relay(text, [], 'Giulia apre una finestra.')

    def test_fixed_style_does_not_suggest_subtitles_or_use_negative_audio(self):
        original = ('Keep the action above the frame centre, leaving the lower-middle area quiet for later subtitles.\n'
                    'AUDIO: NO MUSIC. NO DIALOGUE. NO SPOKEN WORDS. NO VOICEOVER. NO LIP SYNC. '
                    'Use the environmental sounds and SFX specified in the scene.')
        self.assertTrue(hasattr(selected_planner, 'editorial_style_for_render'))
        safe = selected_planner.editorial_style_for_render(original)
        self.assertNotIn('subtitle', safe.lower())
        self.assertNotIn('NO DIALOGUE', safe)
        self.assertIn('environmental sounds and SFX', safe)
        snap = Snapshot('creative', {}, None, {'styleText': original})
        composed, _ = compose_scene(snap, 'GLOBAL\nGiulia.\nEVENT 0-5 | Action.', lambda _: 5,
                                    style_for_render=safe)
        self.assertEqual(snap.style, original)
        self.assertIn(safe, composed)
        self.assertNotIn('subtitle', composed.lower())

    def test_known_negative_text_sentence_becomes_positive_direction(self):
        self.assertTrue(hasattr(selected_planner, 'editorial_scene_for_render'))
        scene = 'GLOBAL\nGiulia opens a window. No written text appears on any element.\nEVENT 0-3 | She looks up.'
        safe = selected_planner.editorial_scene_for_render(scene, 'Giulia apre una finestra.')
        self.assertNotIn('No written text', safe)
        self.assertIn('clean and uncluttered', safe)
        requested = 'A sign reads "No written text appears on any element."'
        self.assertEqual(selected_planner.editorial_scene_for_render(requested, requested), requested)

    def test_srt_narration_and_caption_are_rejected(self):
        bad = [
            'GLOBAL\nAudio: footsteps and the spoken Italian narration matching the subtitles.\nEVENT 0-5 | A walk.',
            'GLOBAL\nA walk.\nEVENT 0-5 | Display the exact subtitle "10 giorni in una".',
            'GLOBAL\nA walk.\nEVENT 0-5 | A sign reads "capitale europea".',
        ]
        for text in bad:
            with self.subTest(text=text), self.assertRaises(InstructionError):
                validate_editorial_relay(text, CUES, 'Una ragazza cammina in città.')

    def test_visual_action_and_foley_are_allowed(self):
        text = 'GLOBAL\nA woman walks through a city. Footsteps and city ambience.\nEVENT 0-5 | She looks around.'
        validate_editorial_relay(text, CUES, 'Una ragazza cammina in città.')

    def test_sign_text_explicitly_requested_in_brief_is_allowed(self):
        text = 'GLOBAL\nA sign reads "capitale europea".\nEVENT 0-5 | Giulia shows the sign.'
        validate_editorial_relay(text, CUES, 'Un cartello con scritto "capitale europea".')
        text = 'GLOBAL\nA sign says "SIATE RISPETTOSI".\nEVENT 0-5 | Giulia shows the sign.'
        validate_editorial_relay(text, [], 'Un cartello con scritto "SIATE RISPETTOSI".')

    def test_negated_legacy_voice_description_is_not_a_positive_voice_request(self):
        for rule in ('No voice-over, subtitles, or captions.',
                     'No additional written text, logos, or voice-over.',
                     'No voice-over, no spoken dialogue, no subtitles.',
                     'No dialogue or voice-over.'):
            text = 'GLOBAL\nAmbient sound only. ' + rule + '\nEVENT 0-5 | She walks.'
            with self.subTest(rule=rule):
                validate_editorial_relay(text, CUES, 'Una ragazza cammina.')

    def test_speech_after_an_unrelated_prohibition_is_still_rejected(self):
        text = 'GLOBAL\nNo music, add a voiceover.\nEVENT 0-5 | Giulia walks.'
        with self.assertRaises(InstructionError):
            validate_editorial_relay(text, CUES, 'Una ragazza cammina.')


if __name__ == '__main__':
    unittest.main()
