"""Resolve immutable portal selections and keep instruction texts separate from scene/render data."""
import base64
import binascii
import hashlib
import json
import re
from dataclasses import dataclass

COLUMN = 'Selezione istruzioni'
QUEUED = 'Da elaborare · Istruzioni'
CATALOG_HEADER = ['ID revisione', 'ID set', 'Versione', 'SHA-256', 'Dati 1']
ERR_SNAPSHOT = 'ISTRUZIONI_SNAPSHOT: selezione mancante, modificata o incoerente.'
ERR_FORMAT = 'ISTRUZIONI_FORMATO: formato non supportato. Scegli un set Omni o Relay.'
ERR_MODE = 'ISTRUZIONI_MODALITA: modalità incompatibile con il contenuto o con la versione di partenza.'
ERR_STYLE = 'ISTRUZIONI_STILE: la scena contiene uno stile completo; usa un prompt pronto o correggi il set.'
ERR_PREPARER = 'ISTRUZIONI_PREPARATORE: il preparatore creativo locale deve supportare il set selezionato.'
ERR_RELAY = 'ISTRUZIONI_RELAY: il prompt richiede una sezione GLOBAL e almeno un EVENT Relay valido.'
ERR_OMNI = 'ISTRUZIONI_OMNI: il prompt richiede le sei sezioni Omni e una durata valida nella summary.'


def queued(rid):
    return QUEUED+' · '+rid


class InstructionError(ValueError):
    """Safe user-visible error. Never include prompts, credentials or raw exceptions."""


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def parse_json(text):
    try:
        value = json.loads(text)
    except (ValueError, TypeError, UnicodeError) as exc:
        raise InstructionError(ERR_SNAPSHOT) from exc
    if not isinstance(value, dict):
        raise InstructionError(ERR_SNAPSHOT)
    return value


@dataclass(frozen=True)
class Snapshot:
    mode: str
    meta: dict
    raw: bytes | None
    payload: dict

    @property
    def instructions(self):
        return self.payload.get('creativeText', '')

    @property
    def style(self):
        return self.payload.get('styleText', '')


def create_tables(db):
    db.execute('''CREATE TABLE IF NOT EXISTS kura_request_instructions_v1 (
        request_id TEXT PRIMARY KEY REFERENCES sheet_requests(request_id),
        mode TEXT NOT NULL, selection_json TEXT NOT NULL, archive BLOB,
        creative_text TEXT, style_text TEXT, scene_prompt TEXT, rendered_prompt TEXT)''')


def save_snapshot(db, rid, snap):
    db.execute('''INSERT INTO kura_request_instructions_v1
        (request_id,mode,selection_json,archive,creative_text,style_text) VALUES (?,?,?,?,?,?)''',
        (rid, snap.mode, json.dumps(snap.meta, ensure_ascii=False), snap.raw,
         snap.instructions if snap.raw is not None else None, snap.style if snap.raw is not None else None))


def read_snapshot(db, rid):
    row = db.execute('SELECT mode,selection_json,archive FROM kura_request_instructions_v1 WHERE request_id=?',
                     (rid,)).fetchone()
    if not row:
        return None
    mode, metadata, raw = row
    meta = parse_json(metadata)
    if raw is not None and (not isinstance(raw, bytes) or digest(raw) != meta.get('sha256')):
        raise InstructionError(ERR_SNAPSHOT)
    return Snapshot(mode, meta, raw, parse_json(raw) if raw is not None else {})


def validate_revision(meta, row):
    chunks = row[4:]
    if not chunks or any(not isinstance(s, str) or not s.startswith('~')
                         or not 1 < len(s) <= 24001 for s in chunks):
        raise InstructionError(ERR_SNAPSHOT)
    try:
        raw = base64.b64decode(''.join(s[1:] for s in chunks), validate=True)
    except (binascii.Error, UnicodeError, ValueError) as exc:
        raise InstructionError(ERR_SNAPSHOT) from exc
    if row[3] != meta.get('sha256') or digest(raw) != row[3]:
        raise InstructionError(ERR_SNAPSHOT)
    try:
        record = parse_json(raw.decode('utf-8', errors='strict'))
    except UnicodeError as exc:
        raise InstructionError(ERR_SNAPSHOT) from exc
    keys = ('schema', 'revisionId', 'name', 'version', 'format')
    if (not all(record.get(k) == meta.get(k) for k in keys) or
        record.get('revisionId') != f"{record.get('setId')}@{record.get('version')}" or
        str(row[2]) != str(record.get('version')) or row[1] != record.get('setId') or
        row[0] != record.get('revisionId') or not isinstance(record.get('name'), str) or not record['name'].strip() or
        type(record.get('version')) is not int or record['version'] < 1 or
        type(record.get('schema')) is not int or record['schema'] != 1 or
        record.get('format') not in ('relay','omni') or not isinstance(record.get('setId'), str) or
        not isinstance(record.get('creativeText'), str) or not isinstance(record.get('styleText'), str) or
        type(record.get('locked')) is not bool):
        raise InstructionError(ERR_SNAPSHOT)
    return Snapshot(meta['mode'], meta, raw, record)


def resolve(db, row, parent, reader):
    marker = row.get('Stato', '') == queued(row.get('ID richiesta', ''))
    encoded = row.get(COLUMN, '')
    if not marker and not encoded:
        return None
    meta = parse_json(encoded)
    mode = meta.get('mode')
    if type(meta.get('schema')) is not int or meta['schema'] != 1 or mode not in ('creative','provided','inherited'):
        raise InstructionError(ERR_SNAPSHOT)
    if mode == 'inherited':
        if not parent:
            raise InstructionError(ERR_MODE)
        source = read_snapshot(db, parent)
        if not source or source.raw is None:
            if 'revisionId' not in meta or meta['revisionId'] is not None:
                raise InstructionError(ERR_SNAPSHOT)
            return Snapshot(mode, meta, None, {})
        for key in ('schema', 'revisionId', 'name', 'version', 'format', 'sha256'):
            if meta.get(key) != source.meta.get(key):
                raise InstructionError(ERR_SNAPSHOT)
        return Snapshot(mode, meta, source.raw, source.payload)
    if not isinstance(meta.get('revisionId'), str) or not re.fullmatch(r'[0-9a-f]{64}',str(meta.get('sha256',''))):
        raise InstructionError(ERR_SNAPSHOT)
    if reader is None:
        raise InstructionError(ERR_SNAPSHOT)
    values = reader(meta['revisionId'])
    if len(values) != 1:
        raise InstructionError(ERR_SNAPSHOT)
    return validate_revision(meta, values[0])


def validate_relay_scene(scene, validator):
    native = re.search(r'(?mi)^\s*(?:#{1,6}\s*)?[{"\s]*(?:subject_definitions|retention_analysis|non_diegetic_music)\b', scene)
    if native:
        raise InstructionError(ERR_FORMAT)
    try:
        return validator(scene)
    except ValueError as exc:
        raise InstructionError(ERR_RELAY) from exc


def normalize_generated_omni(scene):
    """Repair unambiguous heading/shot spelling from generated scenes only."""
    headings = ('subject_definitions', 'summary', 'retention_analysis', 'detailed_description',
                'overall_soundscape', 'non_diegetic_music')
    pattern = (r'(?mi)^[ \t]*(?:#{1,6}[ \t]*)?(?:\*\*)?(' + '|'.join(headings) +
               r')(?:\*\*)?[ \t]*(?::[ \t]*|(?=$))')
    matches = list(re.finditer(pattern, scene))
    if tuple(match.group(1).lower() for match in matches) != headings:
        return scene
    def heading(match):
        inline = match.end() < len(scene) and scene[match.end()] not in '\r\n'
        return match.group(1).lower() + (': ' if inline else ':')
    scene = re.sub(pattern, heading, scene)
    scene = re.sub(r'(?i)\[Shot\s+(\d+)\s*[—–|:-]\s*([^\]\n]+)\]',
                   lambda match: '[Shot '+match.group(1)+'] '+match.group(2).strip(), scene)
    # Repair unambiguous generated reference labels while preserving literal quoted lettering.
    parts = re.split(r'("[^"\n]*"|“[^”\n]*”|«[^»\n]*»)', scene)
    for index in range(0, len(parts), 2):
        parts[index] = re.sub(r'(?i)\[(Picture|Subject)\s+([1-9]\d*)\]',
            lambda match: '<'+match.group(1).capitalize()+' '+match.group(2)+'>', parts[index])
    scene = ''.join(parts)
    # A sole explicit "the subject is" definition has an unambiguous first-subject label.
    definition = re.search(r'(?mis)(^subject_definitions:\s*)(.*?)(^summary:)', scene)
    if definition:
        text = definition.group(2)
        pieces = re.split(r'("[^"\n]*"|“[^”\n]*”|«[^»\n]*»)', text)
        candidates = sum(len(re.findall(r'(?i)\bthe subject is\b', pieces[i])) for i in range(0,len(pieces),2))
        if candidates == 1 and not re.search(r'<Subject\s+\d+>', text, re.I):
            for index in range(0,len(pieces),2):
                pieces[index] = re.sub(r'(?i)\bthe subject is\b', '<Subject 1> is', pieces[index], count=1)
            scene = scene[:definition.start(2)] + ''.join(pieces) + scene[definition.end(2):]
    # KURA's approved Omni format uses environmental foley and a silent music track.
    music = re.search(r'(?mi)^[ \t]*non_diegetic_music:', scene)
    scene = scene[:music.start()] + 'non_diegetic_music:\nSilent.'
    return scene


def validate_omni_scene(scene, require_global=True):
    """Validate the native text structure without changing the model prompt."""
    if not isinstance(scene, str) or not scene.strip():
        raise InstructionError(ERR_OMNI)
    headings = ('subject_definitions', 'summary', 'retention_analysis', 'detailed_description',
                'overall_soundscape', 'non_diegetic_music')
    pattern = r'(?mi)^\s*(' + '|'.join(headings) + r')\s*:\s*'
    matches = list(re.finditer(pattern, scene))
    if tuple(m.group(1).lower() for m in matches) != headings:
        raise InstructionError(ERR_OMNI)
    prefix = scene[:matches[0].start()].strip()
    if require_global and not re.match(r'^GLOBAL KURA STYLE\s*&\s*RULES\b', prefix, re.I):
        raise InstructionError(ERR_OMNI)
    if not require_global and prefix:
        raise InstructionError(ERR_OMNI)
    parts = [scene[m.end():matches[i+1].start() if i+1 < len(matches) else len(scene)].strip()
             for i, m in enumerate(matches)]
    if any(not part for part in parts) or '[reference generation]' not in parts[1].lower():
        raise InstructionError(ERR_OMNI)
    duration = re.search(r'(?i)\b(\d+(?:\.\d+)?)\s*(?:-\s*)?(?:seconds?|secs?|s)\b', parts[1])
    if not duration or not 1 <= float(duration.group(1)) <= 25:
        raise InstructionError(ERR_OMNI)
    if not re.search(r'(?mi)^\s*\[Shot\s+1\]', parts[3]):
        raise InstructionError(ERR_OMNI)
    return float(duration.group(1))


def validate_scene(snapshot, scene, relay_validator, require_global=True):
    fmt = snapshot.meta.get('format', 'relay') if snapshot else (
        'omni' if re.match(r'^\s*(?:GLOBAL KURA STYLE\s*&\s*RULES|subject_definitions)\b', scene or '', re.I) else 'relay')
    if fmt == 'omni':
        return validate_omni_scene(scene, require_global=require_global)
    if fmt == 'relay':
        return validate_relay_scene(scene, relay_validator)
    raise InstructionError(ERR_FORMAT)


def compose_omni_scene(snapshot, scene, style_for_render=None):
    style = snapshot.style if style_for_render is None else style_for_render
    if not style.strip():
        return scene, validate_omni_scene(scene, require_global=True)
    duration = validate_omni_scene(scene, require_global=False)
    prefix = style.strip()
    if not re.match(r'^GLOBAL KURA STYLE\s*&\s*RULES\b', prefix, re.I):
        prefix = 'GLOBAL KURA STYLE & RULES\n' + prefix
    composed = prefix + '\n\n' + scene.strip()
    if validate_omni_scene(composed, require_global=True) != duration:
        raise InstructionError(ERR_OMNI)
    return composed, duration


def compose_scene(snapshot, scene, validator, style_for_render=None):
    duration = validate_relay_scene(scene, validator)
    style = snapshot.style if style_for_render is None else style_for_render
    if not style.strip():
        return scene, duration
    # The production entry point accepts one complete Relay prompt. Keep the scene's EVENT lines intact.
    if (style in scene or re.search(r'(?mi)^\s*GLOBAL KURA STYLE\s*&\s*RULES\b', scene)):
        raise InstructionError(ERR_STYLE)
    if re.search(r'(?mi)^\s*EVENT\b', style):
        raise InstructionError(ERR_STYLE)
    # A style heading is valid prose inside the scene's single GLOBAL block.
    first_event = re.search(r'(?mi)^[ \t]*EVENT\b', scene)
    prefix = scene[:first_event.start()].rstrip()
    composed = prefix+'\n\n'+style+'\n\n'+scene[first_event.start():]
    if validate_relay_scene(composed, validator) != duration:
        raise InstructionError(ERR_STYLE)
    return composed, duration

