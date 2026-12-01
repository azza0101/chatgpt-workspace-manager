"""Two isolated simulations: no actual server, render, GPU, model, or Google writes."""
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import stop_integration

A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
B='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
RID='11111111-1111-4111-8111-111111111111'

class Guard:
    def valid(self): return True

class FakeBridge:
    def __init__(self): self.rows={RID:{'ID richiesta':RID,'Stato':'Render in corso','Stop render':''}}
    def find_row(self,sheets,rid): return 3,dict(self.rows[rid])
    def metadata_for_row(self,sheets,n,rid,expected):
        if self.rows[rid]!=expected: raise ValueError('riga cambiata')
        return rid
    def write_by_metadata(self,sheets,rid,start,values):
        if start=='S': self.rows[rid]['Stop render']=values[0]
        elif start=='K':
            self.rows[rid]['Stato']=values[0]
            if len(values)>8 and values[8] is not None:self.rows[rid]['Stop render']=values[8]

class Response:
    def __init__(self,value): self.value=value
    def raise_for_status(self): pass
    def json(self): return self.value

class Engine:
    def __init__(self,completion_race=False):
        self.running=[A];self.pending=[B];self.history={};self.calls=[];self.completion_race=completion_race
    def get(self,url,timeout):
        if url.endswith('/queue'): return Response({'queue_running':[[0,x] for x in self.running],'queue_pending':[[1,x] for x in self.pending]})
        prompt=url.rsplit('/',1)[-1];return Response({prompt:self.history[prompt]} if prompt in self.history else {})
    def cancel(self,prompt):
        self.calls.append(prompt)
        if self.completion_race:
            self.running=[B];self.pending=[]
            self.history[A]={'status':{'completed':True,'status_str':'success'},'outputs':{'x':{'gifs':[{'filename':'video.mp4'}]}}}
            return False
        if prompt not in self.running:return False
        self.running.remove(prompt)
        self.history[prompt]={'status':{'completed':False,'status_str':'error','messages':[['execution_interrupted',{'prompt_id':prompt}]]}}
        return True

class StopSimulations(unittest.TestCase):
    def test_selected_job_double_click_and_restart(self):
        with tempfile.TemporaryDirectory() as tmp:
            db=Path(tmp)/'test.sqlite';sqlite3.connect(db).close()
            bridge=FakeBridge();engine=Engine()
            with patch.object(stop_integration.requests,'get',side_effect=engine.get):
                control=stop_integration.StopIntegration(db,Guard(),bridge,None);control.stopper._cancel_job=engine.cancel
                self.assertTrue(control.record(RID,'012345abcd',A))
                self.assertEqual(control.poll(RID),'offer');self.assertEqual(bridge.rows[RID]['Stop render'],'Disponibile')
                bridge.rows[RID]['Stop render']='Richiesto'
                self.assertEqual(control.poll(RID),'sent')
                self.assertEqual(control.poll(RID),'confirmed')
                self.assertEqual(bridge.rows[RID]['Stato'],'Interrotta')
                self.assertEqual(bridge.rows[RID]['Stop render'],'Confermato')
                self.assertEqual(engine.pending,[B]);self.assertEqual(engine.calls,[A])
                control.close()
                reopened=stop_integration.StopIntegration(db,Guard(),bridge,None);reopened.stopper._cancel_job=engine.cancel
                self.assertEqual(reopened.poll(RID),'none');self.assertEqual(engine.calls,[A]);reopened.close()

    def test_completion_race_preserves_video_and_never_hits_next_job(self):
        with tempfile.TemporaryDirectory() as tmp:
            db=Path(tmp)/'test.sqlite';sqlite3.connect(db).close()
            bridge=FakeBridge();engine=Engine(completion_race=True)
            with patch.object(stop_integration.requests,'get',side_effect=engine.get):
                control=stop_integration.StopIntegration(db,Guard(),bridge,None);control.stopper._cancel_job=engine.cancel
                self.assertTrue(control.record(RID,'012345abcd',A))
                bridge.rows[RID]['Stop render']='Richiesto'
                self.assertEqual(control.poll(RID),'noop')
                self.assertEqual(control.terminal(RID),'done')
                self.assertEqual(bridge.rows[RID]['Stop render'],'Non eseguito')
                self.assertEqual(engine.calls,[A]);self.assertEqual(engine.running,[B])
                self.assertEqual(engine.history[A]['outputs']['x']['gifs'][0]['filename'],'video.mp4')
                control.close()

if __name__=='__main__': unittest.main()

