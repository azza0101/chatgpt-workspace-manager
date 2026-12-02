"""Submit the single queued test once; retain ambiguous submissions for review."""
import json, os, sqlite3, urllib.request
from pathlib import Path
from queue_store import QueueStore

base=Path(os.environ['LOCALAPPDATA'])/'RamblaAIStudio'
out=Path(__file__).with_name('prova_vulcano_render.json')
q=QueueStore(base/'kura-queue.sqlite3')
job=1
if q.status(job) != 'pending':
    raise SystemExit('Lavoro gia avviato o da verificare: nessun reinvio.')
prompt=Path(__file__).with_name('prova_vulcano_relay.txt').read_text(encoding='utf8')
body=json.dumps({'prompt':prompt,'seed':75230011,'steps':4,'aspect':'9:16','megapixels':0.6,'advanced':{'reference_image':'IMG_0326.JPG'}}).encode()
q.mark_submitting(job)
try:
    request=urllib.request.Request('http://127.0.0.1:7860/api/generate',data=body,headers={'Content-Type':'application/json'})
    with urllib.request.urlopen(request,timeout=60) as response:
        result=json.load(response)
    out.write_text(json.dumps(result,indent=2),encoding='utf8')
    print('Render inviato, job:',result['job'],'seed:',result['seed'])
except Exception as error:
    print('Invio incerto, non ripetere automaticamente:',type(error).__name__)
    raise
finally:
    q.close()
