"""Install pinned, approved KURA code updates without touching running renders."""
import hashlib
import json
import os
import re
import shutil
import sqlite3
import time
import uuid
from pathlib import Path

WATCHER_FILES=frozenset('''chatgpt_models.py conversation_flow.py delivery.py execution_receipts.py
google_queue.py gui_protocol.py instruction_sets.py kura_comfy_status.py kura_names.py
kura_prompt.py kura_render_stop.py kura_stile_fisso.py kura_watcher.py parametrics.py
queue_store.py render_once.py revision_parser.py revision_store.py selected_planner.py
sheets_bridge.py sheets_queue.py srt_tools.py stop_integration.py stop_stack_guard.py
studio_form.py tab_queue.py usage_ledger.py stile_kura_05.txt'''.split())
UPDATER_FILES=frozenset('''updater.cjs deploy-core.cjs deployment-confirm.cjs github-status.cjs
windows_release.py windows_update.py'''.split())

def sha(data): return hashlib.sha256(data).hexdigest()

def save(path, data):
    tmp=path.with_name(path.name+'.tmp')
    tmp.write_text(json.dumps(data,ensure_ascii=False,sort_keys=True),encoding='utf-8')
    os.replace(tmp,path)

def read(path, default):
    return json.loads(path.read_text(encoding='utf-8')) if path.exists() else default

class WindowsUpdater:
    def __init__(self, worker, updater, data, state, source, process):
        self.worker,self.updater,self.data,self.state=map(Path,(worker,updater,data,state))
        self.source,self.process=source,process
        self.state.mkdir(parents=True,exist_ok=True)
        self.state_file=self.state/'windows-state.json'
        self.journal=self.state/'windows-pending.json'
        self.pause=self.data/'windows-update-pause'
        self.inflight=self.data/'windows-update-inflight'

    def target(self,item):
        area,name=item.get('area'),item.get('name')
        allowed=WATCHER_FILES if area=='watcher' else UPDATER_FILES if area=='updater' else frozenset()
        if name not in allowed: raise ValueError('File non consentito nel rilascio Windows')
        return (self.worker if area=='watcher' else self.updater)/name

    def validate(self,release):
        if (not isinstance(release,dict) or release.get('schema')!=1 or release.get('approved') is not True or
            type(release.get('version')) is not int or release['version']<1 or
            not re.fullmatch('[a-f0-9]{40}',str(release.get('commit',''))) or
            not isinstance(release.get('files'),list) or not 1<=len(release['files'])<=50):
            raise ValueError('Manifest Windows non valido o non approvato')
        unique=set()
        for item in release['files']:
            target=self.target(item)
            if target in unique: raise ValueError('File duplicato nel rilascio Windows')
            unique.add(target)
            if item.get('before') is not None and not re.fullmatch('[a-f0-9]{64}',str(item['before'])):
                raise ValueError('Impronta iniziale non valida')
            if not re.fullmatch('[a-f0-9]{64}',str(item.get('after',''))):
                raise ValueError('Impronta finale non valida')

    def preflight(self,release):
        self.validate(release)
        data={}
        for item in release['files']:
            target=self.target(item)
            before=sha(target.read_bytes()) if target.exists() else None
            if before!=item.get('before'): raise ValueError('La impronta locale non coincide: '+item['name'])
            raw=self.source(release['commit'],item['area'],item['name'])
            if not isinstance(raw,bytes) or sha(raw)!=item['after']: raise ValueError('Impronta GitHub non valida: '+item['name'])
            data[(item['area'],item['name'])]=raw
        return data

    def backup(self,release):
        dest=self.state/('windows-backup-'+str(release['version'])+'-'+uuid.uuid4().hex[:12])
        dest.mkdir()
        for item in release['files']:
            source=self.target(item)
            if source.exists():
                out=dest/item['area']/item['name']; out.parent.mkdir(parents=True,exist_ok=True)
                shutil.copyfile(source,out)
                if sha(out.read_bytes())!=item['before']: raise ValueError('Backup del file non valido')
        db=self.data/'kura-watcher.sqlite3'
        if db.exists():
            with sqlite3.connect(str(db)) as original, sqlite3.connect(str(dest/'kura-watcher.sqlite3')) as copy:
                original.backup(copy)
                if copy.execute('PRAGMA integrity_check').fetchone()[0]!='ok': raise ValueError('Backup SQLite non valido')
        return str(dest)

    def restore(self,journal):
        backup=Path(journal['backup'])
        for item in journal['release']['files']:
            target=self.target(item)
            current=sha(target.read_bytes()) if target.exists() else None
            if current not in (item['before'],item['after']):
                raise ValueError('Ripristino sospeso: file modificato esternamente')
        for item in journal['release']['files']:
            target=self.target(item)
            if item['before'] is None:
                if target.exists(): target.unlink()
            else:
                old=(backup/item['area']/item['name']).read_bytes()
                if sha(old)!=item['before']: raise ValueError('Backup non integro')
                tmp=target.with_name(target.name+'.kura-tmp'); tmp.write_bytes(old); os.replace(tmp,target)

    def recover(self,journal):
        if self.process.is_running(): raise ValueError('Ripristino sospeso: watcher ancora attivo')
        with self.process.guard():
            self.restore(journal)
            self.pause.unlink(missing_ok=True); self.inflight.unlink(missing_ok=True)
        if journal['was_running']: self.process.start()
        state=read(self.state_file,{'installed':0,'blocked':0}); state['blocked']=journal['release']['version']
        save(self.state_file,state); self.journal.unlink(missing_ok=True)
        return 'blocked'

    def finish(self,journal):
        for item in journal['release']['files']:
            p=self.target(item)
            if not p.exists() or sha(p.read_bytes())!=item['after']:
                raise ValueError('Installazione non integra')
        self.pause.unlink(missing_ok=True); self.inflight.unlink(missing_ok=True)
        if journal['was_running'] and not self.process.is_running():
            try: self.process.start()
            except Exception:
                if not self.process.is_running(): return self.recover(journal)
                raise
        state=read(self.state_file,{'installed':0,'blocked':0})
        state.update(installed=journal['release']['version'],blocked=0)
        save(self.state_file,state); self.journal.unlink(missing_ok=True)
        return 'installed'

    def tick(self,release):
        state=read(self.state_file,{'installed':0,'blocked':0})
        journal=read(self.journal,None)
        if journal and journal['phase']=='applying': return self.recover(journal)
        if journal and journal['phase']=='applied': return self.finish(journal)
        if not journal and isinstance(release,dict) and release.get('approved') is False:
            return 'idle'
        self.validate(release)
        if journal:
            if journal['release']!=release: raise ValueError('Rilascio cambiato mentre il watcher era in attesa')
        else:
            if release['version']<=state['installed']: return 'idle'
            if release['version']==state.get('blocked'): return 'blocked'
            self.preflight(release)
            journal={'phase':'waiting','release':release,'was_running':self.process.is_running()}
            save(self.journal,journal)
        if journal['was_running'] and self.process.is_running():
            self.pause.write_text(str(release['version']),encoding='ascii')
            return 'waiting'
        if self.process.is_running(): raise ValueError('Watcher avviato durante il rilascio')
        try:
            # Hold the same OS lock as the watcher throughout the replacement.
            # A user launching it concurrently cannot observe a mixed installation.
            with self.process.guard():
                data=self.preflight(release)
                journal['backup']=self.backup(release); journal['phase']='applying'; save(self.journal,journal)
                self.inflight.write_text(str(release['version']),encoding='ascii')
                for item in release['files']:
                    target=self.target(item)
                    before=sha(target.read_bytes()) if target.exists() else None
                    if before!=item['before']: raise ValueError('File cambiato durante installazione')
                    tmp=target.with_name(target.name+'.kura-tmp')
                    tmp.write_bytes(data[(item['area'],item['name'])]); os.replace(tmp,target)
                journal['phase']='applied'; save(self.journal,journal)
            return self.finish(journal)
        except Exception:
            if journal['phase'] in ('applying','applied') and not self.process.is_running(): self.recover(journal)
            elif journal['phase']=='waiting' and not self.process.is_running():
                # No file was replaced: release the pause and resume the original
                # watcher instead of leaving it stopped after a failed preflight.
                self.pause.unlink(missing_ok=True); self.journal.unlink(missing_ok=True)
                state['blocked']=release['version']; save(self.state_file,state)
                if journal['was_running']: self.process.start()
            raise
