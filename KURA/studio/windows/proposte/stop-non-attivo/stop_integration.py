"""Connect the verified single-job stop to one KURA request, without global interrupts."""
import requests
from kura_render_stop import RenderStop,_cancel_local_job

class StopIntegration:
    def __init__(self,database,guard,bridge,sheets):
        self.guard=guard;self.bridge=bridge;self.sheets=sheets
        def guarded_cancel(prompt_id):
            if not guard.valid(): raise ValueError('Stack modificato: stop non inviato')
            return _cancel_local_job(prompt_id)
        self.stopper=RenderStop(database,verified_stack=True,cancel_job=guarded_cancel) if guard.valid() else None
    def close(self):
        if self.stopper: self.stopper.__exit__(None,None,None)
    def record(self,rid,job,prompt):
        return bool(self.stopper and self.guard.valid() and self.stopper.record(rid,job,prompt))
    def row(self,rid): return self.bridge.find_row(self.sheets,rid)
    def set_cells(self,rid,expected,start,values):
        n,row=self.row(rid)
        if row!=expected: return False
        meta=self.bridge.metadata_for_row(self.sheets,n,rid,row)
        self.bridge.write_by_metadata(self.sheets,meta,start,values)
        return True
    def poll(self,rid):
        if not self.stopper or not self.guard.valid(): return 'disabled'
        prompt=self.stopper.prompt_for(rid)
        if not prompt: return 'disabled'
        _,row=self.row(rid)
        state=row['Stato'];marker=row['Stop render']
        if state not in ('In lavorazione','In coda al render','Render in corso'): return 'none'
        response=requests.get('http://127.0.0.1:8188/queue',timeout=5);response.raise_for_status();queue=response.json()
        running=any(len(item)>1 and item[1]==prompt for item in queue.get('queue_running',[]))
        pending=any(len(item)>1 and item[1]==prompt for item in queue.get('queue_pending',[]))
        if running and state!='Render in corso':
            if not self.set_cells(rid,row,'K',['Render in corso']): return 'none'
            _,row=self.row(rid);state=row['Stato'];marker=row['Stop render']
        elif pending and state!='In coda al render' and marker!='Richiesto':
            self.set_cells(rid,row,'K',['In coda al render'])
            return 'none'
        history={}
        if marker=='Richiesto':
            response=requests.get('http://127.0.0.1:8188/history/'+prompt,timeout=5);response.raise_for_status();history=response.json()
        decision=self.stopper.poll(rid,state,marker,queue,history).action
        if decision=='offer':
            # Only the watcher can introduce Disponibile; the portal can change it
            # to Richiesto only once it sees Disponibile. Never refresh an offer.
            if row['Stop render']=='' and row['Stato']=='Render in corso': self.set_cells(rid,row,'S',['Disponibile'])
        elif decision=='confirm':
            if row['Stop render']=='Richiesto' and row['Stato']=='Render in corso':
                if self.set_cells(rid,row,'K',['Interrotta',None,None,None,None,None,None,None,'Confermato']):
                    return 'confirmed'
        return decision
    def terminal(self,rid):
        # A completed job wins. A requested stop requires authoritative history;
        # a bridge preview/result alone is not evidence that the video completed.
        _,row=self.row(rid)
        if row['Stop render']!='Richiesto': return 'done'
        if not self.stopper or not self.guard.valid(): return 'uncertain'
        prompt=self.stopper.prompt_for(rid)
        if not prompt: return 'uncertain'
        response=requests.get('http://127.0.0.1:8188/history/'+prompt,timeout=5);response.raise_for_status()
        history=response.json();entry=history.get(prompt,{})
        status=entry.get('status',{}) if isinstance(entry,dict) else {}
        if status.get('completed') is True:
            self.set_cells(rid,row,'S',['Non eseguito'])
            return 'done'
        if status.get('status_str')=='error':
            decision=self.stopper.poll(rid,row['Stato'],row['Stop render'],{},history).action
            if decision=='confirm':
                if self.set_cells(rid,row,'K',['Interrotta',None,None,None,None,None,None,None,'Confermato']): return 'confirmed'
                return 'uncertain'
            self.set_cells(rid,row,'S',['Non eseguito'])
            return 'failed'
        return 'uncertain'

