"""Adapter at the existing preparer's final, already-authenticated send boundary.

A locally inspected kura_prompt.py calls send_planning_payload(payload, send) instead
of send(payload). The caller retains ownership of the model, endpoint and transport.
All creative jobs receive the shared SRT editorial rule. The watcher will not run
selected jobs until the local script declares the adapter and calls it explicitly.
"""
import ast
import hashlib
import json
import os
import re
from pathlib import Path

from instruction_sets import ERR_PREPARER, InstructionError, digest

CONTRACT_ENV = 'KURA_SELECTED_INSTRUCTIONS_V1'
RELAY_OUTPUT_CONTRACT = (
    '\n\nTechnical output contract: return exactly one JSON object with one string field "prompt". '
    'The value is the complete English Prompt Relay for the scene, beginning with GLOBAL on its own line, '
    'followed by scene description and timed EVENT start-end | description lines. '
    'Use the requested video duration in seconds and end the final EVENT at that duration. '
    'The fixed visual style is applied separately by the program.'
)
OMNI_OUTPUT_CONTRACT = (
    '\n\nTechnical output contract: return exactly one JSON object with one string field "prompt". '
    'Write one English native OmniRef scene with the six exact headings in this order, each on its own line: '
    'subject_definitions:, summary:, retention_analysis:, detailed_description:, overall_soundscape:, non_diegetic_music:. '
    'Use [reference generation] and the requested total duration in seconds in summary. '
    'Label the supplied image exactly <Picture 1>; when a character is present, label the first character <Subject 1>; '
    'use these tags consistently when referring to the image and character. '
    'Keep the precise way objects are held, carried or moved, the requested quantities and their positions. '
    'Describe the visible action in [Shot 1] and any subsequent timed shots; preserve the requested scene and reference roles. '
    'Use positive descriptions of visible elements and environmental sounds. '
    'For the last section write exactly non_diegetic_music: Silent. The overall soundscape is ambient foley.'
)
EDITORIAL_SRT_CONTRACT = (
    '\n\nFor this production, an SRT is editorial reference only: use its timecodes and meaning '
    'to plan the visible actions and movements requested in the separate scene brief. '
    'The editor adds the existing narration and subtitles during editing. Never reproduce SRT '
    'wording as spoken dialogue, narration, subtitles, captions, signs, or on-screen text in the '
    'video prompt. Only exact words explicitly requested on a specific object in the separate '
    'brief or feedback may be shown. '
    'Write the final video prompt in positive descriptive terms: '
    'visible actions, expressive gestures, ambient sound and foley. Express all visual directions '
    'as positive descriptions of the intended result, taking precedence over earlier template examples. '
    'This SRT rule takes precedence '
    'over any earlier instructions about SRT wording. In every scene, leave narration and subtitles '
    'to the editor. Describe only elements that are present; avoid mentioning the absence of text, '
    'dialogue or music in the video prompt. Do not copy these editorial instructions into the prompt.'
)


def scene_specific_brand_note(explicit_brief):
    """Clarify a named KURA backpack only in the scene that requests it."""
    text = explicit_brief or ''
    pattern = r'\b(?:zaino|backpack)\s+(?:(?:di|del|della|marca|brand|by|of)\s+)?kura\b|\bkura\s+(?:backpack|zaino)\b'
    for match in re.finditer(pattern, text, re.I):
        clause = re.split(r'[.!?;\n]', text[:match.start()])[-1][-80:]
        if not re.search(r'\b(?:no|non|senza|nessun[oa]?|not|without|pas|sans)\b', clause, re.I):
            return ('\nPER QUESTA SCENA: sullo zaino KURA richiesto, il logo mostra esattamente '
                    '"KURA VIAGGI", con "KURA" sopra "VIAGGI", lettere V-I-A-G-G-I.\n')
    return ''

ERR_SRT = ('ISTRUZIONI_SRT: il prompt contiene parlato, sottotitoli o testo copiato dall’SRT. '
           'Nessun render avviato: riprova o correggi il prompt.')
_SPEECH = re.compile(
    r'\b(?:voice[- ]?overs?|voices?|narration|narrators?|dialogues?|speech|'
    r'spoken\s+(?:\w+\s+){0,3}(?:words?|text|narration|dialogue)|speaks?|speaking|'
    r'talks?|talking|say|says|said|saying|sings?|singing|reads?\s+aloud|conversations?)\b', re.I)
_SUBTITLE = re.compile(
    r'\b(?:add|show|display|overlay|write|render|place|include|animate)\b[^\n.!?;]{0,80}\b(?:subtitles?|captions?)\b|'
    r'\b(?:subtitles?|captions?)\b[^\n.!?;]{0,80}\b(?:appears?|displays?|reads?|shown|visible|overlay)\b', re.I)
_QUOTED = re.compile(r'"([^"\n]+)"|“([^”\n]+)”|«([^»\n]+)»')
_AUDIO_TERMS = r'(?:narration|voice[- ]?over|subtitles?|captions?)'
_AUDIO_LIST = _AUDIO_TERMS + r'(?:\s*(?:,|and|or|/)\s*(?:the\s+)?' + _AUDIO_TERMS + r')*'
_EDITOR_NOTES = (
    re.compile(r'\b(?:please\s+)?leave\s+(?:the\s+)?'+_AUDIO_LIST+r'\s+(?:to|for)\s+(?:the\s+)?(?:video\s+)?editor\s*\.', re.I),
    re.compile(r'\b(?:the\s+)?editor\s+(?:will\s+|can\s+|should\s+)?(?:add|adds|handle|handles|insert|inserts)\s+(?:the\s+)?'+_AUDIO_LIST+r'\s+(?:later|afterwards|during editing|in post[- ]production)\s*\.', re.I),
    re.compile(r'\b(?:the\s+)?'+_AUDIO_LIST+r'\s+(?:will be|are|is)\s+(?:added|handled|inserted)\s+(?:(?:later|afterwards)\s+)?(?:by\s+(?:the\s+)?editor|during editing|in post[- ]production)\s*\.', re.I),
)


def editorial_style_for_render(style):
    """Remove two production-style cues that can invite text or negative audio."""
    style = style.replace('leaving the lower-middle area quiet for later subtitles',
                          'keeping the lower-middle area visually calm and uncluttered')
    style = style.replace('AUDIO: NO MUSIC. NO DIALOGUE. NO SPOKEN WORDS. NO VOICEOVER. NO LIP SYNC. '
                          'Use the environmental sounds and SFX specified in the scene.',
                          'AUDIO: Use the environmental sounds and SFX specified in the scene.')
    return style


def editorial_scene_for_render(scene, explicit_brief=''):
    # Replace the exact negative direction observed in the window scene, while
    # preserving it if a user actually requested those words as lettering.
    negative = 'No written text appears on any element.'
    if negative.casefold() not in (explicit_brief or '').casefold():
        scene = scene.replace(negative, 'Keep the surfaces clean and uncluttered.')
    # Remove only recognizable post-production notes, preserving quoted text
    # and any identical wording explicitly supplied by the editor.
    parts=re.split(r'("[^"\n]*"|“[^”\n]*”|«[^»\n]*»)',scene)
    for index in range(0,len(parts),2):
        for pattern in _EDITOR_NOTES:
            parts[index]=pattern.sub(lambda m: m.group(0) if m.group(0).casefold() in (explicit_brief or '').casefold() else '',parts[index])
    return ''.join(parts)


def combine_usage(usages):
    """Sum measured attempts; never turn missing provider usage into zero."""
    if len(usages)==1:
        return usages[0]
    def total(*keys):
        values=[]
        for item in usages:
            value=item
            for key in keys:
                value=value.get(key) if isinstance(value,dict) else None
            if not isinstance(value,(int,float)) or isinstance(value,bool): return None
            values.append(value)
        return sum(values)
    return {'input_tokens':total('input_tokens'),
            'input_tokens_details':{'cached_tokens':total('input_tokens_details','cached_tokens')},
            'output_tokens':total('output_tokens'),
            'output_tokens_details':{'reasoning_tokens':total('output_tokens_details','reasoning_tokens')},
            'total_tokens':total('total_tokens')}


def _words(text):
    return ' '.join(re.findall(r'\w+', text.casefold(), flags=re.UNICODE))


def _negated_at(text, start):
    # Legacy prompts may already say "no dialogue". Reject positive requests,
    # rather than treating an existing prohibition as a demand for speech.
    prefix = re.split(r'[.!?;\n|]', text[:start])[-1]
    match = re.search(r'\b(?:no|without|avoid|omit|exclude)\b([^.!?;\n|]*)$', prefix, re.I)
    if not match:
        return False
    allowed = {'additional','any','audible','captions','caption','dialogue','dialogues',
               'human','logos','logo','music','narration','narrator','no','or','and','recorded',
               'spoken','speech','subtitles','subtitle','text','visible','voice','voices',
               'voiceover','over','words','word','written'}
    return all(word in allowed for word in re.findall(r'\w+', match.group(1).casefold()))


def _explicit_visible_quote(prompt, match, allowed):
    for quote in _QUOTED.finditer(prompt):
        if not (quote.start() < match.start() and match.end() <= quote.end()):
            continue
        words=_words(next(part for part in quote.groups() if part is not None))
        if not words or not re.search(r'(?<!\w)'+re.escape(words)+r'(?!\w)',allowed):
            return False
        before=prompt[max(0,quote.start()-140):quote.start()]
        return bool(re.search(r'\b(?:sign|poster|label|board|card|banner|voucher|screen|book|map|carton|box)\b[^.!?;\n]{0,80}\b(?:reads?|says?|shows?|displays?|labelled|labeled|printed|written|text|lettering)\b[^.!?;\n]{0,30}$',before,re.I))
    return False


def validate_editorial_relay(prompt, cues, explicit_brief=''):
    """Stop clear SRT-to-speech or SRT-to-caption leaks before rendering."""
    allowed = _words(explicit_brief or '')
    for pattern in (_SPEECH, _SUBTITLE):
        for match in pattern.finditer(prompt):
            if _explicit_visible_quote(prompt,match,allowed):
                continue
            if pattern is _SPEECH and match.group().casefold() in ('say', 'says', 'said', 'saying'):
                # "A sign says ..." is lettering, not speech, when the brief explicitly supplies it.
                before = prompt[max(0, match.start()-80):match.start()]
                quote = _QUOTED.match(prompt[match.end():].lstrip())
                if (re.search(r'\b(?:sign|poster|label|board|card|banner|voucher|screen|book|map)\s+(?:clearly\s+)?$', before, re.I)
                        and quote):
                    words = _words(next(part for part in quote.groups() if part is not None))
                    if words and re.search(r'(?<!\w)'+re.escape(words)+r'(?!\w)', allowed):
                        continue
            if not _negated_at(prompt, match.start()):
                raise InstructionError(ERR_SRT)
    if not cues:
        return
    transcript = ' '.join(_words(cue.get('text', '')) for cue in cues)
    for match in _QUOTED.finditer(prompt):
        phrase = _words(next(part for part in match.groups() if part is not None))
        if len(phrase) < 3:
            continue
        bounded = r'(?<!\w)' + re.escape(phrase) + r'(?!\w)'
        if re.search(bounded, transcript) and not re.search(bounded, allowed):
            raise InstructionError(ERR_SRT)


def check_preparer(script):
    try:
        tree = ast.parse(script.read_bytes())
    except (OSError, SyntaxError, ValueError) as exc:
        raise InstructionError(ERR_PREPARER) from exc
    declares_contract = any(isinstance(node, ast.Assign) and
        any(isinstance(target, ast.Name) and target.id == 'KURA_PLANNER_CONTRACT' for target in node.targets) and
        isinstance(node.value, ast.Constant) and type(node.value.value) is int and node.value.value == 1
        for node in tree.body)
    calls_adapter = any(isinstance(node, ast.Call) and (
        isinstance(node.func, ast.Name) and node.func.id == 'send_planning_payload' or
        isinstance(node.func, ast.Attribute) and node.func.attr == 'send_planning_payload'
    ) for node in ast.walk(tree))
    if not (declares_contract and calls_adapter):
        raise InstructionError(ERR_PREPARER)


def planning_format():
    path = os.environ.get(CONTRACT_ENV)
    if not path:
        return 'relay'
    spec = json.loads(Path(path).read_text(encoding='utf-8'))
    fmt = spec.get('format', 'relay')
    if fmt not in ('relay', 'omni'):
        raise InstructionError(ERR_PREPARER)
    return fmt


def send_planning_payload(payload, send):
    """Call this once on the final provider payload; return the transport's original result."""
    contract = os.environ.get(CONTRACT_ENV)
    if not contract:
        return send(dict(payload, instructions=payload['instructions']+EDITORIAL_SRT_CONTRACT))
    path = Path(contract)
    spec = json.loads(path.read_text(encoding='utf-8'))
    text = spec['instructions']
    inputs = payload.get('input') if isinstance(payload, dict) else None
    if (not isinstance(text, str) or
        not isinstance(payload, dict) or not isinstance(payload.get('instructions'), str) or
        payload.get('previous_response_id') or payload.get('prompt') or
        not isinstance(inputs, (str, list)) or
        isinstance(inputs,list) and any(isinstance(x,dict) and x.get('role') in ('developer','system') for x in inputs)):
        raise InstructionError(ERR_PREPARER)
    checksum = hashlib.sha256(text.encode('utf-8')).hexdigest()
    if checksum != spec['sha256']:
        raise InstructionError(ERR_PREPARER)
    # Keep the selected text byte-for-byte, and retain the preparer's output
    # protocol after it. Otherwise a set can accidentally remove the JSON schema.
    fmt = spec.get('format', 'relay')
    if fmt not in ('relay', 'omni'):
        raise InstructionError(ERR_PREPARER)
    if fmt == 'omni':
        output = OMNI_OUTPUT_CONTRACT + (
            ' The fixed GLOBAL style is applied separately: return only the six scene sections.'
            if spec.get('styleSeparate') else
            ' Start with GLOBAL KURA STYLE & RULES, then the six scene sections.')
    else:
        output = RELAY_OUTPUT_CONTRACT
    outgoing = dict(payload, instructions=text+output+EDITORIAL_SRT_CONTRACT)
    # Exclusive creation also stops an unnoticed second send in this selected job.
    try:
        with path.with_suffix('.receipt').open('x', encoding='utf-8') as receipt:
            receipt.write(checksum)
    except FileExistsError as exc:
        raise InstructionError(ERR_PREPARER) from exc
    return send(outgoing)

