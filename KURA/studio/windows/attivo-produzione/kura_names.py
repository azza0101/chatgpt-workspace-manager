"""Deterministic, readable file names without a model call."""
import re
import unicodedata

def filename(title, brief, version):
    lines=[line.strip(' -:') for line in brief.splitlines() if line.strip()]
    scene=next((x for x in lines if re.match(r'^sc[eè]na\s*\d*\s*[:\-]',x,re.I)),None)
    if not scene:
        useful_title=not re.fullmatch(r'(?:tab|scheda)\s*\d+',title.strip(),re.I)
        scene=title.strip() if useful_title else next((x for x in lines if '-->' not in x and not x.isdigit()),'scena')
    scene=re.sub(r'^sc[eè]na\s*\d*\s*[:\-]\s*','',scene,flags=re.I)
    scene=unicodedata.normalize('NFKD',scene).encode('ascii','ignore').decode('ascii')
    words=re.findall(r'[A-Za-z0-9]+',scene)[:10]
    return '_'.join(words or ['scena'])+f'_v{version}.mp4'
