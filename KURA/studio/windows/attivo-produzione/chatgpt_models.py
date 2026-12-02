"""List model names available via the locally authorized ChatGPT session."""
import ctypes
from ctypes import wintypes
import json
import os
import time
from pathlib import Path
import requests

class Blob(ctypes.Structure):
    _fields_ = [('size', wintypes.DWORD), ('data', ctypes.POINTER(ctypes.c_ubyte))]

def record_path():
    return Path(os.environ['LOCALAPPDATA']) / 'RamblaAIStudio' / 'chatgpt' / 'credentials.dpapi'

def load_record():
    raw = record_path().read_bytes()
    buf = (ctypes.c_ubyte * len(raw)).from_buffer_copy(raw)
    src, dest = Blob(len(raw), buf), Blob()
    if not ctypes.windll.crypt32.CryptUnprotectData(ctypes.byref(src), None, None, None, None, 1, ctypes.byref(dest)):
        raise ctypes.WinError()
    try:
        return json.loads(ctypes.string_at(dest.data, dest.size))
    finally:
        ctypes.windll.kernel32.LocalFree.argtypes = [ctypes.c_void_p]
        ctypes.windll.kernel32.LocalFree(dest.data)

def save_record(record):
    raw=json.dumps(record).encode('utf-8')
    buf=(ctypes.c_ubyte*len(raw)).from_buffer_copy(raw)
    src,dest=Blob(len(raw),buf),Blob()
    if not ctypes.windll.crypt32.CryptProtectData(ctypes.byref(src),None,None,None,None,1,ctypes.byref(dest)):
        raise ctypes.WinError()
    try:
        encrypted=ctypes.string_at(dest.data,dest.size)
        path=record_path()
        temp=path.with_name('credentials.refresh.tmp')
        temp.write_bytes(encrypted)
        os.replace(temp,path)
    finally:
        ctypes.windll.kernel32.LocalFree.argtypes=[ctypes.c_void_p]
        ctypes.windll.kernel32.LocalFree(dest.data)

def get_access_token():
    record=load_record()
    tokens=record['tokens']
    if time.time() < record.get('saved_at',0)+int(tokens.get('expires_in',0))-60:
        return tokens['access_token']
    if not tokens.get('refresh_token'):
        raise RuntimeError('Accesso ChatGPT scaduto: nuova autorizzazione necessaria')
    response=requests.post('https://auth.openai.com/api/accounts/oauth/token',data={
        'grant_type':'refresh_token','client_id':record['client_id'],
        'refresh_token':tokens['refresh_token'],'resource':'https://api.openai.com/v1'},timeout=30)
    if not response.ok: raise RuntimeError('Rinnovo ChatGPT non riuscito: HTTP '+str(response.status_code))
    fresh=response.json()
    if not fresh.get('access_token') or not fresh.get('expires_in'):
        raise RuntimeError('Rinnovo ChatGPT incompleto')
    tokens.update(fresh)
    record['saved_at']=int(time.time())
    save_record(record)
    return tokens['access_token']

def main():
    token = get_access_token()
    response = requests.get('https://api.openai.com/v1/models', headers={'Authorization': 'Bearer ' + token}, timeout=30)
    print('HTTP', response.status_code)
    if response.ok:
        for model in response.json().get('models', []):
            if model.get('visibility') == 'list':
                print(model.get('slug'), model.get('display_name'))
    else:
        print('Accesso al catalogo non riuscito; verificare rinnovo e permessi OAuth.')

if __name__ == '__main__':
    main()
