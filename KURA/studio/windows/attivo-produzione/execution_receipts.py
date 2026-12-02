"""Read recorded execution details without reconstructing missing values."""
import base64
import hashlib
import json
import math
import re

FIELDS = ('seed','width','height','duration_seconds','actual_frames','actual_fps','steps',
          'megapixels','aspect','sampler','model','workflow_sha256','reference_image',
          'style_lora','tao_lora','shift_video','shift_audio','keep_percent')

def _config(value):
    if not value:
        return None
    try:
        data=json.loads(value)
    except (ValueError,TypeError):
        return None
    return data if isinstance(data,dict) else None

def collect_receipt(db, request_id):
    key='sheet:'+request_id
    row=db.execute('SELECT prompt,seed,reference,config_json,prompt_id FROM jobs WHERE tab_id=?',(key,)).fetchone()
    if row is None:
        return None
    variants=db.execute('SELECT variant,seed,config_json,prompt_id FROM render_variants WHERE request_id=? ORDER BY variant',(key,)).fetchall()
    return {'prompt':row[0], 'seed':row[1], 'reference':row[2], 'config':_config(row[3]), 'prompt_id':row[4],
            'variants':[{'variant':v[0], 'seed':v[1], 'config':_config(v[2]), 'prompt_id':v[3]} for v in variants]}

def receipt_row(db, request_id):
    recorded=collect_receipt(db,request_id)
    if not recorded or not isinstance(recorded['prompt'],str) or not recorded['prompt'].strip() or len(recorded['prompt'])>50000:
        return None
    variant=recorded['variants'][0] if recorded['variants'] else None
    config=(variant['config'] if variant and variant['config'] is not None else recorded['config']) or {}
    advanced=config.get('advanced') if isinstance(config.get('advanced'),dict) else {}
    values={**config,**advanced}
    actual_seed=variant['seed'] if variant and variant['seed'] is not None else recorded['seed']
    if actual_seed is not None: values['seed']=actual_seed
    if not values.get('reference_image') and recorded['reference']:
        values['reference_image']=recorded['reference']
    safe={}
    for key in FIELDS:
        value=values.get(key)
        if isinstance(value,bool): continue
        if isinstance(value,(int,float)) and math.isfinite(value): safe[key]=value
        elif isinstance(value,str) and len(value)<=250 and not re.search(r'[\r\n\x00]|^[A-Za-z]:|^[/\\]|://|(?:^|[/\\])\.\.(?:[/\\]|$)',value):
            safe[key]=value
    raw=json.dumps({'schema':1,'requestId':request_id,'source':'sqlite','prompt':recorded['prompt'],'config':safe},ensure_ascii=False,separators=(',',':')).encode('utf-8')
    encoded=base64.b64encode(raw).decode('ascii')
    return [request_id,hashlib.sha256(raw).hexdigest()]+['~'+encoded[i:i+24000] for i in range(0,len(encoded),24000)]

def pending_receipts(db, existing):
    result=[]
    for rid, in db.execute("SELECT request_id FROM sheet_requests WHERE state='done' ORDER BY rowid"):
        row=receipt_row(db,rid)
        if not row: continue
        if rid in existing:
            if existing[rid]!=row[1]: raise ValueError('Ricevuta esistente diversa: verifica necessaria')
            continue
        result.append(row)
    return result

def publish_receipts(db, sheet, limit=5):
    rows=sheet.read()
    if not rows or rows[0][:3] != ['ID richiesta','SHA-256','Dati 1']:
        raise ValueError('Intestazione del registro dettagli non valida')
    existing={}
    for row in rows[1:]:
        if not row or not row[0]: continue
        if len(row)<3 or row[0] in existing:
            raise ValueError('Ricevuta mancante o duplicata nel registro dettagli')
        try:
            chunks=list(row[2:])
            while chunks and not chunks[-1]: chunks.pop()
            if not chunks or any(not isinstance(c,str) or not c.startswith('~') or len(c)>24001 for c in chunks):
                raise ValueError()
            raw=base64.b64decode(''.join(c[1:] for c in chunks),validate=True)
            data=json.loads(raw.decode('utf-8'))
            if hashlib.sha256(raw).hexdigest()!=row[1] or data.get('requestId')!=row[0] or data.get('source')!='sqlite' or data.get('schema')!=1:
                raise ValueError()
        except (ValueError,TypeError,UnicodeError,AttributeError):
            raise ValueError('Ricevuta esistente incoerente nel registro dettagli') from None
        existing[row[0]]=row[1]
    count=0
    for row in pending_receipts(db,existing)[:limit]:
        sheet.append(row)
        count+=1
    return count
