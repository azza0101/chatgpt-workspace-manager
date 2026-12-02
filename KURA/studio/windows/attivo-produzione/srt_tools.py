"""Parse SRT cues without guessing which cues belong to a visual scene."""
import re

TIMING=re.compile(r'(?m)^\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2})[,.](\d{3})(?:[^\n]*)$')

def millis(parts):
    h,m,s,ms=map(int,parts)
    if m>=60 or s>=60: raise ValueError('Timecode SRT non valido')
    return ((h*60+m)*60+s)*1000+ms

def parse_srt(text):
    text=text.replace('\r\n','\n').replace('\r','\n')
    cues=[]
    for match in TIMING.finditer(text):
        start,end=millis(match.groups()[:4]),millis(match.groups()[4:])
        if end<=start: raise ValueError('Intervallo SRT non valido')
        remainder=text[match.end():].lstrip('\n')
        content=re.split(r'\n\s*\n',remainder,maxsplit=1)[0].strip()
        cues.append({'start_ms':start,'end_ms':end,'text':content})
    return cues
