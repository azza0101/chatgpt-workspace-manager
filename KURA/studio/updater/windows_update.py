"""Entry point called by the existing five-minute updater; uses no model."""
import json
import os
import re
import signal
import socket
import subprocess
import sys
import time
import urllib.request
from contextlib import contextmanager
from pathlib import Path
from windows_release import WindowsUpdater, StartUncertain, WATCHER_FILES, UPDATER_FILES, ENGINE_FILES, sha, read

REF='refs/remotes/origin/codex/kura-release-channel'

class WorkerProcess:
    def __init__(self,root,data): self.root,self.data=Path(root),Path(data)
    @contextmanager
    def guard(self):
        import msvcrt
        stream=(self.data/'watcher.lock').open('a+b')
        try:
            stream.seek(0); msvcrt.locking(stream.fileno(),msvcrt.LK_NBLCK,1)
            try: yield
            finally: stream.seek(0); msvcrt.locking(stream.fileno(),msvcrt.LK_UNLCK,1)
        finally: stream.close()
    def is_running(self):
        try:
            with self.guard(): return False
        except OSError: return True
    def start(self):
        python=self.data/'venv'/'Scripts'/'python.exe'
        logfile=(self.data/'windows-update-watcher.log').open('ab')
        try:
            child=subprocess.Popen([str(python),'kura_watcher.py'],cwd=self.root,stdin=subprocess.DEVNULL,
                stdout=logfile,stderr=subprocess.STDOUT,creationflags=subprocess.CREATE_NO_WINDOW)
        finally: logfile.close()
        for _ in range(60):
            if self.is_running(): return
            if child.poll() is not None: raise RuntimeError('Watcher non avviato dopo aggiornamento')
            time.sleep(.25)
        raise StartUncertain('Avvio watcher non confermato; verifica richiesta')

class EngineProcess:
    def __init__(self,root,data): self.root,self.data=Path(root),Path(data)
    def is_running(self):
        try:
            with socket.create_connection(('127.0.0.1',7860),timeout=1): return True
        except OSError: return False
    def pause(self): (self.data/'engine-update-pause').write_text('1',encoding='ascii')
    def unpause(self): (self.data/'engine-update-pause').unlink(missing_ok=True)
    def status(self):
        try:
            with urllib.request.urlopen('http://127.0.0.1:7860/api/update/guard',timeout=6) as response:
                result=json.load(response)
        except Exception as exc: raise ValueError('Motore privo del controllo di aggiornamento verificato') from exc
        if (type(result.get('ready')) is not bool or type(result.get('pid')) is not int or result['pid']<1 or
            not isinstance(result.get('executable'),str) or not Path(result['executable']).is_file()):
            raise ValueError('Risposta del motore non valida')
        return result
    @staticmethod
    def image_for_pid(pid):
        import ctypes
        from ctypes import wintypes
        kernel=ctypes.WinDLL('kernel32',use_last_error=True)
        kernel.OpenProcess.argtypes=[wintypes.DWORD,wintypes.BOOL,wintypes.DWORD]
        kernel.OpenProcess.restype=wintypes.HANDLE
        kernel.QueryFullProcessImageNameW.argtypes=[wintypes.HANDLE,wintypes.DWORD,wintypes.LPWSTR,ctypes.POINTER(wintypes.DWORD)]
        kernel.QueryFullProcessImageNameW.restype=wintypes.BOOL
        kernel.CloseHandle.argtypes=[wintypes.HANDLE];kernel.CloseHandle.restype=wintypes.BOOL
        handle=kernel.OpenProcess(0x1000,False,pid)
        if not handle: raise ValueError('Processo del motore non verificabile')
        try:
            size=wintypes.DWORD(32768);buffer=ctypes.create_unicode_buffer(size.value)
            if not kernel.QueryFullProcessImageNameW(handle,0,buffer,ctypes.byref(size)):
                raise ValueError('Percorso del motore non verificabile')
            return buffer.value
        finally: kernel.CloseHandle(handle)
    def stop(self,info):
        latest=self.status()
        if not latest['ready'] or latest['pid']!=info['pid'] or latest['executable']!=info['executable']:
            raise ValueError('Il motore non è più libero')
        if os.path.normcase(os.path.abspath(self.image_for_pid(info['pid'])))!=os.path.normcase(os.path.abspath(info['executable'])):
            raise ValueError('Identità del processo motore cambiata')
        os.kill(info['pid'],signal.SIGTERM)
        for _ in range(60):
            if not self.is_running(): return
            time.sleep(.25)
        raise RuntimeError('Arresto del motore non confermato')
    def start(self,executable):
        log=(self.data/'windows-update-engine.log').open('ab')
        try:
            child=subprocess.Popen([executable,'-u',str(self.root/'server.py')],cwd=self.root,stdin=subprocess.DEVNULL,
                stdout=log,stderr=subprocess.STDOUT,creationflags=subprocess.CREATE_NO_WINDOW)
        finally: log.close()
        for _ in range(60):
            if child.poll() is not None: raise RuntimeError('Motore non avviato dopo aggiornamento')
            if self.is_running():
                try:
                    if self.status()['pid']==child.pid: return
                except ValueError: pass
            time.sleep(.25)
        raise StartUncertain('Avvio motore non confermato; verifica richiesta')

def main():
    cfg=json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
    command=sys.argv[2] if len(sys.argv)>2 else 'tick'
    if cfg.get('group')!='production' or command not in ('tick','inspect','status'): raise ValueError('Configurazione non valida')
    repo=Path(cfg['repoDir']); state=Path(cfg['stateDir']); updater=Path(__file__).resolve().parent
    root=updater.parent; data=Path(os.environ['LOCALAPPDATA'])/'RamblaAIStudio'
    engine_dir=root.parent/'kura-studio-rules'/'app'
    if command=='status':
        files={}
        for area,folder,allowed in [('watcher',root,WATCHER_FILES),('updater',updater,UPDATER_FILES),('engine',engine_dir,ENGINE_FILES)]:
            files[area]={name:sha((folder/name).read_bytes()) for name in sorted(allowed) if (folder/name).is_file()}
        print(json.dumps({'installed':read(state/'windows-state.json',{'installed':0}).get('installed',0),'files':files},sort_keys=True));return
    def git(*args):
        return subprocess.run(['git','-C',str(repo),*args],check=True,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL).stdout
    try: raw=git('show',REF+':KURA/studio/releases/windows.json')
    except subprocess.CalledProcessError:
        print(json.dumps({'status':'disabled'})); return
    release=json.loads(raw)
    commit=release.get('commit','')
    # A release may use only commits already reachable on the trusted release branch.
    if release.get('approved') is not False:
        if not re.fullmatch(r'[a-f0-9]{40}',str(commit)): raise ValueError('Commit Windows non valido')
        git('merge-base','--is-ancestor',commit,REF)
    def source(rev,area,name):
        prefix=('KURA/studio/windows/attivo-produzione/' if area=='watcher' else
                'KURA/studio/updater/' if area=='updater' else 'KURA/studio/motore-kura/')
        return git('show',rev+':'+prefix+name)
    runner=WindowsUpdater(root,updater,data,state,source,WorkerProcess(root,data),EngineProcess(engine_dir,data),engine_dir)
    if command=='inspect':
        runner.preflight(release)
        result='ready'
    else: result=runner.tick(release)
    installed=read(state/'windows-state.json',{'installed':0}).get('installed',0)
    print(json.dumps({'status':result,'version':release['version'],'installed':installed}))

if __name__=='__main__':
    try: main()
    except (ValueError,RuntimeError) as error:
        print(json.dumps({'status':'error','message':str(error)})); sys.exit(1)
    except Exception:
        print(json.dumps({'status':'error','message':'Controllo Windows non riuscito; consultare il registro locale.'})); sys.exit(1)
