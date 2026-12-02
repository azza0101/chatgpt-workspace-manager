"""Extract submitted brief and later feedback while ignoring KURA status lines."""
import re

STATUS = re.compile(r'^\s*\[KURA-STATO\]')
READY = re.compile(r'\*\*[ \t]*$')

def submissions(text):
    pending=[]
    for line in text.splitlines():
        if STATUS.match(line):
            continue
        match=READY.search(line)
        if match:
            pending.append(line[:match.start()])
            value='\n'.join(pending).strip()
            if value:
                yield value
            pending=[]
        else:
            pending.append(line)
