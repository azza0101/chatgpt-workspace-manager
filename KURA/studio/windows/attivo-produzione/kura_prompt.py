"""One real KURA brief through the official ChatGPT plan usage endpoint."""
import json
import re
import sys
import time
from pathlib import Path
import requests
from chatgpt_models import get_access_token
from selected_planner import send_planning_payload, planning_format
from instruction_sets import normalize_generated_omni, validate_omni_scene, InstructionError

KURA_PLANNER_CONTRACT = 1

def normalize_relay(prompt):
    prompt=re.sub(r'^\s*GLOBAL\s*:\s*', 'GLOBAL\n', prompt)
    return re.sub(r'(?im)^\s*(\d+(?:\.\d+)?\s*-\s*\d+(?:\.\d+)?)\s*(?:seconds?|secs?|s)?\s*\|',r'EVENT \1 |',prompt)

def main():
    brief = sys.stdin.read().strip()
    if not brief:
        raise SystemExit('Inserire un brief KURA su stdin.')
    instructions = ('Create one English ComfyUI Prompt Relay for the user brief. Return JSON with one string field prompt. '
        'Use GLOBAL followed by timed EVENT start-end | lines covering the requested duration, default 5 seconds, vertical 9:16. '
        'An SRT is editorial context, not a request to animate every subtitle. Produce exactly one scene for this request. '
        'Match the described scene to the relevant narration and preserve its timing, convert timeline timestamps to seconds starting at zero. '
        'Produce a clip of 1 to 25 seconds, choosing the relevant spoken passage if the SRT is longer. '
        'Use the supplied image as the reference for recurring characters and preserve their distinctive identity and colours; preserve Giulia and her octagonal glasses whenever she appears. '
        'Describe the specific setting, cast and actions in positive terms. A separate fixed style is added later by the program; focus the GLOBAL on scene-specific visual information. '
        'For requested visible text, specify its exact wording and the object it appears on. Show clear, physically readable action. '
        'Describe only a small number of consistent visual elements and meaningful actions. '
        'Include Total duration in seconds in GLOBAL and ensure the final EVENT ends at that duration.')
    token = get_access_token()
    start = time.monotonic()
    print('GPT_REQUEST_ATTEMPTED',file=sys.stderr,flush=True)
    payload={'model':'gpt-5.6-luna','instructions':instructions,'input':[{'role':'user','content':brief+'\nRestituisci JSON.'}],'store':False,'stream':True,
              'reasoning':{'effort':'low'},'text':{'format':{'type':'json_object'}}}
    def send(payload):
        return requests.post('https://api.openai.com/v1/responses', headers={'Authorization': 'Bearer '+token}, json=payload, stream=True, timeout=(15,180))
    with send_planning_payload(payload, send) as res:
        if not res.ok:
            print('Inference HTTP',res.status_code)
            try:
                error = res.json().get('error', {})
                print('Codice:', error.get('code'), 'Parametro:', error.get('param'))
                print('Dettaglio:', str(error.get('message', ''))[:800])
                print('Campi risposta:', list(res.json().keys()))
                print('Dettaglio servizio:', str(res.json().get('detail', ''))[:800])
            except ValueError:
                print('Risposta di errore non JSON')
            return 1
        result = None
        for line in res.iter_lines(decode_unicode=True):
            if isinstance(line, bytes): line = line.decode('utf-8')
            if not line or not line.startswith('data: '): continue
            data = line[6:]
            if data == '[DONE]': continue
            event = json.loads(data)
            if event.get('type') == 'response.completed': result = event['response']
            if event.get('type') in ('error','response.failed'):
                err = event.get('error') or event.get('response', {}).get('error') or event
                message = str(err.get('message', '')).replace(token, '[REDACTED]')
                print('Inference non completata:', event.get('type'), 'codice:', err.get('code'), 'messaggio:', message[:800]); return 1
    if not result:
        print('Stream terminato senza risposta completata'); return 1
    text = ''.join(c.get('text','') for x in result.get('output',[]) for c in x.get('content',[]) if c.get('type') == 'output_text')
    parsed = json.loads(text)
    prompt = parsed.get('prompt')
    fmt = planning_format()
    if isinstance(prompt, str) and fmt == 'relay':
        prompt = normalize_relay(prompt)
        parsed['prompt'] = prompt
    elif isinstance(prompt, str) and fmt == 'omni':
        prompt = normalize_generated_omni(prompt)
        parsed['prompt'] = prompt
    output = {'brief':brief,'response':parsed,'usage':result.get('usage'),'model':result.get('model'),'seconds':round(time.monotonic()-start,2)}
    Path(__file__).with_name('prova_vulcano_prompt.json').write_text(json.dumps(output,ensure_ascii=False,indent=2),encoding='utf-8')
    valid = isinstance(prompt, str) and bool(prompt.strip())
    if valid and fmt == 'omni':
        try:
            validate_omni_scene(prompt, require_global=bool(re.match(r'^\s*GLOBAL KURA STYLE', prompt, re.I)))
        except InstructionError:
            valid = False
    elif valid:
        valid = prompt.strip().startswith('GLOBAL') and 'EVENT' in prompt
    if not valid:
        print('Risposta salvata, ma prompt '+('Omni' if fmt == 'omni' else 'Relay')+' da correggere.')
        print(json.dumps({'usage':result.get('usage'),'seconds':output['seconds']},ensure_ascii=False))
        return 1
    print(json.dumps({'usage':result.get('usage'),'seconds':round(time.monotonic()-start,2)},ensure_ascii=False))
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
