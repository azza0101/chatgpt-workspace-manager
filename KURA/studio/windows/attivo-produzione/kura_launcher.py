"""Launch the existing KURA stack in order, and show its real startup status."""
import json
import os
import queue
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from contextlib import contextmanager
from pathlib import Path

HERE=Path(__file__).resolve().parent
BASE=Path(os.environ.get('LOCALAPPDATA',''))/'RamblaAIStudio'
COMFY=Path('Z:/Comfy-PORTABLE/ComfyUI_windows_portable_nvidia-NEW/ComfyUI_windows_portable')
ENGINE=HERE.parent/'kura-studio-rules'/'app'/'server.py'
PORTAL='https://script.google.com/macros/s/AKfycbzI1-UarJjnx2t1KlTvd944wAKCP5FpgEYgbdUxGesYrcJsVPL-VEQsW2GDPSTCukpnlw/exec'
SHEET='18Vm1I1SIF5IS3XN3CjKsuZ8rFn6tUre0Byob3P9TlHc'
HIDDEN=getattr(subprocess,'CREATE_NO_WINDOW',0)


def start_stack(io):
    io.notify('Avvio ComfyUI', 'Attendo che il motore video sia pronto.')
    if not io.comfy_ready():
        if not io.comfy_running(): io.start_comfy()
        io.wait_comfy()
    io.notify('Avvio KURA', 'Collego il motore e la coda dei lavori.')
    if not io.engine_ready():
        if not io.engine_running(): io.start_engine()
        io.wait_engine()
    if not io.watcher_ready():
        io.start_watcher()
        io.wait_watcher()
    sheet=io.sheet_ready()
    io.update_check()
    if sheet:
        io.notify('KURA pronto', 'ComfyUI e watcher attivi. Il PC raggiunge il foglio KURA.')
    else:
        io.notify('Servizi avviati', 'ComfyUI e watcher attivi. Connessione al foglio da verificare.')


class LocalStack:
    def __init__(self,emit=lambda *args:None): self.notify=emit

    @staticmethod
    def read_json(url,timeout=5):
        try:
            with urllib.request.urlopen(url,timeout=timeout) as response: return json.load(response)
        except (OSError,ValueError): return None

    def comfy_ready(self):
        data=self.read_json('http://127.0.0.1:8188/system_stats')
        return isinstance(data,dict) and bool(data.get('system'))

    def engine_ready(self):
        data=self.read_json('http://127.0.0.1:7860/api/health',timeout=12)
        return isinstance(data,dict) and data.get('engine') is True and not data.get('missing_nodes') and not data.get('missing_models')

    @staticmethod
    def port_open(port):
        try:
            with socket.create_connection(('127.0.0.1',port),timeout=1): return True
        except OSError: return False

    @staticmethod
    def process_matches(pattern):
        # Only the count is returned; command lines may contain private data.
        query=("$ErrorActionPreference='Stop'; @(Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | "
               "Where-Object { $_.CommandLine -match '"+pattern+"' }).Count")
        result=subprocess.run(['powershell.exe','-NoProfile','-NonInteractive','-Command',query],
            capture_output=True,text=True,timeout=15,creationflags=HIDDEN)
        if result.returncode or not result.stdout.strip().isdigit():
            raise RuntimeError('Impossibile verificare i processi gia avviati.')
        return int(result.stdout.strip())>0

    def comfy_running(self): return self.port_open(8188) or self.process_matches(r'ComfyUI[\\/]main\.py')
    def engine_running(self): return self.port_open(7860) or self.process_matches(r'kura-studio-rules[\\/]app[\\/]server\.py')

    @staticmethod
    def spawn(args,cwd,logname,env=None):
        BASE.mkdir(parents=True,exist_ok=True)
        with (BASE/logname).open('ab') as log:
            subprocess.Popen([str(x) for x in args],cwd=str(cwd),stdin=subprocess.DEVNULL,
                stdout=log,stderr=subprocess.STDOUT,env=env,creationflags=HIDDEN)

    def start_comfy(self):
        python=COMFY/'python_embeded'/'python.exe'; main=COMFY/'ComfyUI'/'main.py'
        if not python.is_file() or not main.is_file(): raise RuntimeError('ComfyUI portatile non trovato sul disco Z:.')
        env=dict(os.environ,PYTHONUTF8='1')
        self.spawn([python,'-s',main,'--windows-standalone-build','--fast','fp16_accumulation',
                    '--fast-disk','--max-upload-size','4096','--listen','127.0.0.1','--port','8188'],COMFY,'avvio-comfy.log',env)

    def start_engine(self):
        python=COMFY/'python_embeded'/'python.exe'
        if not python.is_file() or not ENGINE.is_file(): raise RuntimeError('Motore KURA non trovato.')
        self.spawn([python,'-u',ENGINE],ENGINE.parent,'avvio-motore.log')

    @staticmethod
    def wait_for(check,seconds,error):
        end=time.monotonic()+seconds
        while time.monotonic()<end:
            if check(): return
            time.sleep(2)
        raise RuntimeError(error)

    def wait_comfy(self): self.wait_for(self.comfy_ready,360,'ComfyUI non e diventato pronto. Controlla il disco Z: e il log avvio-comfy.log.')
    def wait_engine(self): self.wait_for(self.engine_ready,180,'Il motore KURA non e pronto. Controlla i modelli e il log avvio-motore.log.')

    @staticmethod
    @contextmanager
    def lock_file(name):
        import msvcrt
        BASE.mkdir(parents=True,exist_ok=True)
        with (BASE/name).open('a+b') as handle:
            handle.seek(0)
            try: msvcrt.locking(handle.fileno(),msvcrt.LK_NBLCK,1)
            except OSError: raise RuntimeError('Avvio KURA gia in corso.') from None
            try: yield
            finally: handle.seek(0); msvcrt.locking(handle.fileno(),msvcrt.LK_UNLCK,1)

    def watcher_ready(self):
        try:
            with self.lock_file('watcher.lock'): return False
        except RuntimeError: return True

    def start_watcher(self):
        python=BASE/'venv'/'Scripts'/'python.exe'; script=HERE/'kura_watcher.py'
        if not python.is_file() or not script.is_file(): raise RuntimeError('Watcher KURA non trovato.')
        self.spawn([python,'-u',script],HERE,'avvio-watcher.log')

    def wait_watcher(self): self.wait_for(self.watcher_ready,30,'Il watcher KURA non si e avviato. Controlla il log avvio-watcher.log.')

    @staticmethod
    def sheet_ready():
        try:
            import httplib2
            from google.oauth2.credentials import Credentials
            from google_auth_httplib2 import AuthorizedHttp
            from googleapiclient.discovery import build
            credentials=Credentials.from_authorized_user_file(str(BASE/'token.json'))
            http=AuthorizedHttp(credentials,http=httplib2.Http(timeout=12))
            result=build('sheets','v4',http=http,cache_discovery=False).spreadsheets().values().get(
                spreadsheetId=SHEET,range="'Richieste'!A1:B1").execute(num_retries=0)
            return bool(result.get('values'))
        except Exception: return False

    @staticmethod
    def update_check():
        try:
            subprocess.run(['schtasks.exe','/Run','/TN','KURA Studio Updater - Produzione'],
                           capture_output=True,timeout=12,creationflags=HIDDEN)
        except (OSError,subprocess.TimeoutExpired): pass


def main():
    if '--check' in sys.argv:
        io=LocalStack(); print(json.dumps({'comfy':io.comfy_ready(),'engine':io.engine_ready(),
                                           'watcher':io.watcher_ready(),'sheet':io.sheet_ready()}));return
    import tkinter as tk
    from tkinter import ttk
    window=tk.Tk();window.title('KURA Studio - Avvio');window.geometry('520x240');window.resizable(False,False)
    frame=ttk.Frame(window,padding=24);frame.pack(fill='both',expand=True)
    title=tk.StringVar(value='Preparazione KURA'); detail=tk.StringVar(value='Verifica dei servizi in corso...')
    ttk.Label(frame,text='KURA Studio',font=('Segoe UI',18,'bold')).pack(anchor='w')
    ttk.Label(frame,textvariable=title,font=('Segoe UI',12,'bold')).pack(anchor='w',pady=(18,4))
    ttk.Label(frame,textvariable=detail,wraplength=460).pack(anchor='w')
    buttons=ttk.Frame(frame);buttons.pack(fill='x',side='bottom',pady=(12,0))
    ttk.Button(buttons,text='Apri KURA Studio',command=lambda:webbrowser.open(PORTAL)).pack(side='left')
    ttk.Button(buttons,text='Chiudi',command=window.destroy).pack(side='right')
    messages=queue.Queue()
    def work():
        try:
            io=LocalStack(lambda *value:messages.put(value))
            with io.lock_file('launcher.lock'): start_stack(io)
        except Exception as error: messages.put(('Avvio da verificare',str(error)))
    def update():
        try:
            while True:
                a,b=messages.get_nowait();title.set(a);detail.set(b)
        except queue.Empty: pass
        window.after(250,update)
    threading.Thread(target=work,name='kura-startup',daemon=False).start()
    update();window.mainloop()


if __name__=='__main__': main()
