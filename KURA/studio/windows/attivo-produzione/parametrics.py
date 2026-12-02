"""Conservative deterministic parsing of parameter-only revisions."""
import copy
import re

def classify(text):
    remaining=text.casefold().strip().removesuffix('**').strip()
    changes={}
    rules=[
      (r'\bseed\s+(?:casuale|random)\b','seed',lambda m:-1),
      (r'\bseed\s+fiss[oa]\s*(?:=|:)?\s*(\d+)\b','seed',lambda m:int(m[1])),
      (r'\bseed\s+fiss[oa]\b','reuse_seed',lambda m:True),
      (r'\bseed\s*(?:=|:)?\s*(\d+)\b','seed',lambda m:int(m[1])),
      (r'\b(?:risoluzione\s*)?(\d{2,4})\s*[x×]\s*(\d{2,4})\b','dimensions',lambda m:(int(m[1]),int(m[2]))),
      (r'\b(\d+)\s+variant[ie]\b','variants',lambda m:int(m[1])),
      (r'\b(?:numero\s+)?variant[ie]\s*(?:=|:)?\s*(\d+)\b','variants',lambda m:int(m[1])),
      (r'\b(?:durata\s*)?(\d+(?:[.,]\d+)?)\s*(?:second[io]|sec(?:ondi)?|s)\b','duration_seconds',lambda m:float(m[1].replace(',','.'))),
      (r'\b(\d+)\s+steps?\b','steps',lambda m:int(m[1])),
      (r'\bsteps?\s*(?:=|:)?\s*(\d+)\b','steps',lambda m:int(m[1])),
      (r'\b(?:aspect\s*ratio\s*)?(\d+\s*:\s*\d+)\b','aspect',lambda m:re.sub(r'\s+','',m[1])),
      (r'\b(\d+(?:[.,]\d+)?)\s*(?:megapixels?|mp)\b','megapixels',lambda m:float(m[1].replace(',','.'))),
      (r'\bsampler\s+([a-z0-9_]+)\b','sampler',lambda m:m[1]),
      (r'\blora\s+(?:stile|style)\s*(?:=|:)?\s*(\d+(?:[.,]\d+)?)\b','style_lora',lambda m:float(m[1].replace(',','.'))),
      (r'\blora\s+tao\s*(?:=|:)?\s*(\d+(?:[.,]\d+)?)\b','tao_lora',lambda m:float(m[1].replace(',','.'))),
      (r'\b(?:stessa|riusa(?: la)?|riutilizza(?: la)?|mantieni(?: la)?)\s+reference\b','reuse_reference',lambda m:True),
    ]
    for pattern,key,convert in rules:
        matches=list(re.finditer(pattern,remaining,re.I))
        if len(matches)>1: return None
        if matches:
            if key in changes: return None
            try: changes[key]=convert(matches[0])
            except ValueError: return None
            remaining=re.sub(pattern,' ',remaining,flags=re.I)
    remaining=re.sub(r'\b(?:rigenera|genera|rifai|con|gli|le|i|il|lo|la|un|una|stesso|stessi|stesse|stessa|parametri|parametro|prompt|e|di|a|del|della|per|metti|usa|fisso|fissa)\b',' ',remaining)
    if re.sub(r'[\s,;.!]+','',remaining): return None
    if not changes and not re.search(r'\b(?:rigenera|rifai)\b',text,re.I): return None
    if not 1<=changes.get('variants',1)<=10 or not 1<=changes.get('steps',4)<=100: return None
    if not 1<=changes.get('duration_seconds',5)<=25 or not 0.1<=changes.get('megapixels',0.6)<=4: return None
    if any(not 0<=changes.get(k,0)<=2 for k in ('style_lora','tao_lora')): return None
    if 'dimensions' in changes and (any(x%32 for x in changes['dimensions']) or changes['dimensions'][0]*changes['dimensions'][1]>4000000): return None
    return changes

def apply_changes(previous,changes):
    result=copy.deepcopy(previous)
    result.setdefault('advanced',{})
    if 'aspect' in changes or 'megapixels' in changes:
        result.pop('width',None)
        result.pop('height',None)
    for key,value in changes.items():
        if key in ('variants','reuse_reference','reuse_seed'): continue
        if key=='dimensions':
            result['width'],result['height']=value
            continue
        if key in ('style_lora','tao_lora','sampler'): result['advanced'][key]=value
        else: result[key]=value
    return result
