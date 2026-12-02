"""Read explicit GUI options without changing ordinary ** requests."""
import json

MARKER='[KURA-OPZIONI] '

def unpack(text):
    lines=text.splitlines()
    indices=[i for i,line in enumerate(lines) if line.startswith(MARKER)]
    if not indices:
        return text,None
    if len(indices)!=1 or indices[0]!=len(lines)-1:
        raise ValueError('Opzioni della richiesta non valide')
    try:
        data=json.loads(lines[-1][len(MARKER):])
    except (TypeError,ValueError):
        raise ValueError('Opzioni della richiesta non valide') from None
    if not isinstance(data,dict) or not set(data)<= {'action','aspect','seed','duration_seconds'} or data.get('action') not in ('generate','modify'):
        raise ValueError('Opzioni della richiesta non valide')
    if 'aspect' in data and data['aspect'] not in ('9:16','16:9','1:1'):
        raise ValueError('Formato non valido')
    if 'seed' in data and (type(data['seed']) is not int or not -1<=data['seed']<=2**48):
        raise ValueError('Seed non valido')
    if 'duration_seconds' in data and (type(data['duration_seconds']) not in (int,float) or not 1<=data['duration_seconds']<=25):
        raise ValueError('Durata non valida')
    content='\n'.join(lines[:-1]).strip()
    if not content: raise ValueError('Richiesta vuota')
    return content,data
