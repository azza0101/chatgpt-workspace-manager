"""Add the tested KURA style to an AI-prepared scene without changing its events."""
import re
from pathlib import Path

STYLE_FILE=Path(__file__).with_name('stile_kura_05.txt')

def apply_style(scene, style=None):
    style=STYLE_FILE.read_text(encoding='utf-8').strip() if style is None else style.strip()
    if not style or not re.match(r'^\s*GLOBAL(?:\s|:|\||$)',scene,re.I):
        raise ValueError('Prompt della scena non valido: serve GLOBAL e almeno un EVENT.')
    event=re.search(r'(?mi)^\s*EVENT\s+\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?\s*\|',scene)
    if not event:
        raise ValueError('Prompt della scena non valido: serve almeno un EVENT con tempi.')
    if style in scene:
        return scene
    if re.search(r'(?mi)^\s*GLOBAL KURA STYLE\s*&\s*RULES\b',scene):
        raise ValueError('La scena contiene già uno stile KURA differente: verifica necessaria.')
    return scene[:event.start()].rstrip()+'\n\n'+style+'\n\n'+scene[event.start():]
