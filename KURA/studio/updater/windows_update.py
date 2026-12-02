"""Entry point called by the existing five-minute updater; uses no model."""
import json
import os
import re
import subprocess
import sys
import time
from contextlib import contextmanager
from pathlib import Path
from windows_release import WindowsUpdater, WATCHER_FILES, UPDATER_FILES, sha, read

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
        raise RuntimeError('Avvio watcher non confermato')

def main():
    cfg=json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
    command=sys.argv[2] if len(sys.argv)>2 else 'tick'
    if cfg.get('group')!='production' or command not in ('tick','inspect','status'): raise ValueError('Configurazione non valida')
    repo=Path(cfg['repoDir']); state=Path(cfg['stateDir']); updater=Path(__file__).resolve().parent
    root=updater.parent; data=Path(os.environ['LOCALAPPDATA'])/'RamblaAIStudio'
    if command=='status':
        files={}
        for area,folder,allowed in [('watcher',root,WATCHER_FILES),('updater',updater,UPDATER_FILES)]:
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
    if not re.fullmatch(r'[a-f0-9]{40}',str(commit)): raise ValueError('Commit Windows non valido')
    git('merge-base','--is-ancestor',commit,REF)
    def source(rev,area,name):
        prefix='KURA/studio/windows/attivo-produzione/' if area=='watcher' else 'KURA/studio/updater/'
        return git('show',rev+':'+prefix+name)
    runner=WindowsUpdater(root,updater,data,state,source,WorkerProcess(root,data))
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
