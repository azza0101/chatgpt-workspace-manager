"""Manual KURA watcher. A standalone ** line submits one request per Docs tab."""
import json
import hashlib
import os
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import re
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
import instruction_sets as sets
import selected_planner
from sheets_queue import validate_relay
import uuid
import requests

from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload
from tab_queue import requests_from_tabs
from tab_queue import tab_text
from revision_parser import submissions
from srt_tools import parse_srt
from conversation_flow import action
from kura_names import filename
from parametrics import classify,apply_changes
from gui_protocol import unpack
from usage_ledger import ensure_schema,record_usage

DOC = '1nEYdYlfSyF0wTRNbgRCMzimbxS9upmmjyvf0FtQ-thk'
FOLDER = '1btJXLvHsqxgIOdAOC1M53XLLnE_U_qgd'
BASE = Path(os.environ['LOCALAPPDATA']) / 'RamblaAIStudio'
HERE = Path(__file__).resolve().parent
API = 'http://127.0.0.1:7860'

class RenderStopped(Exception): pass
class StopUncertain(Exception): pass
class RenderFailed(Exception): pass

def update_pause_requested():
    return (BASE/'windows-update-pause').exists()

def check_update_consistent():
    if (BASE/'windows-update-inflight').exists():
        raise SystemExit('Aggiornamento KURA incompleto: controllo e ripristino necessari.')

def make_comfy_status_publisher(sheets_factory, spreadsheet_id):
    # Construct and use the client in the monitor thread, never the main thread.
    sheets=None
    def publish(status,checked_at_ms):
        nonlocal sheets
        if sheets is None: sheets=sheets_factory()
        sheets.spreadsheets().values().update(
            spreadsheetId=spreadsheet_id,range="'Stato servizi'!A2:B2",valueInputOption='RAW',
            body={'values':[[status,checked_at_ms]]}).execute(num_retries=0)
    return publish

def open_db():
    db = sqlite3.connect(str(BASE / 'kura-watcher.sqlite3'))
    db.execute('''CREATE TABLE IF NOT EXISTS jobs (
        tab_id TEXT PRIMARY KEY, title TEXT NOT NULL, brief TEXT NOT NULL,
        state TEXT NOT NULL, job_id TEXT, seed INTEGER, output TEXT, drive_id TEXT, error TEXT,
        prompt TEXT, usage TEXT, reference TEXT)''')
    columns={row[1] for row in db.execute('PRAGMA table_info(jobs)')}
    for column in ('prompt','usage','reference','config_json','prompt_id'):
        if column not in columns: db.execute('ALTER TABLE jobs ADD COLUMN '+column+' TEXT')
    db.commit()
    ensure_schema(db)
    db.execute('''CREATE TABLE IF NOT EXISTS render_variants (
        request_id TEXT NOT NULL, variant INTEGER NOT NULL, state TEXT NOT NULL,
        config_json TEXT NOT NULL, seed INTEGER, job_id TEXT, prompt_id TEXT,
        output TEXT, drive_id TEXT, drive_url TEXT, render_seconds REAL,
        PRIMARY KEY(request_id,variant))''')
    db.commit()
    return db

def update(db, tab_id, **values):
    allowed = {'state','job_id','seed','output','drive_id','error','prompt','usage','reference','config_json','prompt_id'}
    if not values.keys() <= allowed: raise ValueError('invalid column')
    with db:
        db.execute('UPDATE jobs SET '+', '.join(k+'=?' for k in values)+' WHERE tab_id=?', (*values.values(),tab_id))

def write_status(docs, tab_id, text, link=None):
    message='\n[KURA-STATO] '+text+'\n'
    requests=[{'insertText': {'endOfSegmentLocation': {'tabId':tab_id}, 'text':message}}]
    body={'requests':requests}
    if link:
        document=docs.documents().get(documentId=DOC,includeTabsContent=True).execute()
        def find_tab(tabs):
            for tab in tabs:
                if tab.get('tabProperties',{}).get('tabId') == tab_id: return tab
                result=find_tab(tab.get('childTabs',[]))
                if result: return result
            return None
        tab=find_tab(document.get('tabs',[]))
        if not tab or link not in message: raise ValueError('Scheda o link non trovati')
        end=tab['documentTab']['body']['content'][-1]['endIndex']-1
        offset=len(message[:message.index(link)].encode('utf-16-le'))//2
        length=len(link.encode('utf-16-le'))//2
        requests.append({'updateTextStyle':{'range':{'tabId':tab_id,'startIndex':end+offset,'endIndex':end+offset+length},
            'textStyle':{'link':{'url':link}},'fields':'link'}})
        body['writeControl']={'requiredRevisionId':document['revisionId']}
    docs.documents().batchUpdate(documentId=DOC,body=body).execute()

def call_api(path, body=None, timeout=30):
    payload = None if body is None else json.dumps(body).encode('utf-8')
    req = urllib.request.Request(API+path, data=payload, headers={'Content-Type':'application/json'})
    with urllib.request.urlopen(req,timeout=timeout) as response:
        return json.load(response)

def default_visual_reference():
    """Use the verified single-character asset when installed; never replace another input."""
    asset = HERE/'kura_giulia_reference_pulita.png'
    if not asset.is_file():
        print('Reference pulita non disponibile: uso la reference originale.',flush=True)
        return 'IMG_0326.JPG'
    data=asset.read_bytes()
    expected=hashlib.sha256(data).hexdigest()
    name='kura_giulia_pulita_'+expected[:16]+'.png'
    def view():
        return requests.get('http://127.0.0.1:8188/view',params={'filename':name,'type':'input'},timeout=15)
    current=view()
    if current.status_code==404:
        uploaded=requests.post(API+'/api/upload',files={'image':(name,data,'image/png')},timeout=60)
        uploaded.raise_for_status()
        if uploaded.json().get('name')!=name:
            raise RuntimeError('Reference pulita caricata con nome inatteso')
        current=view()
    if current.status_code!=200 or hashlib.sha256(current.content).hexdigest()!=expected:
        raise RuntimeError('Reference pulita non verificabile: il file esistente non viene sostituito')
    return name

def ensure_studio():
    try:
        health=call_api('/api/health',timeout=40)
    except (OSError, urllib.error.URLError):
        python = Path('Z:/Comfy-PORTABLE/ComfyUI_windows_portable_nvidia-NEW/ComfyUI_windows_portable/python_embeded/python.exe')
        server = HERE.parent/'kura-studio-rules'/'app'/'server.py'
        if not python.is_file() or not server.is_file(): raise RuntimeError('Kura Studio non trovato')
        subprocess.Popen([str(python),str(server)], cwd=str(server.parent),
            stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        for _ in range(20):
            time.sleep(1)
            try:
                health=call_api('/api/health',timeout=40)
                break
            except (OSError, urllib.error.URLError): pass
        else: raise RuntimeError('Kura Studio non avviato')
    if not health.get('engine') or health.get('missing_nodes') or health.get('missing_models'):
        raise RuntimeError('Motore o componenti mancanti')

def run_prompt(brief, selected=None):
    if selected is None:
        return _run_prompt(brief, None)
    script=HERE/'kura_prompt.py'
    selected_planner.check_preparer(script)
    instructions=selected.instructions
    with tempfile.TemporaryDirectory(prefix='kura-planner-') as tmp:
        contract=Path(tmp)/'selection.json'
        checksum=sets.digest(instructions.encode('utf-8'))
        contract.write_text(json.dumps({'instructions':instructions,'sha256':checksum,
                            'format':selected.meta.get('format','relay'),
                            'styleSeparate':bool(selected.style.strip())},ensure_ascii=False),
                            encoding='utf-8')
        env=dict(os.environ, PYTHONIOENCODING='utf-8', **{selected_planner.CONTRACT_ENV: str(contract)})
        result=_run_prompt(brief, env)
        receipt=contract.with_suffix('.receipt')
        if not receipt.is_file() or receipt.read_text(encoding='utf-8') != checksum:
            # A returning legacy planner may already have consumed a call. Do not resubmit.
            error=sets.InstructionError(sets.ERR_PREPARER)
            error.gpt_calls=1
            _,error.saved_usage,error.saved_latency,error.saved_model=result
            raise error
        return result


def _run_prompt(brief, env):
    path = HERE/'prova_vulcano_prompt.json'
    if path.exists(): path.unlink()
    result = subprocess.run([sys.executable,str(HERE/'kura_prompt.py')], input=brief,
        text=True, encoding='utf-8', capture_output=True, timeout=240, env=env)
    if result.returncode or not path.exists():
        details='; '.join(result.stdout.strip().splitlines())[:500]
        error=RuntimeError('Preparazione prompt non riuscita: '+(details or 'errore locale'))
        error.gpt_calls=1 if 'GPT_REQUEST_ATTEMPTED' in result.stderr else 0
        error.saved_usage=None
        error.saved_latency=None
        error.saved_model=None
        if path.exists():
            data=json.loads(path.read_text(encoding='utf-8'))
            error.saved_usage=data.get('usage')
            error.saved_latency=data.get('seconds')
            error.saved_model=data.get('model')
            error.retryable_planning=(error.gpt_calls==1 and isinstance(data.get('response'),dict) and
                bool(re.search(r'Risposta salvata, ma prompt (?:Relay|Omni) da correggere\.', result.stdout)))
        raise error
    data=json.loads(path.read_text(encoding='utf-8'))
    return data['response']['prompt'], data.get('usage'), data.get('seconds'), data.get('model')

def previous_visual_reference(result):
    info=json.loads(result)
    query=urllib.parse.urlencode({'filename':info['filename'],'subfolder':info.get('subfolder',''),'download':'1'})
    with tempfile.TemporaryDirectory(prefix='kura-reference-') as tmp:
        video=Path(tmp)/'previous.mp4'
        image=Path(tmp)/('reference_'+uuid.uuid4().hex+'.png')
        with urllib.request.urlopen(API+'/api/video?'+query,timeout=120) as source,video.open('wb') as dest:
            while True:
                block=source.read(1024*1024)
                if not block: break
                dest.write(block)
        subprocess.run(['ffmpeg','-v','error','-ss','0.5','-i',str(video),'-frames:v','1','-y',str(image)],
                       check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=60)
        with image.open('rb') as stream:
            response=requests.post(API+'/api/upload',files={'image':(image.name,stream,'image/png')},timeout=60)
            response.raise_for_status()
            return response.json()['name']

def process(db, docs, drive, tab_id, title, brief, job_key=None, prior=None, story_context=None, version=1, scene_brief=None, continuity=None, scene_name=None, status_callback=None, upload_callback=None, reference_override=None, ready_prompt=None, render_stop=None, finish_callback=None, interrupt_callback=None, final_output_callback=None, selected=None, editorial_srt=None, editorial_brief=None):
    # Persist before each external side effect. Never retry ambiguous generation/upload automatically.
    job_key=job_key or tab_id
    scene_name=scene_name or title
    param=None
    kind='creative' if prior else 'generation'
    calls=0
    usage=None
    latency=None
    model=None
    render_seconds=None
    tracked=False
    notify_status=(status_callback if status_callback else lambda text,link=None: write_status(docs,tab_id,text,link=link))
    try:
        brief,gui=unpack(brief)
        if story_context:
            story_context=unpack(story_context)[0]
        if selected is None:
            param=classify(brief) if prior else None
        elif selected.mode == 'inherited':
            param={}
        elif selected.mode == 'provided':
            kind='provided'
        if gui and gui['action']=='modify' and not prior:
            raise RuntimeError('Non c\'è un video precedente da modificare')
        changes={k:v for k,v in (gui or {}).items() if k!='action'}
        requested_duration=changes.get('duration_seconds')
        if requested_duration is None and prior and isinstance(prior.get('config'),dict):
            requested_duration=prior['config'].get('duration_seconds')
        if param is not None:
            param.update(changes)
            kind='parametric'
            calls=0
        record_usage(db,job_key,scene=scene_name,version=version,kind=kind,calls=calls,usage=None,latency=None,outcome='planning')
        cues=parse_srt(brief)
        editorial_cues=(parse_srt(editorial_srt) if editorial_srt is not None else
                        (cues or (parse_srt(story_context) if story_context else [])))
        ensure_studio()
        update(db,job_key,state='planning')
        cached=db.execute('SELECT prompt,usage FROM jobs WHERE tab_id=?',(job_key,)).fetchone()
        planning_brief=brief
        if prior:
            planning_brief=('Revisione del video KURA precedente. Conserva la scena e l\'identita dei personaggi, '
                'adatta solo quanto richiesto nel feedback.\nPROMPT PRECEDENTE:\n'+prior.get('scene_prompt',prior['prompt'])+
                '\nFEEDBACK:\n'+brief)
        elif story_context and parse_srt(story_context) and not re.search(r'\b\d+(?:[.,]\d+)?\s*(?:second[io]|sec|s)\b',brief,re.I):
            planning_brief=('SRT E BRIEF ORIGINALE DI QUESTA STORIA:\n'+story_context+
                            '\nNUOVA SCENA DA GENERARE ORA:\n'+brief)
        elif cues:
            planning_brief=('SRT E INDICAZIONI PER LA STORIA:\n'+brief+
                            '\nGenera ora soltanto la prima scena descritta nelle indicazioni. '
                            'Usa gli indizi del parlato per trovare il tratto pertinente e converti il tempo a partire da 0.')
        reuse_continuity=bool(kind!='parametric' and continuity and re.search(r'\b(?:stess[oaie]|precedente|precedenti|same|previous|come prima|di prima)\b',brief,re.I))
        reference=reference_override or ('IMG_0326.JPG' if prior or reuse_continuity else default_visual_reference())
        if reuse_continuity:
            if not continuity.get('prompt') or not continuity.get('output'):
                raise RuntimeError('Reference della versione precedente non disponibile')
            planning_brief=('REFERENZA VISIVA: il fotogramma fornito proviene dal video precedente. '
                'Mantieni identità, forme e colori dei personaggi che il nuovo brief richiama come identici. '
                'Il nuovo brief determina ambiente e azione della nuova scena.\n'
                'PROMPT DEL VIDEO PRECEDENTE:\n'+continuity['prompt']+
                ('\nCONTESTO SRT E STORIA:\n'+story_context if story_context and parse_srt(story_context) and not re.search(r'\b\d+(?:[.,]\d+)?\s*(?:second[io]|sec|s)\b',brief,re.I) else '')+
                '\nNUOVA RICHIESTA:\n'+brief)
            reference=previous_visual_reference(continuity['output'])
        if kind=='parametric':
            if not prior or not prior.get('config'):
                raise RuntimeError('Parametri precedenti non registrati: verifica manuale necessaria')
            previous=prior['config']
            required={'seed','steps','width','height','duration_seconds','advanced'}
            advanced={'reference_image','style_lora','tao_lora','sampler','shift_video','shift_audio','keep_percent'}
            if not required <= previous.keys() or not isinstance(previous['advanced'],dict) or not advanced <= previous['advanced'].keys():
                raise RuntimeError('Parametri precedenti incompleti: verifica manuale necessaria')
            prompt=prior['prompt']
            config=apply_changes(prior['config'],param)
            reference=config.get('advanced',{}).get('reference_image')
        elif ready_prompt is not None:
            prompt=ready_prompt
            calls=0
        elif cached and cached[0]:
            prompt=cached[0]
            usage=json.loads(cached[1]) if cached[1] else None
            calls=None
            print('Uso il prompt gia salvato; nessuna nuova chiamata AI.',flush=True)
        else:
            calls=None
            record_usage(db,job_key,scene=scene_name,version=version,kind=kind,calls=None,usage=None,latency=None,outcome='planning')
            native_omni = bool(selected and selected.meta.get('format') == 'omni')
            if requested_duration is not None:
                seconds=format(float(requested_duration),'.3f').rstrip('0').rstrip('.')
                planning_brief+=('\nDURATA OBBLIGATORIA DEL VIDEO: '+seconds+' secondi. ' +
                    ('Indica questa durata nella summary e normalizza i tempi della scena a partire da 0.' if native_omni else
                     'Fai iniziare gli EVENT a 0 e terminare l’ultimo EVENT esattamente a '+seconds+' secondi.'))
            if selected:
                if selected.style.strip():
                    planning_brief += (('\nFORMATO DI CONSEGNA: una sola scena Omni nelle sei sezioni native. ' if native_omni else
                        '\nFORMATO DI CONSEGNA: una sola scena Relay GLOBAL/EVENT. ') +
                        'Descrivi soggetti, ambiente, azioni, suono e tempi. Lo stile visivo fisso '
                        'viene aggiunto dal programma: ometti il blocco GLOBAL KURA STYLE & RULES.')
            attempts=[]
            retry_feedback=('\nCORREZIONE TECNICA: ricrea la stessa scena dalle indicazioni originali '
                'con sole azioni visibili e suoni ambientali. Rispetta esattamente la durata richiesta e ' +
                ('le sei sezioni Omni native' if native_omni else 'il formato GLOBAL/EVENT') + ' nel campo JSON prompt.')
            for attempt in range(2):
                try:
                    result=run_prompt(planning_brief, selected) if selected else run_prompt(planning_brief)
                except Exception as error:
                    if attempt==0 and getattr(error,'retryable_planning',False) and getattr(error,'gpt_calls',None)==1:
                        attempts.append(('',getattr(error,'saved_usage',None),getattr(error,'saved_latency',None),getattr(error,'saved_model',None)))
                        calls=1; usage=attempts[0][1]; latency=attempts[0][2]; model=attempts[0][3]
                        record_usage(db,job_key,scene=scene_name,version=version,kind=kind,calls=calls,usage=usage,latency=latency,outcome='planning',model=model)
                        planning_brief += retry_feedback
                        continue
                    if attempts:
                        additional=getattr(error,'gpt_calls',None)
                        error.gpt_calls=len(attempts)+additional if isinstance(additional,int) else None
                        parts=[entry[1] for entry in attempts]
                        if additional!=0: parts.append(getattr(error,'saved_usage',None))
                        error.saved_usage=selected_planner.combine_usage(parts)
                        times=[entry[2] for entry in attempts]
                        if additional!=0: times.append(getattr(error,'saved_latency',None))
                        error.saved_latency=sum(times) if all(isinstance(t,(int,float)) for t in times) else None
                        models=[entry[3] for entry in attempts]
                        if additional!=0: models.append(getattr(error,'saved_model',None))
                        error.saved_model=models[0] if models and models[0] and all(x==models[0] for x in models) else None
                    raise
                attempts.append(result)
                prompt=selected_planner.editorial_scene_for_render(result[0],editorial_brief or scene_brief or '')
                calls=len(attempts)
                usage=selected_planner.combine_usage([entry[1] for entry in attempts])
                times=[entry[2] for entry in attempts]
                latency=sum(times) if all(isinstance(t,(int,float)) for t in times) else None
                models=[entry[3] for entry in attempts]
                model=models[0] if models[0] and all(x==models[0] for x in models) else None
                record_usage(db,job_key,scene=scene_name,version=version,kind=kind,calls=calls,usage=usage,latency=latency,outcome='planning',model=model)
                try:
                    selected_planner.validate_editorial_relay(prompt,editorial_cues,editorial_brief or scene_brief or '')
                    if selected:
                        parsed_duration=sets.validate_scene(selected,prompt,validate_relay,
                            require_global=not (native_omni and bool(selected.style.strip())))
                        if requested_duration is not None and abs(parsed_duration-float(requested_duration))>0.05:
                            raise sets.InstructionError(('ISTRUZIONI_OMNI' if native_omni else 'ISTRUZIONI_RELAY')+': la durata del prompt generato non coincide con quella richiesta. Nessun render avviato.')
                except sets.InstructionError as error:
                    if attempt or not str(error).startswith(('ISTRUZIONI_SRT','ISTRUZIONI_RELAY','ISTRUZIONI_OMNI')):
                        raise
                    planning_brief += retry_feedback
                    continue
                break
            if not selected:
                from kura_stile_fisso import apply_style, STYLE_FILE
                style=selected_planner.editorial_style_for_render(STYLE_FILE.read_text(encoding='utf-8'))
                prompt=apply_style(prompt,style=style)
        selected_planner.validate_editorial_relay(prompt,editorial_cues,editorial_brief or scene_brief or '')
        selected_duration=None
        if selected:
            if selected.mode == 'creative' and not (cached and cached[0]):
                scene_prompt=prompt
                style=selected_planner.editorial_style_for_render(selected.style)
                if selected.meta.get('format') == 'omni':
                    prompt,selected_duration=sets.compose_omni_scene(selected,scene_prompt,style_for_render=style)
                else:
                    prompt,selected_duration=sets.compose_scene(selected,scene_prompt,validate_relay,style_for_render=style)
                if requested_duration is not None and abs(selected_duration-float(requested_duration))>0.05:
                    raise sets.InstructionError(('ISTRUZIONI_OMNI' if selected.meta.get('format')=='omni' else 'ISTRUZIONI_RELAY')+': la durata del prompt generato non coincide con quella richiesta. Nessun render avviato.')
            else:
                scene_prompt=(ready_prompt if selected.mode=='provided' else
                              prior.get('scene_prompt') if prior and selected.mode=='inherited' else None)
                selected_duration=sets.validate_scene(None,prompt,validate_relay)
            with db:
                db.execute('UPDATE kura_request_instructions_v1 SET scene_prompt=COALESCE(?,scene_prompt), rendered_prompt=? WHERE request_id=?',
                           (scene_prompt,prompt,tab_id))
        if kind!='parametric':
            if prior and prior.get('config'):
                config=apply_changes(prior['config'],changes)
                reference=config.get('advanced',{}).get('reference_image') or reference
            else:
                config={'seed':prior['seed'] if prior and prior['seed'] is not None else -1,'steps':4,
                        'aspect':'9:16','megapixels':0.6,'advanced':{'reference_image':reference}}
                config=apply_changes(config,changes)
            if reference_override:
                config.setdefault('advanced',{})['reference_image']=reference_override
        print('Prompt pronto; consumo:',json.dumps(usage,ensure_ascii=False),flush=True)
        duration=(config.get('duration_seconds') if kind=='parametric' or 'duration_seconds' in changes
                  else selected_duration if selected_duration is not None else call_api('/api/duration',{'prompt':prompt}).get('seconds'))
        if duration is None or not 1 <= float(duration) <= 25:
            raise RuntimeError('Durata del prompt non valida: verifica necessaria')
        config['duration_seconds']=float(duration)
        if not call_api('/api/config').get('features',{}).get('explicit_duration'):
            raise RuntimeError('Aggiornamento Kura Studio necessario prima del render')
        record_usage(db,job_key,scene=scene_name,version=version,kind=kind,calls=calls,usage=usage,latency=latency,outcome='running',model=model)
        count=param.get('variants',1) if param is not None else 1
        update(db,job_key,state='submitting',prompt=prompt,usage=json.dumps(usage),reference=reference,config_json=json.dumps(config))
        total_render=0.0
        for variant in range(1,count+1):
            variant_config=json.loads(json.dumps(config))
            with db:
                db.execute("INSERT INTO render_variants(request_id,variant,state,config_json) VALUES(?,?,'submitting',?)",(job_key,variant,json.dumps(variant_config)))
            started=time.monotonic()
            response=call_api('/api/generate',{'prompt':prompt,**variant_config},timeout=60)
            job=response['job']
            if not response.get('effective_config'):
                raise RuntimeError('Parametri effettivi non restituiti: verifica del job necessaria')
            variant_config.update(response['effective_config'])
            variant_config['actual_frames']=response.get('frames')
            variant_config['actual_fps']=response.get('fps')
            with db:
                db.execute("UPDATE render_variants SET state='rendering',config_json=?,seed=?,job_id=?,prompt_id=? WHERE request_id=? AND variant=?",
                    (json.dumps(variant_config),response['seed'],job,response.get('prompt_id'),job_key,variant))
            update(db,job_key,state='rendering',job_id=job,seed=response['seed'],prompt_id=response.get('prompt_id'),config_json=json.dumps(variant_config))
            try: tracked=bool(render_stop and count==1 and render_stop.record(tab_id,job,response.get('prompt_id')))
            except Exception as error:
                tracked=False;print('Stop non disponibile:',type(error).__name__,flush=True)
            next_stop_poll=0
            notify_status(f'✅ Generazione partita: variante {variant}/{count}.')
            while True:
                state=call_api('/api/events/'+urllib.parse.quote(job)+'?since=0')
                if tracked and time.monotonic()>=next_stop_poll:
                    next_stop_poll=time.monotonic()+10
                    try:
                        if render_stop.poll(tab_id)=='confirmed': raise RenderStopped()
                    except RenderStopped: raise
                    except Exception as error: print('Verifica stop sospesa:',type(error).__name__,flush=True)
                if state.get('done'):
                    result=state.get('result')
                    if tracked:
                        outcome=render_stop.terminal(tab_id)
                        if outcome=='confirmed': raise RenderStopped()
                        if outcome=='uncertain': raise StopUncertain()
                        if outcome=='failed':
                            errors=[e.get('msg','') for e in state.get('events',[]) if e.get('k')=='error']
                            raise RenderFailed(str(errors[-1] if errors else 'Errore ComfyUI')[:500])
                        if outcome=='done' and final_output_callback: result=final_output_callback(response.get('prompt_id'))
                    elif render_stop and final_output_callback and response.get('prompt_id'):
                        result=final_output_callback(response.get('prompt_id'))
                    if not result: raise RuntimeError('Render terminato senza video')
                    break
                time.sleep(3)
            elapsed=round(time.monotonic()-started,3)
            total_render+=elapsed
            render_seconds=round(total_render,3)
            update(db,job_key,state='uploading',output=json.dumps(result))
            with db:
                db.execute("UPDATE render_variants SET state='uploading',output=?,render_seconds=? WHERE request_id=? AND variant=?",(json.dumps(result),elapsed,job_key,variant))
            notify_status('Caricamento su Drive')
            if upload_callback:
                uploaded=upload_callback(result,variant,scene_brief or brief,version)
                if uploaded.get('journaled') and finish_callback:
                    record_usage(db,job_key,scene=scene_name,version=version,kind=kind,calls=calls,usage=usage,latency=latency,outcome='uploading',model=model,render_seconds=render_seconds)
                    finish_callback(uploaded,result)
                    return
                link=uploaded['webViewLink']
                with db:
                    db.execute("UPDATE render_variants SET state='done',drive_id=?,drive_url=? WHERE request_id=? AND variant=?",(uploaded['id'],link,job_key,variant))
                update(db,job_key,state='uploaded',drive_id=uploaded['id'])
                notify_status(f'✅ Video pronto (variante {variant}/{count}): '+link,link=link)
                continue
            query=urllib.parse.urlencode({'filename':result['filename'],'subfolder':result.get('subfolder',''),'download':'1'})
            with tempfile.TemporaryDirectory(prefix='kura-video-') as tmp:
                video=Path(tmp)/'video.mp4'
                with urllib.request.urlopen(API+'/api/video?'+query,timeout=120) as source, video.open('wb') as dest:
                    while True:
                        block=source.read(1024*1024)
                        if not block: break
                        dest.write(block)
                name=filename(title,scene_brief or brief,version)
                if count>1: name=name.removesuffix('.mp4')+f'_variante_{variant}.mp4'
                folder=drive.files().create(body={'name':name.removesuffix('.mp4'),'mimeType':'application/vnd.google-apps.folder','parents':[FOLDER]},fields='id').execute()['id']
                uploaded=drive.files().create(body={'name':name,'parents':[folder]},
                    media_body=MediaFileUpload(str(video),mimetype='video/mp4',resumable=True),fields='id,webViewLink').execute()
            link=uploaded['webViewLink']
            with db:
                db.execute("UPDATE render_variants SET state='uploaded',drive_id=?,drive_url=? WHERE request_id=? AND variant=?",(uploaded['id'],link,job_key,variant))
            update(db,job_key,state='uploaded',drive_id=uploaded['id'])
            notify_status(f'✅ Video pronto (variante {variant}/{count}): '+link,link=link)
            with db:
                db.execute("UPDATE render_variants SET state='done' WHERE request_id=? AND variant=?",(job_key,variant))
            print('Video pronto:',link,flush=True)
        if not status_callback:
            notify_status('Scrivi un feedback oppure "nessuna modifica", poi **.')
        update(db,job_key,state='done')
        record_usage(db,job_key,scene=scene_name,version=version,kind=kind,calls=calls,usage=usage,latency=latency,outcome='done',model=model,render_seconds=render_seconds)
    except RenderStopped:
        record_usage(db,job_key,scene=scene_name,version=version,kind=kind,calls=calls,usage=usage,latency=latency,outcome='running',model=model,render_seconds=render_seconds)
        if interrupt_callback: interrupt_callback()
    except StopUncertain:
        update(db,job_key,state='rendering')
        print('Esito render incerto; resta in riconciliazione.',flush=True)
    except RenderFailed as error:
        update(db,job_key,state='needs_review',error=str(error)[:500])
        record_usage(db,job_key,scene=scene_name,version=version,kind=kind,calls=calls,usage=usage,latency=latency,outcome='needs_review',model=model,render_seconds=render_seconds)
        try: notify_status('⚠️ Operazione interrotta; verifica necessaria prima di riprovare.')
        except Exception: pass
        print('Render fallito; causa conservata nel registro locale.',flush=True)
    except Exception as error:
        saved=db.execute('SELECT output FROM jobs WHERE tab_id=?',(job_key,)).fetchone()
        if upload_callback and saved and saved[0]:
            update(db,job_key,state='uploading',error=type(error).__name__)
            print('Consegna da riprendere:',type(error).__name__,flush=True)
            return
        if tracked and render_stop:
            update(db,job_key,state='rendering',error=type(error).__name__)
            print('Esito del render incerto; resta in riconciliazione.',flush=True)
            return
        if hasattr(error,'gpt_calls'):
            calls=error.gpt_calls
            usage=error.saved_usage
            latency=error.saved_latency
            model=error.saved_model
        detail=str(error)[:500] if type(error) is RuntimeError or isinstance(error,sets.InstructionError) else type(error).__name__
        update(db,job_key,state='needs_review',error=detail)
        record_usage(db,job_key,scene=scene_name,version=version,kind=kind,calls=calls,usage=usage,latency=latency,outcome='needs_review',model=model,render_seconds=render_seconds)
        try: notify_status(str(error) if isinstance(error,sets.InstructionError) else '⚠️ Operazione interrotta; verifica necessaria prima di riprovare.')
        except Exception: pass
        print('Lavoro interrotto:',detail,'- nessun reinvio automatico.',flush=True)

def handle_tab(db, docs, drive, tab):
    props=tab.get('tabProperties',{})
    tab_id,title=props.get('tabId'),props.get('title','')
    if not tab_id: return
    entries=list(submissions(tab_text(tab)))
    scene_brief=None
    scene_version=0
    scene_index=0
    last_visual=None
    approved_visual=None
    for i,brief in enumerate(entries,start=1):
        job_key=tab_id if i==1 else f'{tab_id}::revision::{i}'
        previous_key=tab_id if i==2 else f'{tab_id}::revision::{i-1}'
        prior=None
        try:
            clean_brief,gui=unpack(brief)
        except ValueError:
            clean_brief,gui=brief,None
        try:
            previous_text=unpack(entries[i-2])[0] if i>1 else ''
        except ValueError:
            previous_text=''
        kind=action(clean_brief,i,previous_is_accept=(i>1 and action(previous_text,i-1)=='accept'))
        if gui:
            kind='scene' if gui['action']=='generate' else 'feedback'
        is_parametric=classify(clean_brief) is not None
        if i>1 and is_parametric and (not gui or gui['action']=='modify'):
            kind='feedback'
        if kind=='scene':
            scene_brief=clean_brief
            scene_version=1
            scene_index+=1
        elif kind=='feedback':
            scene_version+=1
        if i>1:
            row=db.execute('SELECT state,prompt,seed,config_json FROM jobs WHERE tab_id=?',(previous_key,)).fetchone()
            if not row or row[0]!='done': break
            if kind=='feedback':
                if row[1]:
                    prior={'prompt':row[1],'seed':row[2],'config':json.loads(row[3]) if row[3] else None}
                elif last_visual and (is_parametric or (gui and gui['action']=='modify')):
                    prior=last_visual
                else:
                    break
        with db:
            cur=db.execute("INSERT OR IGNORE INTO jobs(tab_id,title,brief,state) VALUES(?,?,?,'pending')",(job_key,title,brief))
        existing=db.execute('SELECT state,brief FROM jobs WHERE tab_id=?',(job_key,)).fetchone()
        if existing and existing[0]=='pending' and existing[1]==brief:
            if kind in ('accept','finish'):
                try:
                    update(db,job_key,state='planning')
                    message=('✅ Scena approvata. Ci sono altre scene? Scrivi "Scena 2: ..." e poi **, oppure "fine **".'
                             if kind=='accept' else '✅ Storia completata. I video restano disponibili sopra.')
                    write_status(docs,tab_id,message)
                    update(db,job_key,state='done')
                except Exception as error:
                    update(db,job_key,state='needs_review',error=type(error).__name__)
            else:
                process(db,docs,drive,tab_id,title,brief,job_key=job_key,prior=prior,story_context=entries[0] if i>1 else None,version=scene_version,scene_brief=scene_brief,continuity=(approved_visual or last_visual) if kind=='scene' else None,scene_name=f'{title} — scena {scene_index}')
        saved=db.execute('SELECT state,prompt,output,seed,config_json FROM jobs WHERE tab_id=?',(job_key,)).fetchone()
        if kind=='accept' and saved and saved[0]=='done':
            approved_visual=last_visual
        if saved and saved[0]=='done' and saved[1] and saved[2]:
            last_visual={'prompt':saved[1],'output':saved[2],'seed':saved[3],'config':json.loads(saved[4]) if saved[4] else None}

def main():
    import msvcrt
    BASE.mkdir(parents=True,exist_ok=True)
    check_update_consistent()
    lock=(BASE/'watcher.lock').open('a+b')
    try: msvcrt.locking(lock.fileno(),msvcrt.LK_NBLCK,1)
    except OSError: raise SystemExit('KURA e gia aperto. Chiudere prima l\'altra finestra.')
    credentials=Credentials.from_authorized_user_file(str(BASE/'token.json'))
    docs=build('docs','v1',credentials=credentials,cache_discovery=False)
    drive=build('drive','v3',credentials=credentials,cache_discovery=False)
    sheets=build('sheets','v4',credentials=credentials,cache_discovery=False)
    import sheets_bridge
    from kura_comfy_status import start_comfy_monitor
    db=open_db()
    sheets_bridge.ensure_publications(db)
    receipt_sheet=sheets_bridge.ReceiptSheet(sheets)
    from delivery import DeliveryJournal
    from stop_stack_guard import StackGuard
    from stop_integration import StopIntegration
    journal=DeliveryJournal(BASE/'kura-watcher.sqlite3',drive)
    render_stop=StopIntegration(BASE/'kura-watcher.sqlite3',StackGuard(),sheets_bridge,sheets)
    # In-flight requests need manual reconciliation after a crash or interruption.
    with db:
        db.execute("UPDATE jobs SET state='needs_review' WHERE state IN ('planning','submitting','rendering','uploading','uploaded')")
    print('KURA ascolta il Doc e controlla il foglio ogni 30 secondi.',flush=True)
    print('Chiudi la finestra o premi Ctrl+C per fermare.',flush=True)
    # A separate lightweight Google client keeps accepting new form requests while
    # this worker is synchronously waiting for an existing render to finish.
    stop_form=threading.Event()
    def studio_loop():
        try:
            form_credentials=Credentials.from_authorized_user_file(str(BASE/'token.json'))
            form_sheets=build('sheets','v4',credentials=form_credentials,cache_discovery=False)
            gateway=sheets_bridge.StudioGateway(form_sheets)
            while not stop_form.is_set():
                try: sheets_bridge.take_submission(gateway)
                except Exception as error: print('Controllo Studio non riuscito:',type(error).__name__,flush=True)
                stop_form.wait(30)
        except Exception as error: print('Studio non disponibile:',type(error).__name__,flush=True)
    threading.Thread(target=studio_loop,name='kura-studio-form',daemon=True).start()
    def make_comfy_sheets():
        import httplib2
        from google_auth_httplib2 import AuthorizedHttp
        status_credentials=Credentials.from_authorized_user_file(str(BASE/'token.json'))
        transport=AuthorizedHttp(status_credentials,http=httplib2.Http(timeout=10))
        return build('sheets','v4',http=transport,cache_discovery=False)
    stop_comfy=start_comfy_monitor(make_comfy_status_publisher(make_comfy_sheets,sheets_bridge.SPREADSHEET))
    next_sheet_poll=0
    try:
        while True:
            if update_pause_requested():
                print('KURA si ferma dopo il lavoro corrente per un aggiornamento.',flush=True)
                break
            try:
                document=docs.documents().get(documentId=DOC,includeTabsContent=True).execute()
                def all_tabs(tabs):
                    for tab in tabs:
                        yield tab
                        yield from all_tabs(tab.get('childTabs', []))
                for tab in all_tabs(document.get('tabs', [])):
                    handle_tab(db,docs,drive,tab)
            except Exception as error:
                print('Controllo non riuscito:',type(error).__name__,flush=True)
            if time.monotonic()>=next_sheet_poll:
                next_sheet_poll=time.monotonic()+30
                try: sheets_bridge.poll(db,sheets,drive,sys.modules[__name__],render_stop,journal)
                except Exception as error: print('Controllo foglio non riuscito:',type(error).__name__,flush=True)
                try:
                    receipt_sheet.ensure()
                    from execution_receipts import publish_receipts
                    publish_receipts(db,receipt_sheet)
                except Exception as error: print('Sincronizzazione dettagli da riprendere:',type(error).__name__,flush=True)
            time.sleep(1)
    finally:
        stop_comfy.set()
        stop_form.set()
        render_stop.close()
        journal.close()
        db.close()
        lock.close()

if __name__ == '__main__':
    try: main()
    except KeyboardInterrupt: print('\nMonitor fermato.')
