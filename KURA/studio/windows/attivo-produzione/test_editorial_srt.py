import unittest

from selected_planner import validate_editorial_relay
from instruction_sets import InstructionError


CUES = [{'start_ms': 0, 'end_ms': 1000, 'text': '10 giorni in una'},
        {'start_ms': 1000, 'end_ms': 2000, 'text': 'capitale europea'}]


class EditorialSrtTest(unittest.TestCase):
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
