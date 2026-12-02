"""Google Sheets entry point for the existing KURA watcher; one worker, no AI polling."""
import io
import json
import re
import tempfile
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

import requests
from googleapiclient.errors import HttpError
from googleapiclient.http import MediaFileUpload

from execution_receipts import publish_receipts
import instruction_sets as sets
from sheets_queue import HEADERS,accept_rows,derive_revision,effective_inputs,ensure_schema,rows_from_values,validate_relay
from studio_form import take_submission
from delivery import DeliveryJournal

SPREADSHEET='18Vm1I1SIF5IS3XN3CjKsuZ8rFn6tUre0Byob3P9TlHc'
PRIVATE_FOLDER='1uo4na_lP3I32luf4nUHyMSwOIMQm6mkd'
SHEET_ID=982436637
METADATA_KEY='KURA_REQUEST'

class ReceiptSheet:
    """Append-only shared receipts; IDs are checked before every write."""
    def __init__(self,sheets):
        self.sheets=sheets

    def ensure(self):
        book=self.sheets.spreadsheets()
        meta=book.get(spreadsheetId=SPREADSHEET,fields='sheets(properties(sheetId,title))').execute()
        if any(tab['properties']['title']=='Dettagli generazione' for tab in meta.get('sheets',[])):
            return
        used={tab['properties']['sheetId'] for tab in meta.get('sheets',[])}
        sheet_id=uuid.uuid4().int % (2**31-1)
        while sheet_id in used: sheet_id=uuid.uuid4().int % (2**31-1)
        header=[{'userEnteredValue':{'stringValue':v}} for v in ('ID richiesta','SHA-256','Dati 1')]
        requests=[{'addSheet':{'properties':{'sheetId':sheet_id,'title':'Dettagli generazione'}}},
                  {'updateCells':{'start':{'sheetId':sheet_id,'rowIndex':0,'columnIndex':0},'rows':[{'values':header}], 'fields':'userEnteredValue'}}]
        book.batchUpdate(spreadsheetId=SPREADSHEET,body={'requests':requests}).execute(num_retries=0)

    def read(self):
        return self.sheets.spreadsheets().values().get(spreadsheetId=SPREADSHEET,range="'Dettagli generazione'",valueRenderOption='UNFORMATTED_VALUE').execute(num_retries=0).get('values',[])

    def append(self,row):
        self.sheets.spreadsheets().values().append(spreadsheetId=SPREADSHEET,range="'Dettagli generazione'!A:Z",valueInputOption='RAW',insertDataOption='INSERT_ROWS',body={'values':[row]}).execute(num_retries=0)

def db_path(db):
    path=db.execute('PRAGMA database_list').fetchone()[2]
    if not path: raise ValueError('Il registro consegne richiede un database persistente')
    return path

def ensure_publications(db):
    db.execute('''CREATE TABLE IF NOT EXISTS kura_terminal_publications_v1 (
      request_id TEXT PRIMARY KEY, status TEXT NOT NULL, error TEXT NOT NULL DEFAULT '',
      phase TEXT NOT NULL CHECK(phase IN ('pending','published')))''')
    db.execute('''CREATE TABLE IF NOT EXISTS kura_delivery_folders_v1 (
      request_id TEXT PRIMARY KEY, folder_id TEXT NOT NULL UNIQUE, name TEXT NOT NULL)''')
    db.execute('''CREATE TABLE IF NOT EXISTS kura_recovery_attempts_v1 (
      request_id TEXT PRIMARY KEY, missing_checks INTEGER NOT NULL DEFAULT 0)''')
    db.commit()

def publish_by_uuid(db,sheets,rid,status,link='',error=''):
    """Publish through stable metadata and verify the same UUID after the write."""
    n,row=find_row(sheets,rid)
    if row['ID richiesta']!=rid: return False
    meta=metadata_for_row(sheets,n,rid,row)
    record=db.execute('SELECT version_id,job_key,version FROM sheet_requests WHERE request_id=?',(rid,)).fetchone()
    if not record: return False
    version_id,key,version=record
    job=db.execute('SELECT seed FROM jobs WHERE tab_id=?',(key,)).fetchone()
    seed=str(job[0]) if job and job[0] is not None else ''
    write_by_metadata(sheets,meta,'K',[status,version_id,seed,link,error[:160],f'V{version}'])
    updated=metadata_row(sheets,meta)
    return (updated['ID richiesta']==rid and updated['Stato']==status and
            updated['ID versione']==version_id and updated['Video Drive']==link)

def replay_publications(db,sheets,journal):
    journal.replay(lambda rid,link:publish_by_uuid(db,sheets,rid,'Pronto',link))
    for rid,status,error in db.execute("SELECT request_id,status,error FROM kura_terminal_publications_v1 WHERE phase='pending' ORDER BY rowid").fetchall():
        try:
            if publish_by_uuid(db,sheets,rid,status,'',error):
                with db: db.execute("UPDATE kura_terminal_publications_v1 SET phase='published' WHERE request_id=? AND phase='pending'",(rid,))
        except Exception as exc: print('Pubblicazione da riprendere:',type(exc).__name__,flush=True)

def commit_interrupted(db,rid,key):
    """Persist the interruption and its portal publication in one transaction."""
    with db:
        db.execute("UPDATE jobs SET state='interrupted',output=NULL,error=NULL WHERE tab_id=?",(key,))
        db.execute("UPDATE sheet_requests SET state='interrupted' WHERE request_id=?",(rid,))
        db.execute("UPDATE render_variants SET state='interrupted',output=NULL WHERE request_id=? AND state IN ('rendering','submitting')",(key,))
        db.execute("UPDATE usage_records SET outcome='interrupted' WHERE request_id=?",(key,))
        db.execute("INSERT INTO kura_terminal_publications_v1(request_id,status,error,phase) VALUES(?,'Interrotta','','pending') ON CONFLICT(request_id) DO NOTHING",(rid,))

def complete_delivery(journal,rid,key,result,uploaded):
    output=json.dumps(result)
    def finish(db):
        db.execute("UPDATE jobs SET state='done',output=?,drive_id=?,error=NULL WHERE tab_id=?",(output,uploaded['id'],key))
        db.execute("UPDATE render_variants SET state='done',output=?,drive_id=?,drive_url=? WHERE request_id=? AND variant=1",(output,uploaded['id'],uploaded['webViewLink'],key))
        db.execute("UPDATE sheet_requests SET state='done' WHERE request_id=?",(rid,))
        db.execute("UPDATE usage_records SET outcome='done' WHERE request_id=?",(key,))
    journal.complete(rid,uploaded['id'],uploaded['webViewLink'],finish)

def final_video_from_history(prompt_id):
    response=requests.get('http://127.0.0.1:8188/history/'+urllib.parse.quote(prompt_id),timeout=10)
    response.raise_for_status()
    entry=response.json().get(prompt_id,{})
    status=entry.get('status') or {}
    if status.get('completed') is not True or status.get('status_str')!='success':
        raise RuntimeError('Esito finale del prompt non ancora verificabile')
    outputs=(entry.get('outputs') or {}).get('79') or {}
    candidates=[v for v in outputs.get('gifs',[])+outputs.get('videos',[])
                if isinstance(v,dict) and v.get('type')=='output' and str(v.get('filename','')).lower().endswith('.mp4')]
    audio=[v for v in candidates if v['filename'].lower().endswith('-audio.mp4')]
    selected=audio or candidates
    if len(selected)!=1: raise RuntimeError('Video finale del nodo 79 non identificabile')
    v=selected[0]
    return {'filename':v['filename'],'subfolder':v.get('subfolder',''),'type':'output'}

class StudioGateway:
    def __init__(self,sheets): self.sheets=sheets
    def read(self):
        data=self.sheets.spreadsheets().values().get(spreadsheetId=SPREADSHEET,range="'Studio'!A1:N35",valueRenderOption='UNFORMATTED_VALUE').execute().get('values',[])
        def at(row,col):
            return data[row-1][col-1] if len(data)>=row and len(data[row-1])>=col else ''
        return {'id':str(at(1,14)),'checked':at(33,2) is True,
          'Scena':str(at(6,2)), 'Brief':str(at(8,2)), 'SRT':str(at(12,2)),
          'Prompt già pronto':str(at(16,2)), 'Reference Drive':str(at(22,2)),
          'Formato':str(at(24,2)), 'Durata (s)':str(at(24,3)), 'Seed':str(at(24,4)),
          'Versione di partenza':str(at(27,2)), 'Feedback':str(at(29,2))}
    def rows_read(self): return [r for _,r in read_rows(self.sheets)]
    def write(self,request_id=None,message=None,checked=None):
        data=[]
        if request_id is not None: data.append({'range':"'Studio'!N1",'values':[[request_id]]})
        if message is not None: data.append({'range':"'Studio'!B35",'values':[[message]]})
        if checked is not None: data.append({'range':"'Studio'!B33",'values':[[checked]]})
        if data: self.sheets.spreadsheets().values().batchUpdate(spreadsheetId=SPREADSHEET,body={'valueInputOption':'RAW','data':data}).execute()
    def append(self,row):
        values=[row.get(key,'') for key in HEADERS]
        self.sheets.spreadsheets().values().append(spreadsheetId=SPREADSHEET,range="'Richieste'!A1:Q1000",
            valueInputOption='RAW',insertDataOption='OVERWRITE',body={'values':[values]}).execute()

def read_rows(sheets):
    result=sheets.spreadsheets().values().get(spreadsheetId=SPREADSHEET,range="'Richieste'",valueRenderOption='UNFORMATTED_VALUE').execute()
    data=result.get('values',[])
    if not data:
        raise ValueError('Intestazioni Richieste non disponibili')
    return rows_from_values(data[1:], data[0])

def catalog_rows(sheets, revision_id):
    source=sheets.spreadsheets().values()
    # Read in one response so a sheet sort cannot pair metadata from one row
    # with instruction chunks from another. Only called when accepting a new ID.
    rows=source.get(spreadsheetId=SPREADSHEET,range="'Istruzioni'",valueRenderOption='UNFORMATTED_VALUE').execute().get('values',[])
    if not rows or rows[0][:5] != sets.CATALOG_HEADER:
        raise sets.InstructionError(sets.ERR_SNAPSHOT)
    return [row for row in rows[1:] if row and row[0] == revision_id]

def write_cells(sheets,row_number,start,values):
    end=chr(ord(start)+len(values)-1)
    sheets.spreadsheets().values().update(spreadsheetId=SPREADSHEET,range=f"'Richieste'!{start}{row_number}:{end}{row_number}",
        valueInputOption='RAW',body={'values':[values]}).execute()

def find_row(sheets,request_id):
    matches=[(n,r) for n,r in read_rows(sheets) if r['ID richiesta']==request_id]
    if len(matches)!=1: raise RuntimeError('ID richiesta duplicato o riga non disponibile')
    return matches[0]

def metadata_row(sheets,metadata_id):
    body={'dataFilters':[{'developerMetadataLookup':{'metadataId':metadata_id}}],
          'valueRenderOption':'UNFORMATTED_VALUE'}
    found=sheets.spreadsheets().values().batchGetByDataFilter(spreadsheetId=SPREADSHEET,body=body).execute().get('valueRanges',[])
    if len(found)!=1: raise RuntimeError('Riga della richiesta non disponibile')
    values=found[0].get('valueRange',{}).get('values',[])
    header=sheets.spreadsheets().values().get(spreadsheetId=SPREADSHEET,range="'Richieste'!1:1",
        valueRenderOption='UNFORMATTED_VALUE').execute().get('values',[])
    return rows_from_values(values or [[]], header[0] if header else [])[0][1]

def metadata_for_row(sheets,n,rid,expected):
    body={'dataFilters':[{'developerMetadataLookup':{'metadataKey':METADATA_KEY,'metadataValue':rid,'visibility':'DOCUMENT'}}]}
    found=sheets.spreadsheets().developerMetadata().search(spreadsheetId=SPREADSHEET,body=body).execute().get('matchedDeveloperMetadata',[])
    if len(found)>1: raise RuntimeError('Riferimento riga duplicato')
    if found:
        metadata_id=found[0]['developerMetadata']['metadataId']
    else:
        request={'createDeveloperMetadata':{'developerMetadata':{'metadataKey':METADATA_KEY,'metadataValue':rid,
          'visibility':'DOCUMENT','location':{'dimensionRange':{'sheetId':SHEET_ID,'dimension':'ROWS','startIndex':n-1,'endIndex':n}}}}}
        result=sheets.spreadsheets().batchUpdate(spreadsheetId=SPREADSHEET,body={'requests':[request]}).execute()
        metadata_id=result['replies'][0]['createDeveloperMetadata']['developerMetadata']['metadataId']
    if metadata_row(sheets,metadata_id)!=expected:
        raise RuntimeError('La riga è cambiata durante l’operazione; nessun invio al render')
    return metadata_id

def write_by_metadata(sheets,metadata_id,start,values):
    cells=[None]*(ord(start)-ord('A'))+values
    body={'valueInputOption':'RAW','data':[{'dataFilter':{'developerMetadataLookup':{'metadataId':metadata_id}},
          'majorDimension':'ROWS','values':[cells]}]}
    result=sheets.spreadsheets().values().batchUpdateByDataFilter(spreadsheetId=SPREADSHEET,body=body).execute()
    if result.get('totalUpdatedRows')!=1: raise RuntimeError('Aggiornamento riga non verificato')

def sync_status(db,sheets,rid,state,error=''):
    n,row=find_row(sheets,rid)
    metadata_id=metadata_for_row(sheets,n,rid,row)
    record=db.execute('SELECT version_id,job_key,version FROM sheet_requests WHERE request_id=?',(rid,)).fetchone()
    if not record: raise RuntimeError('Richiesta non registrata')
    version_id,key,version=record
    job=db.execute('SELECT seed,drive_id FROM jobs WHERE tab_id=?',(key,)).fetchone()
    variant=db.execute('SELECT drive_url FROM render_variants WHERE request_id=? ORDER BY variant DESC LIMIT 1',(key,)).fetchone()
    seed=str(job[0]) if job and job[0] is not None else ''
    link=variant[0] if variant and variant[0] else ''
    write_by_metadata(sheets,metadata_id,'K',[state,version_id,seed,link,error[:160],f'V{version}'])

def assign_missing_ids(sheets,rows):
    for n,row in rows:
        if row['ID richiesta'] or not row['Scena'].strip(): continue
        if row['Stato'].strip().casefold() not in ('bozza','da elaborare'): continue
        # A fresh check prevents overwriting an ID assigned by another client.
        fresh=dict(read_rows(sheets)).get(n)
        if fresh!=row: continue
        rid=str(uuid.uuid4())
        metadata_id=metadata_for_row(sheets,n,rid,row)
        write_by_metadata(sheets,metadata_id,'A',[rid])
        if len([(i,r) for i,r in read_rows(sheets) if r['ID richiesta']==rid])!=1:
            raise RuntimeError('Impossibile verificare ID richiesta; nessun invio al render')

def image_reference(drive,api,text):
    if not text.strip(): return None
    value=text.strip()
    if '://' in value:
        u=urllib.parse.urlparse(value)
        if u.hostname not in ('drive.google.com','docs.google.com'): raise ValueError('Link reference Drive non valido')
        match=re.search(r'/d/([\w-]+)',u.path)
        file_id=match.group(1) if match else urllib.parse.parse_qs(u.query).get('id',[''])[0]
    else: file_id=value
    if not re.fullmatch(r'[A-Za-z0-9_-]{10,}',file_id): raise ValueError('Reference Drive non valida')
    meta=drive.files().get(fileId=file_id,fields='id,name,mimeType,size').execute()
    if not meta.get('mimeType','').startswith('image/') or int(meta.get('size',0))>10000000:
        raise ValueError('La reference deve essere un’immagine fino a 10 MB')
    content=drive.files().get_media(fileId=file_id).execute()
    response=requests.post(api+'/api/upload',files={'image':(meta.get('name','reference.png'),io.BytesIO(content),meta['mimeType'])},timeout=60)
    response.raise_for_status()
    return response.json()['name']

def upload_video(db,drive,api,rid,result,name,journal=None):
    # Legacy reservations keep their original IDs. New single-version deliveries
    # use a verified MP4 journal and a separately persisted destination folder.
    saved=db.execute('SELECT file_id,folder_id FROM sheet_uploads WHERE request_id=?',(rid,)).fetchone()
    if journal is not None and not saved:
        return upload_video_journaled(db,drive,api,rid,result,name,journal)
    if journal is not None and saved:
        raise RuntimeError('Consegna storica riservata: verifica manuale prima di riprendere')
    if saved: file_id,folder_id=saved
    else:
        file_id,folder_id=drive.files().generateIds(count=2,space='drive').execute()['ids']
        with db: db.execute('INSERT INTO sheet_uploads(request_id,file_id,name,folder_id) VALUES(?,?,?,?)',(rid,file_id,name,folder_id))
    if not folder_id:
        folder_id=drive.files().generateIds(count=1,space='drive').execute()['ids'][0]
        with db: db.execute('UPDATE sheet_uploads SET folder_id=? WHERE request_id=?',(folder_id,rid))
    try:
        item=drive.files().get(fileId=file_id,fields='id,webViewLink').execute()
        if item.get('webViewLink'): return item
    except HttpError as e:
        if e.resp.status!=404: raise
    try:
        drive.files().get(fileId=folder_id,fields='id').execute()
    except HttpError as e:
        if e.resp.status!=404: raise
        try:
            drive.files().create(body={'id':folder_id,'name':name.removesuffix('.mp4'),
                'mimeType':'application/vnd.google-apps.folder','parents':[PRIVATE_FOLDER]},fields='id').execute()
        except HttpError as create_error:
            if create_error.resp.status!=409: raise
    query=urllib.parse.urlencode({'filename':result['filename'],'subfolder':result.get('subfolder',''),'download':'1'})
    with tempfile.TemporaryDirectory(prefix='kura-sheet-upload-') as tmp:
        path=Path(tmp)/'video.mp4'
        with urllib.request.urlopen(api+'/api/video?'+query,timeout=120) as source,path.open('wb') as out:
            while True:
                block=source.read(1024*1024)
                if not block: break
                out.write(block)
        try:
            return drive.files().create(body={'id':file_id,'name':name,'parents':[folder_id]},
                media_body=MediaFileUpload(str(path),mimetype='video/mp4',resumable=True),fields='id,webViewLink').execute()
        except HttpError as e:
            if e.resp.status!=409: raise
            return drive.files().get(fileId=file_id,fields='id,webViewLink').execute()

def upload_video_journaled(db,drive,api,rid,result,name,journal):
    row=db.execute('SELECT folder_id,name FROM kura_delivery_folders_v1 WHERE request_id=?',(rid,)).fetchone()
    folder_name=name.removesuffix('.mp4')
    if not row:
        folder_id=drive.files().generateIds(count=1,space='drive').execute()['ids'][0]
        with db:
            db.execute('INSERT OR IGNORE INTO kura_delivery_folders_v1(request_id,folder_id,name) VALUES(?,?,?)',(rid,folder_id,folder_name))
        row=db.execute('SELECT folder_id,name FROM kura_delivery_folders_v1 WHERE request_id=?',(rid,)).fetchone()
    folder_id,saved_name=row
    if saved_name!=folder_name: raise ValueError('Cartella della consegna non corrispondente')
    files=drive.files()
    try: folder=files.get(fileId=folder_id,fields='id,name,mimeType,parents,trashed').execute()
    except HttpError as error:
        if error.resp.status!=404: raise
        try:
            files.create(body={'id':folder_id,'name':folder_name,'mimeType':'application/vnd.google-apps.folder','parents':[PRIVATE_FOLDER]},fields='id').execute()
        except HttpError as error:
            if error.resp.status!=409: raise
        folder=files.get(fileId=folder_id,fields='id,name,mimeType,parents,trashed').execute()
    if (folder.get('id')!=folder_id or folder.get('name')!=folder_name or folder.get('trashed') is not False or
        folder.get('mimeType')!='application/vnd.google-apps.folder' or PRIVATE_FOLDER not in folder.get('parents',[])):
        raise ValueError('Cartella Drive non verificata')
    with tempfile.TemporaryDirectory(prefix='kura-sheet-upload-') as tmp:
        path=Path(tmp)/'video.mp4'
        if journal._entry(rid):
            try:
                fid,link=journal.ensure_video(rid,folder_id,name,path)
                return {'id':fid,'webViewLink':link,'journaled':True}
            except FileNotFoundError: pass
        query=urllib.parse.urlencode({'filename':result['filename'],'subfolder':result.get('subfolder',''),'download':'1'})
        with urllib.request.urlopen(api+'/api/video?'+query,timeout=120) as source,path.open('wb') as out:
            while True:
                block=source.read(1024*1024)
                if not block: break
                out.write(block)
        fid,link=journal.ensure_video(rid,folder_id,name,path)
        return {'id':fid,'webViewLink':link,'journaled':True}

def first_options(snapshot):
    changes={}
    fmt=snapshot['Formato'].strip()
    if fmt:
        if fmt not in ('9:16','16:9','1:1'): raise ValueError('Formato non valido')
        changes['aspect']=fmt
    seconds=snapshot['Durata (s)'].strip()
    if seconds:
        try: d=float(seconds.replace(',','.'))
        except ValueError: raise ValueError('Durata non valida') from None
        if not 1<=d<=25: raise ValueError('Durata non valida')
        changes['duration_seconds']=d
    seed=snapshot['Seed'].strip()
    if seed:
        if seed.lower() in ('casuale','random'): changes['seed']=-1
        elif seed.isascii() and seed.isdigit() and int(seed)<=2**48: changes['seed']=int(seed)
        else: raise ValueError('Seed non valido')
    return changes

def claim_selected_queue(sheets, rid):
    # Use the UUID embedded by the portal in K. A sort cannot change which
    # request wins against the portal's exact-cell withdrawal.
    queued=sets.queued(rid)
    marker='In lavorazione · '+rid
    rows=[row for _,row in read_rows(sheets)]
    target=[row for row in rows if row['ID richiesta']==rid]
    if len(target)!=1 or any(row['Stato'] in (queued,marker) and row['ID richiesta']!=rid for row in rows):
        return 'defer'
    status=target[0]['Stato']
    if status=='Ritirata': return 'withdrawn'
    if status==marker: return 'claimed'
    if status!=queued: return 'defer'
    request={'findReplace':{'find':queued,'replacement':marker,'matchCase':True,
             'matchEntireCell':True,'searchByRegex':False,
             'range':{'sheetId':SHEET_ID,'startColumnIndex':10,'endColumnIndex':11}}}
    reply=sheets.spreadsheets().batchUpdate(spreadsheetId=SPREADSHEET,body={'requests':[request]}).execute()
    changed=reply['replies'][0]['findReplace'].get('occurrencesChanged',0)
    actual=find_row(sheets,rid)[1]['Stato']
    if actual=='Ritirata': return 'withdrawn'
    return 'claimed' if changed==1 and actual==marker else 'defer'


def execute_request(db,sheets,drive,worker,rid,render_stop=None,journal=None):
    record=db.execute('SELECT parent_id,input_json,scene,version,job_key,state FROM sheet_requests WHERE request_id=?',(rid,)).fetchone()
    if not record or record[5]!='pending': return
    parent,snap_json,scene,version,key,_=record
    snap=json.loads(snap_json)
    prior=None
    if sets.COLUMN in snap:
        reserved=db.execute("SELECT 1 FROM jobs WHERE tab_id=? AND state='pending'",(key,)).fetchone()
        claim=claim_selected_queue(sheets,rid)
        if claim=='defer' and reserved and find_row(sheets,rid)[1]['Stato']=='In lavorazione':
            claim='claimed'
        if claim=='withdrawn':
            with db:
                db.execute("UPDATE sheet_requests SET state='withdrawn' WHERE request_id=? AND state='pending'",(rid,))
        if claim!='claimed': return
    try:
        selected=sets.read_snapshot(db,rid)
        if sets.COLUMN in snap and not selected:
            raise sets.InstructionError(sets.ERR_SNAPSHOT)
        if selected and selected.mode == 'creative' and selected.meta['format'] != 'relay':
            raise sets.InstructionError(sets.ERR_FORMAT)
        if selected and selected.mode == 'creative':
            if re.search(r'(?mi)^\s*EVENT\b', selected.style):
                raise sets.InstructionError(sets.ERR_STYLE)
            worker.selected_planner.check_preparer(worker.HERE/'kura_prompt.py')
        if parent:
            previous=db.execute('SELECT input_json,job_key FROM sheet_requests WHERE version_id=? AND state=\'done\'',(parent,)).fetchone()
            if not previous: raise ValueError('Versione di partenza non disponibile')
            previous_input=effective_inputs(db,parent)
            current_input=effective_inputs(db,rid)
            job=db.execute('SELECT prompt,seed,config_json FROM jobs WHERE tab_id=? AND state=\'done\'',(previous[1],)).fetchone()
            if not job or not job[0] or not job[2]: raise ValueError('Prompt o parametri precedenti non disponibili')
            prior={'prompt':job[0],'seed':job[1],'config':json.loads(job[2])}
            kind,changes=derive_revision(previous_input,current_input)
            if selected:
                if selected.mode == 'inherited' and kind != 'parametric':
                    raise sets.InstructionError(sets.ERR_MODE)
                if selected.mode == 'creative':
                    kind='creative'
                previous_scene=db.execute('SELECT scene_prompt FROM kura_request_instructions_v1 WHERE request_id=?',
                                          (parent,)).fetchone()
                if previous_scene and previous_scene[0]:
                    prior['scene_prompt']=previous_scene[0]
            if selected and selected.mode=='creative':
                brief=('BRIEF DELLA SCENA:\n'+current_input['Brief']+'\nSRT DELLA SCENA:\n'+current_input['SRT']+
                       '\nMODIFICHE RICHIESTE:\n'+(snap['Feedback'] or 'Rigenera con le istruzioni selezionate.'))
            else:
                brief='rigenera con gli stessi parametri' if kind=='parametric' else (snap['Feedback'] or current_input['Brief'])
                if kind=='creative' and current_input['Brief']!=previous_input['Brief'] and snap['Feedback']:
                    brief+='\nBRIEF AGGIORNATO:\n'+current_input['Brief']
                if kind=='creative' and current_input['SRT']!=previous_input['SRT']:
                    brief+='\nSRT AGGIORNATO:\n'+current_input['SRT']
        else:
            current_input=snap
            kind='generation';changes=first_options(snap)
            brief=snap['Brief']+('\n\nSRT:\n'+snap['SRT'] if snap['SRT'].strip() else '')
        if selected and selected.mode == 'inherited':
            sets.validate_relay_scene(prior['prompt'],validate_relay)
        supplied=snap.get('Prompt già pronto','')
        ready_prompt=supplied if selected and selected.mode=='provided' else supplied.strip()
        if not selected and not ready_prompt and not parent and re.match(r'^GLOBAL(?:\s|:|\||$)',snap['Brief'].lstrip(),re.I):
            ready_prompt=snap['Brief'].strip()
        if ready_prompt:
            relay_duration=sets.validate_relay_scene(ready_prompt, validate_relay) if selected else validate_relay(ready_prompt)
            if not changes.get('duration_seconds') and not parent: changes['duration_seconds']=relay_duration
            brief=ready_prompt
            if parent: kind='creative'
            if selected: kind='provided'
        else: ready_prompt=None
        metadata={'action':'modify' if parent else 'generate',**changes}
        request=brief+'\n[KURA-OPZIONI] '+json.dumps(metadata,ensure_ascii=False)
        with db:
            claimed=db.execute("UPDATE sheet_requests SET state='running',kind=? WHERE request_id=? AND state='pending'",(kind,rid))
            if not claimed.rowcount: return
            db.execute("INSERT OR IGNORE INTO jobs(tab_id,title,brief,state) VALUES(?,?,?,'pending')",(key,scene,request))
        sync_status(db,sheets,rid,'In lavorazione')
        if snap['Reference Drive'].strip() and (not parent or kind in ('creative','provided') and snap['Reference Drive']!=previous_input['Reference Drive']):
            worker.ensure_studio()
        reference=image_reference(drive,worker.API,snap['Reference Drive']) if snap['Reference Drive'].strip() and (not parent or kind in ('creative','provided') and snap['Reference Drive']!=previous_input['Reference Drive']) else None
        def notify(text,link=None):
            if text.startswith('ISTRUZIONI_'):
                sync_status(db,sheets,rid,'Errore',text[:160])
            elif link: sync_status(db,sheets,rid,'Pronto')
            elif 'Caricamento' in text: sync_status(db,sheets,rid,'Caricamento su Drive')
            elif 'Generazione partita' in text: sync_status(db,sheets,rid,'Render in corso')
            elif 'interrotta' in text: sync_status(db,sheets,rid,'Errore','Verifica necessaria')
        parsed=worker.classify(brief) if prior and not selected else None
        single_variant=not parsed or parsed.get('variants',1)==1
        def uploader(result,variant,brief_,version_):
            name=worker.filename(scene,brief_,version_)
            return upload_video(db,drive,worker.API,rid,result,name,journal if single_variant else None)
        def finish(uploaded,result):
            complete_delivery(journal,rid,key,result,uploaded)
            replay_publications(db,sheets,journal)
        def interrupted():
            commit_interrupted(db,rid,key)
            if journal: replay_publications(db,sheets,journal)
        worker.process(db,None,drive,rid,scene,request,job_key=key,prior=prior,version=version,scene_name=scene,
                       status_callback=notify,upload_callback=uploader,reference_override=reference,ready_prompt=ready_prompt,
                       render_stop=render_stop,finish_callback=finish if journal and single_variant else None,interrupt_callback=interrupted,
                       final_output_callback=final_video_from_history,editorial_srt=current_input.get('SRT',''),
                       editorial_brief=current_input.get('Brief','')+'\n'+snap.get('Feedback',''),
                       **({'selected':selected} if selected else {}))
        job=db.execute('SELECT state,output,error FROM jobs WHERE tab_id=?',(key,)).fetchone()
        state=('done' if job[0]=='done' else 'interrupted' if job[0]=='interrupted' else
               'running' if job[0]=='rendering' else 'upload_retry' if job[1] else 'needs_review')
        with db: db.execute('UPDATE sheet_requests SET state=? WHERE request_id=?',(state,rid))
        if state=='done' and (not journal or not journal._entry(rid)): sync_status(db,sheets,rid,'Pronto')
        if state=='needs_review' and (job[2] or '').startswith('ISTRUZIONI_'):
            raise sets.InstructionError(job[2])
    except Exception as e:
        if isinstance(e,sets.InstructionError):
            with db:
                db.execute("UPDATE sheet_requests SET state='needs_review' WHERE request_id=?",(rid,))
                db.execute("INSERT OR IGNORE INTO kura_terminal_publications_v1(request_id,status,error,phase) VALUES(?,'Errore',?,'pending')",
                           (rid,str(e)[:160]))
            if publish_by_uuid(db,sheets,rid,'Errore','',str(e)[:160]):
                with db:
                    db.execute("UPDATE kura_terminal_publications_v1 SET phase='published' WHERE request_id=?",(rid,))
            return
        with db: db.execute("UPDATE sheet_requests SET state='needs_review' WHERE request_id=?",(rid,))
        safe_error=str(e)[:160] if isinstance(e,ValueError) else 'Operazione interrotta; verifica necessaria'
        try: sync_status(db,sheets,rid,'Errore',safe_error)
        except Exception: pass
        print('Errore richiesta foglio:',type(e).__name__,flush=True)

def reconcile(db,sheets,drive,worker,render_stop=None,journal=None):
    if journal: replay_publications(db,sheets,journal)
    pending=db.execute("""SELECT request_id,input_json,scene,version,job_key,state FROM sheet_requests
      WHERE state IN ('running','upload_retry') OR (state='needs_review' AND request_id IN
        (SELECT request_id FROM kura_recovery_attempts_v1)) ORDER BY rowid""").fetchall()
    for rid,snapshot,scene,version,key,state in pending:
        try: _reconcile_one(db,sheets,drive,worker,rid,snapshot,scene,version,key,state,render_stop,journal)
        except Exception as error: print('Riconciliazione da riprendere:',type(error).__name__,flush=True)

def _reconcile_one(db,sheets,drive,worker,rid,snapshot,scene,version,key,state,render_stop,journal):
    job=db.execute('SELECT state,prompt_id,output,job_id FROM jobs WHERE tab_id=?',(key,)).fetchone()
    if not job: return
    if sets.COLUMN in json.loads(snapshot) and not job[1] and not job[2] and job[0] in ('pending','planning','submitting'):
        if job[0]=='pending':
            with db: db.execute("UPDATE sheet_requests SET state='pending' WHERE request_id=?",(rid,))
            return
        detail='Preparazione o invio interrotto: esito da verificare prima di riprovare.'
        with db:
            db.execute("UPDATE sheet_requests SET state='needs_review' WHERE request_id=?",(rid,))
            db.execute("UPDATE jobs SET state='needs_review',error=? WHERE tab_id=?",(detail,key))
            db.execute("INSERT OR IGNORE INTO kura_terminal_publications_v1(request_id,status,error,phase) VALUES(?,'Errore',?,'pending')",(rid,detail))
        return
    if job[0]=='done':
        if journal and journal._entry(rid): replay_publications(db,sheets,journal)
        else:
            with db: db.execute("UPDATE sheet_requests SET state='done' WHERE request_id=?",(rid,))
            sync_status(db,sheets,rid,'Pronto')
        return
    if job[0]=='interrupted':
        commit_interrupted(db,rid,key)
        if journal: replay_publications(db,sheets,journal)
        return
    prompt_id=job[1]
    output=json.loads(job[2]) if job[2] else None
    delivery=journal._entry(rid) if journal else None
    already_verified=bool(delivery and delivery[5] in ('verified','pending','published') and output)
    tracked=False
    if render_stop and prompt_id and job[3]:
        tracked=render_stop.record(rid,job[3],prompt_id)
        try: decision=render_stop.poll(rid) if tracked else 'none'
        except Exception:
            if not already_verified: raise
            decision='none'
        if decision=='confirmed':
            commit_interrupted(db,rid,key)
            if journal: replay_publications(db,sheets,journal)
            return
    try: outcome=render_stop.terminal(rid) if render_stop and prompt_id else 'untracked'
    except Exception:
        if not already_verified: raise
        outcome='uncertain'
    if outcome!='untracked':
        if outcome=='confirmed':
            commit_interrupted(db,rid,key)
            if journal: replay_publications(db,sheets,journal)
            return
        if outcome=='failed':
            response=requests.get('http://127.0.0.1:8188/history/'+urllib.parse.quote(prompt_id),timeout=10);response.raise_for_status()
            events=(response.json().get(prompt_id,{}).get('status') or {}).get('messages',[])
            detail=next((str(event[1].get('exception_type','Errore ComfyUI'))[:160] for event in events if isinstance(event,list) and len(event)>1 and event[0]=='execution_error' and isinstance(event[1],dict)),'Errore ComfyUI')
            with db:
                db.execute("UPDATE jobs SET state='needs_review',error=? WHERE tab_id=?",(detail,key))
                db.execute("UPDATE sheet_requests SET state='needs_review' WHERE request_id=?",(rid,))
                db.execute("UPDATE usage_records SET outcome='needs_review' WHERE request_id=?",(key,))
            sync_status(db,sheets,rid,'Errore',detail);return
        if outcome=='done': output=final_video_from_history(prompt_id)
        elif outcome=='uncertain':
            if not already_verified:
                response=requests.get('http://127.0.0.1:8188/queue',timeout=10);response.raise_for_status();queue=response.json()
                active=any(len(x)>1 and x[1]==prompt_id for x in queue.get('queue_running',[])+queue.get('queue_pending',[]))
                if active:
                    with db: db.execute('DELETE FROM kura_recovery_attempts_v1 WHERE request_id=?',(rid,))
                    return
                with db:
                    db.execute('INSERT INTO kura_recovery_attempts_v1(request_id,missing_checks) VALUES(?,1) ON CONFLICT(request_id) DO UPDATE SET missing_checks=missing_checks+1',(rid,))
                    count=db.execute('SELECT missing_checks FROM kura_recovery_attempts_v1 WHERE request_id=?',(rid,)).fetchone()[0]
                    if count>=3:
                        db.execute("UPDATE jobs SET state='needs_review',error=? WHERE tab_id=?",('Esito stop non verificabile; prompt '+prompt_id,key))
                        db.execute("UPDATE sheet_requests SET state='needs_review' WHERE request_id=?",(rid,))
                if count>=3: sync_status(db,sheets,rid,'Errore','Esito non verificabile; verifica manuale necessaria')
                return
    elif output and prompt_id:
        output=final_video_from_history(prompt_id)
    elif not output and prompt_id:
        response=requests.get('http://127.0.0.1:8188/history/'+urllib.parse.quote(prompt_id),timeout=10);response.raise_for_status()
        entry=response.json().get(prompt_id)
        if entry and (entry.get('status') or {}).get('completed') is True: output=final_video_from_history(prompt_id)
        elif entry and (entry.get('status') or {}).get('status_str')=='error':
            with db: db.execute("UPDATE sheet_requests SET state='needs_review' WHERE request_id=?",(rid,))
            sync_status(db,sheets,rid,'Errore','Render non riuscito; verifica necessaria');return
        else: return
    if not output: return
    with db:
        db.execute("UPDATE jobs SET state='uploading',output=? WHERE tab_id=?",(json.dumps(output),key))
        db.execute("UPDATE sheet_requests SET state='upload_retry' WHERE request_id=?",(rid,))
    sync_status(db,sheets,rid,'Caricamento su Drive')
    snap=json.loads(snapshot)
    try: uploaded=upload_video(db,drive,worker.API,rid,output,worker.filename(scene,snap['Brief'],version),journal)
    except Exception as error:
        print('Caricamento da riprendere:',type(error).__name__,flush=True);return
    if uploaded.get('journaled') and journal:
        complete_delivery(journal,rid,key,output,uploaded)
        replay_publications(db,sheets,journal)
    else:
        with db:
            db.execute("UPDATE jobs SET state='done',drive_id=? WHERE tab_id=?",(uploaded['id'],key))
            db.execute("UPDATE render_variants SET state='done',output=?,drive_id=?,drive_url=? WHERE request_id=? AND variant=1",(json.dumps(output),uploaded['id'],uploaded['webViewLink'],key))
            db.execute("UPDATE sheet_requests SET state='done' WHERE request_id=?",(rid,))
            db.execute("UPDATE usage_records SET outcome='done' WHERE request_id=?",(key,))
        sync_status(db,sheets,rid,'Pronto')

def poll(db,sheets,drive,worker,render_stop=None,journal=None):
    ensure_schema(db)
    rows=read_rows(sheets)
    assign_missing_ids(sheets,rows)
    rows=read_rows(sheets)
    ids=[r['ID richiesta'] for _,r in rows if r['ID richiesta']]
    if len(ids)!=len(set(ids)): raise RuntimeError('ID richiesta duplicato; controllare il foglio')
    for n,row in rows:
        candidate=row
        if row.get('ID richiesta') and row['Stato']=='In lavorazione · '+row['ID richiesta']:
            candidate=dict(row,Stato=sets.queued(row['ID richiesta']))
        try: accept_rows(db,[candidate],lambda rev: catalog_rows(sheets,rev))
        except ValueError as error:
            rid=row['ID richiesta']
            if not rid: continue
            if candidate['Stato']==sets.queued(rid) and not db.execute('SELECT 1 FROM sheet_requests WHERE request_id=?',(rid,)).fetchone():
                if claim_selected_queue(sheets,rid)!='claimed': continue
                n,current=find_row(sheets,rid)
            elif dict(read_rows(sheets)).get(n)==row:
                current=row
            else: continue
            meta=metadata_for_row(sheets,n,rid,current)
            write_by_metadata(sheets,meta,'K',['Errore',None,None,None,str(error)[:160]])
    reconcile(db,sheets,drive,worker,render_stop,journal)
    pending=db.execute("SELECT request_id FROM sheet_requests WHERE state='pending' ORDER BY rowid LIMIT 1").fetchone()
    if pending: execute_request(db,sheets,drive,worker,pending[0],render_stop,journal)


