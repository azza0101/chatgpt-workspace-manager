"""One shared, explicitly submitted Sheets form; no model, render, or network here."""
import re
import uuid
from sheets_queue import INPUTS, validate_relay

def build_row(form,rows):
    row={key:str(form.get(key,'') or '') for key in INPUTS}
    selection=row['Versione di partenza'].strip()
    if selection:
        match=re.search(r'([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$',selection,re.I)
        if not match: raise ValueError('Seleziona una versione pronta dal menu.')
        parent=match.group(1)
        found=[r for r in rows if r.get('ID versione')==parent and r.get('Stato')=='Pronto']
        if len(found)!=1: raise ValueError('Versione di partenza non disponibile.')
        row['Versione di partenza']=parent
        if not row['Scena'].strip(): row['Scena']=found[0].get('Scena','')
    if not row['Scena'].strip(): raise ValueError('Scrivi il nome della scena.')
    relay=row['Prompt già pronto'].strip()
    if relay: validate_relay(relay)
    elif re.match(r'^GLOBAL(?:\s|:|\||$)',row['Brief'].lstrip(),re.I): validate_relay(row['Brief'])
    if not row['Versione di partenza'] and not relay and not row['Brief'].strip():
        raise ValueError('Inserisci il brief o il prompt Relay.')
    if row['Formato'].strip() and row['Formato'].strip() not in ('9:16','16:9','1:1'): raise ValueError('Seleziona un formato valido.')
    if row['Durata (s)'].strip():
        try: duration=float(row['Durata (s)'].replace(',','.'))
        except ValueError: raise ValueError('Seleziona una durata valida.') from None
        if not 1<=duration<=25: raise ValueError('La durata deve essere tra 1 e 25 secondi.')
    seed=row['Seed'].strip()
    if seed and seed.casefold() not in ('casuale','random') and (not seed.isascii() or not seed.isdigit() or int(seed)>2**48):
        raise ValueError('Seed non valido: inserisci un numero o Casuale.')
    return row

def take_submission(gateway):
    form=gateway.read()
    if not form['checked']:
        if form['id']: gateway.write(request_id='',message='Bozza pronta. Modifica i campi e spunta Genera video.')
        return
    rows=gateway.rows_read()
    request_id=form['id']
    existing=[r for r in rows if r.get('ID richiesta')==request_id] if request_id else []
    if len(existing)>1: raise RuntimeError('ID richiesta duplicato')
    if existing:
        status=existing[0].get('Stato') or 'Da elaborare'
        error=existing[0].get('Errore','')
        gateway.write(message=('✅ Inviata · '+status+(' · '+error if error else '')))
        return
    try: row=build_row(form,rows)
    except ValueError as exc:
        gateway.write(message='⚠ '+str(exc)+' Correggi e spunta di nuovo Genera video.',checked=False)
        return
    if not request_id:
        request_id=str(uuid.uuid4())
        gateway.write(request_id=request_id,message='Invio in corso…')
        current=gateway.read()
        if any(current.get(k)!=form.get(k) for k in INPUTS) or not current['checked'] or current['id']!=request_id:
            gateway.write(message='⚠ I campi sono cambiati durante l’invio: controlla e riprova.',checked=False)
            return
    row.update({'ID richiesta':request_id,'Stato':'Da elaborare'})
    gateway.append(row)
    gateway.write(message='✅ Inviata · Da elaborare')
