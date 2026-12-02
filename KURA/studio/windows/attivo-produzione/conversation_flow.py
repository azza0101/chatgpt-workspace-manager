"""Deterministic routing of accepted edits in a KURA story tab."""
import re

ACCEPT = re.compile(r'^\s*(?:nessuna\s+modifica|nessuna\s+correzione|nessuna|va\s+bene|ok|approvata|approvato)[\s.!]*$', re.I)
NEXT = re.compile(r'^\s*(?:(?:nuova|nuovo|prossima|successiva)\s+)?(?:scena|scene|scène|clip)\s*(?:\d+|successiva|prossima)?\s*[:\-–]', re.I)
FINISH = re.compile(r'^\s*(?:fine|finito|finita|no|no\s+grazie|nessun[ae]\s+altr[ae]|non\s+ci\s+sono\s+altre\s+scene)[\s.!]*$',re.I)

def action(text, ordinal, previous_is_accept=False):
    text=text.strip()
    if ordinal==1: return 'scene'
    if FINISH.fullmatch(text): return 'finish'
    if ACCEPT.fullmatch(text): return 'accept'
    if NEXT.match(text) or previous_is_accept: return 'scene'
    return 'feedback'
