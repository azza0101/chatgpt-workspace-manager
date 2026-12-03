"""Durable, model-free intake of submitted rows from the private KURA Sheet."""
import json
import re
import uuid

import instruction_sets as sets

HEADERS=('ID richiesta','Scena','Brief','SRT','Reference Drive','Formato','Durata (s)','Seed',
         'Versione di partenza','Feedback','Stato','ID versione','Seed effettivo','Video Drive','Errore','Versione','Prompt già pronto')
INPUTS=HEADERS[:10]+('Prompt già pronto',)

def validate_relay(text):
    """Validate the existing GLOBAL / EVENT relay syntax without invoking a model."""
    lines=text.strip().splitlines()
    error='Prompt Relay non valido: inserisci GLOBAL e almeno un EVENT 0.00-5.00 | descrizione.'
    if not lines or not re.match(r'^\s*GLOBAL(?:\s|:|\||$)',lines[0],re.I): raise ValueError(error)
    events=[]
    for i,line in enumerate(lines):
        if not re.match(r'^\s*EVENT\b',line,re.I): continue
        match=re.match(r'^\s*EVENT\s+(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*\|\s*(.*)$',line,re.I)
        if not match: raise ValueError(error)
        start,end=float(match[1]),float(match[2])
        if not 0<=start<end<=25: raise ValueError('Prompt Relay non valido: i tempi EVENT devono essere fra 0 e 25 secondi.')
        events.append((i,end,match[3]))
    if not events: raise ValueError(error)
    global_text=re.sub(r'^\s*GLOBAL\s*[:|]?','',lines[0],flags=re.I)+'\n'+'\n'.join(lines[1:events[0][0]])
    if not global_text.strip(): raise ValueError('Prompt Relay non valido: manca la descrizione GLOBAL.')
    for n,(index,end,description) in enumerate(events):
        stop=events[n+1][0] if n+1<len(events) else len(lines)
        if not (description+'\n'+'\n'.join(lines[index+1:stop])).strip(): raise ValueError('Prompt Relay non valido: manca la descrizione di un EVENT.')
    return max(event[1] for event in events)

def ensure_schema(db):
    db.execute('''CREATE TABLE IF NOT EXISTS sheet_requests (
      request_id TEXT PRIMARY KEY, version_id TEXT UNIQUE NOT NULL, parent_id TEXT,
      input_json TEXT NOT NULL, scene TEXT NOT NULL, version INTEGER NOT NULL,
      kind TEXT, state TEXT NOT NULL, job_key TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')))''')
    db.execute('''CREATE TABLE IF NOT EXISTS sheet_uploads (
      request_id TEXT PRIMARY KEY, file_id TEXT NOT NULL, name TEXT NOT NULL, folder_id TEXT)''')
    if 'folder_id' not in {r[1] for r in db.execute('PRAGMA table_info(sheet_uploads)')}:
        db.execute('ALTER TABLE sheet_uploads ADD COLUMN folder_id TEXT')
    sets.create_tables(db)
    db.commit()

def accept_rows(db, rows, catalog_reader=None):
    accepted=[]
    for row in rows:
        rid=str(row.get('ID richiesta','')).strip()
        status=str(row.get('Stato',''))
        marked=status.startswith(sets.QUEUED) or bool(row.get(sets.COLUMN,''))
        if marked:
            # A selected row is executable only under its own exact UUID marker.
            if not rid or status != sets.queued(rid): continue
        elif status.strip().casefold()!='da elaborare': continue
        try: valid=str(uuid.UUID(rid))
        except (ValueError,TypeError,AttributeError): raise ValueError('ID richiesta stabile mancante o non valido') from None
        if rid.lower()!=valid: raise ValueError('ID richiesta non valido')
        if db.execute('SELECT 1 FROM sheet_requests WHERE request_id=?',(rid,)).fetchone(): continue
        parent=str(row.get('Versione di partenza','')).strip()
        version=1
        if parent:
            record=db.execute('SELECT version FROM sheet_requests WHERE version_id=? AND state=?',(parent,'done')).fetchone()
            if not record: raise ValueError('Versione di partenza non trovata o non ancora pronta')
            maximum=db.execute('SELECT MAX(version) FROM sheet_requests WHERE scene=?',(str(row.get('Scena','')),)).fetchone()[0]
            version=max(record[0],maximum or 0)+1
        snapshot={k:str(row.get(k,'') if row.get(k,'') is not None else '') for k in INPUTS}
        if not snapshot['Scena'].strip(): raise ValueError('Inserire il nome della scena')
        selected=sets.resolve(db,row,parent,catalog_reader)
        if selected:
            snapshot[sets.COLUMN]=row[sets.COLUMN]
            if selected.mode == 'provided' and not snapshot['Prompt già pronto'].strip():
                raise sets.InstructionError(sets.ERR_MODE)
            if selected.mode != 'provided' and snapshot['Prompt già pronto'].strip():
                raise sets.InstructionError(sets.ERR_MODE)
        ready=snapshot['Prompt già pronto'].strip()
        legacy=snapshot['Brief'].strip()
        if not selected and ready: sets.validate_scene(None,ready,validate_relay)
        elif not selected and re.match(r'^GLOBAL(?:\s|:|\||$)',legacy,re.I): sets.validate_scene(None,legacy,validate_relay)
        if not parent and not legacy and not ready and not (selected and selected.mode == 'creative' and snapshot['SRT'].strip()):
            raise ValueError('Inserire un brief, un SRT o un prompt già pronto')
        with db:
            cur=db.execute('''INSERT OR IGNORE INTO sheet_requests(request_id,version_id,parent_id,input_json,scene,version,state,job_key)
               VALUES(?,?,?,?,?,?,'pending',?)''',(rid,rid,parent or None,json.dumps(snapshot,ensure_ascii=False),snapshot['Scena'],version,'sheet:'+rid))
            if cur.rowcount and selected:
                sets.save_snapshot(db,rid,selected)
        if cur.rowcount: accepted.append(rid)
    return accepted

def derive_revision(previous,current):
    creative=bool(str(current.get('Feedback','')).strip())
    creative |= any(str(current.get(k,'')).strip() and str(current.get(k,'')).strip()!=str(previous.get(k,'')).strip() for k in ('Brief','SRT','Reference Drive'))
    changes={}
    for field,key in (('Formato','aspect'),('Durata (s)','duration_seconds'),('Seed','seed')):
        value=str(current.get(field,'')).strip()
        if value==str(previous.get(field,'')).strip() or not value: continue
        if key=='aspect':
            if value not in ('9:16','16:9','1:1'): raise ValueError('Formato non valido')
            changes[key]=value
        elif key=='duration_seconds':
            try: number=float(value.replace(',','.'))
            except ValueError: raise ValueError('Durata non valida') from None
            if not 1<=number<=25: raise ValueError('Durata non valida')
            changes[key]=number
        else:
            if value.lower() in ('casuale','random'): changes[key]=-1;continue
            if not value.isascii() or not value.isdigit() or int(value)>2**48: raise ValueError('Seed non valido')
            changes[key]=int(value)
    return ('creative' if creative else 'parametric'),changes

def effective_inputs(db,version_id):
    row=db.execute('SELECT parent_id,input_json FROM sheet_requests WHERE version_id=?',(version_id,)).fetchone()
    if not row: raise ValueError('Versione di partenza non trovata')
    parent,snapshot=row
    result=json.loads(snapshot)
    if parent:
        previous=effective_inputs(db,parent)
        for field in ('Scena','Brief','SRT','Reference Drive','Formato','Durata (s)','Seed'):
            if not str(result.get(field,'')).strip(): result[field]=previous.get(field,'')
    return result

def rows_from_values(values, headers=HEADERS):
    if tuple(headers[:len(HEADERS)]) != HEADERS:
        raise ValueError('Le intestazioni storiche del foglio Richieste non corrispondono')
    positions = [i for i,name in enumerate(headers) if name == sets.COLUMN]
    if len(positions) > 1 or positions and positions[0] < 19:
        raise ValueError('Intestazione Selezione istruzioni duplicata o in posizione non valida')
    rows=[]
    for pos,values_row in enumerate(values,start=2):
        row={name:str(values_row[i]) if i<len(values_row) else '' for i,name in enumerate(HEADERS)}
        if positions:
            i=positions[0]
            row[sets.COLUMN]=str(values_row[i]) if i < len(values_row) else ''
        rows.append((pos,row))
    return rows


