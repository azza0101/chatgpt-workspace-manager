"""Fail closed if the verified local ComfyUI or bridge stack changes."""
import hashlib
import datetime
import json
from pathlib import Path
import subprocess

ENGINE=Path(r'Z:\Comfy-PORTABLE\ComfyUI_windows_portable_nvidia-NEW\ComfyUI_windows_portable\ComfyUI')
BRIDGE=Path(r'C:\Users\Utente\Documents\ChatGPT\REEL SOFT\kura-studio-rules\app\server.py')
FILES={
 ENGINE/'server.py':'52618f91c663dc6524a028162212e0434fc9239618ddc0efbf7c605027081c8c',
 ENGINE/'execution.py':'14e3467c28f1b1be4999450470a03bc124017e9adfe744aa9d4a1acaa14b10b4',
 ENGINE/'comfy_execution'/'jobs.py':'872323c80241a0126bd7d688cf8211b6289334775a4c5d7fb3dff1942dd804e9',
 BRIDGE:'1840701f95c249b018773658262f69f2ba1b47f86d8bd65a7440cd95720d071a',
}

def _processes():
    script="""$ErrorActionPreference='Stop'
    foreach($port in 7860,8188) {
      $connections=@(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction Stop | Where-Object { $_.LocalAddress -eq '127.0.0.1' })
      if($connections.Count -ne 1) { throw 'porta non univoca' }
      $p=Get-CimInstance Win32_Process -Filter ('ProcessId='+$connections[0].OwningProcess)
      [pscustomobject]@{port=$port;pid=$p.ProcessId;start=$p.CreationDate.ToUniversalTime().ToString('o');exe=$p.ExecutablePath;cmd=$p.CommandLine}
    }"""
    output=subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-Command',
        '& { '+script+' } | ConvertTo-Json -Compress'],capture_output=True,text=True,timeout=15,check=True,
        creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0)).stdout
    result=json.loads(output)
    if not isinstance(result,list) or len(result)!=2: raise ValueError('processi non univoci')
    return {int(p['port']):p for p in result}

def _valid_sources():
    for path,expected in FILES.items():
        if hashlib.sha256(path.read_bytes()).hexdigest()!=expected: return False
    config=json.loads((BRIDGE.parent.parent/'config.json').read_text(encoding='utf-8-sig'))
    return config.get('engine_url','http://127.0.0.1:8188').rstrip('/')=='http://127.0.0.1:8188'

class StackGuard:
    def __init__(self):
        self.baseline=None
        try:
            if not _valid_sources(): return
            processes=_processes()
            engine,bridge=processes[8188],processes[7860]
            if str(ENGINE/'main.py').casefold() not in engine['cmd'].casefold().replace('/', '\\') and 'comfyui\\main.py' not in engine['cmd'].casefold().replace('/', '\\'): return
            if str(BRIDGE).casefold() not in bridge['cmd'].casefold().replace('/', '\\'): return
            if str(ENGINE.parent/'python_embeded'/'python.exe').casefold()!=engine['exe'].casefold(): return
            engine_start=datetime.datetime.fromisoformat(engine['start'].replace('Z','+00:00')).timestamp()
            bridge_start=datetime.datetime.fromisoformat(bridge['start'].replace('Z','+00:00')).timestamp()
            if any(path.stat().st_mtime>engine_start for path in FILES if path!=BRIDGE): return
            if BRIDGE.stat().st_mtime>bridge_start: return
            self.baseline={p:(v['pid'],v['start'],v['exe'],v['cmd']) for p,v in processes.items()}
        except Exception: pass
    def valid(self):
        if self.baseline is None: return False
        try:
            processes=_processes()
            if not _valid_sources() or {p:(v['pid'],v['start'],v['exe'],v['cmd']) for p,v in processes.items()}!=self.baseline:
                self.baseline=None
        except Exception: self.baseline=None
        return self.baseline is not None

