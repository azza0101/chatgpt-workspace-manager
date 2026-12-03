"""Exactly two watcher-level simulations with isolated SQLite and fake services."""
import hashlib
import io
import sqlite3
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from googleapiclient.errors import HttpError

import kura_watcher as worker
import sheets_bridge as bridge
import sheets_queue
from delivery import DeliveryJournal
from stop_integration import StopIntegration

RID='11111111-1111-4111-8111-111111111111'
OTHER='22222222-2222-4222-8222-222222222222'
OLD='33333333-3333-4333-8333-333333333333'
A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
B='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
BODY=b'isolated video bytes fixture'
RESULT={'filename':'final-audio.mp4','subfolder':'out','type':'output'}

class Call:
    def __init__(self,fn): self.fn=fn
    def execute(self,**kwargs): return self.fn()

def item(**kw):
    value={key:'' for key in sheets_queue.HEADERS}
    value.update({'ID richiesta':RID,'Scena':'Scena A','Stato':'Da elaborare','Formato':'9:16','Durata (s)':'5',
       'Prompt già pronto':'GLOBAL\nCarta ritagliata\nEVENT 0.00-5.00 | Scena di prova.'})
    value.update(kw);return value

class FakeSheets:
    def __init__(self):
        self.rows=[item(),item(**{'ID richiesta':OTHER,'Scena':'Scena B','Stato':'Bozza'}),
                   item(**{'ID richiesta':OLD,'Scena':'Video precedente','Stato':'Pronto','Video Drive':'https://example.com/old'})]
        self.events=[['Evento stop v1']];self.meta={};self.fail_ready_once=False;self.published=[]
    def spreadsheets(self):return self
    def values(self):return self
    def developerMetadata(self):return self
    def get(self,**kw):
        if kw.get('range')=="'Registro stop'!A:A":return Call(lambda:{'values':list(self.events)})
        if kw.get('range')=="'Richieste'!1:1":return Call(lambda:{'values':[list(sheets_queue.HEADERS)+['Riprova di','Stop render']]})
        if kw.get('range')=="'Richieste'":return Call(lambda:{'values':[list(sheets_queue.HEADERS)+['Riprova di','Stop render']]+[[r.get(k,'') for k in sheets_queue.HEADERS] for r in self.rows]})
        return Call(lambda:{'values':[[r.get(k,'') for k in sheets_queue.HEADERS] for r in self.rows]})
    def append(self,**kw):
        def append():
            data=kw['body']['values'];self.events.extend(data)
            if data[0][0]=='v1|'+RID+'|offerto':
                self.events.extend([['v1|'+RID+'|richiesto'],['v1|'+RID+'|richiesto']])
                self.rows.reverse()
        return Call(append)
    def search(self,**kw):
        rid=kw['body']['dataFilters'][0]['developerMetadataLookup']['metadataValue']
        return Call(lambda:{'matchedDeveloperMetadata':[{'developerMetadata':{'metadataId':rid}}] if rid in self.meta else []})
    def batchUpdate(self,**kw):
        def create():
            d=kw['body']['requests'][0]['createDeveloperMetadata']['developerMetadata'];rid=d['metadataValue'];n=d['location']['dimensionRange']['startIndex']-1
            self.meta[rid]=self.rows[n];return {'replies':[{'createDeveloperMetadata':{'developerMetadata':{'metadataId':rid}}}]}
        return Call(create)
    def batchGetByDataFilter(self,**kw):
        rid=kw['body']['dataFilters'][0]['developerMetadataLookup']['metadataId'];row=self.meta[rid]
        return Call(lambda:{'valueRanges':[{'valueRange':{'values':[[row.get(k,'') for k in sheets_queue.HEADERS]]}}]})
    def batchUpdateByDataFilter(self,**kw):
        def write():
            d=kw['body']['data'][0];rid=d['dataFilter']['developerMetadataLookup']['metadataId'];row=self.meta[rid]
            for i,v in enumerate(d['values'][0]):
                if v is not None and i<len(sheets_queue.HEADERS):row[sheets_queue.HEADERS[i]]=v
            if row['Stato']=='Pronto':
                self.published.append((rid,row['Video Drive']))
                if self.fail_ready_once:
                    self.fail_ready_once=False;raise TimeoutError('simulated lost Sheets acknowledgement')
            return {'totalUpdatedRows':1}
        return Call(write)

class FakeDrive:
    def __init__(self): self.objects={'old':{'id':'old'}};self.next=0;self.creates=0;self.fail_file_once=True
    def files(self):return self
    def generateIds(self,**kw):
        def gen():self.next+=1;return {'ids':['folderA' if self.next==1 else 'driveA']}
        return Call(gen)
    def get(self,fileId,**kw):
        def get():
            if fileId not in self.objects:
                class Resp(dict):status=404;reason='Not Found'
                raise HttpError(Resp(),b'{}')
            return dict(self.objects[fileId])
        return Call(get)
    def create(self,body,media_body=None,**kw):
        def create():
            obj=dict(body,trashed=False)
            if media_body is not None:
                self.creates+=1;obj.update(size=str(len(media_body)),md5Checksum=hashlib.md5(media_body).hexdigest())
            self.objects[body['id']]=obj
            if media_body is not None and self.fail_file_once:
                self.fail_file_once=False;raise TimeoutError('simulated lost Drive response')
            return {'id':body['id']}
        return Call(create)

class Response:
    def __init__(self,data):self.data=data
    def json(self):return self.data
    def raise_for_status(self):pass

class Engine:
    def __init__(self,race=False):self.running=A;self.history={};self.posts=[];self.race=race;self.events=0
    def get(self,path):
        if path.endswith('/queue'):return {'queue_running':[[0,self.running]],'queue_pending':[[1,B]] if self.running==A else []}
        if '/history/' in path:return {A:self.history[A]} if A in self.history else {}
        raise AssertionError(path)
    def response(self,path,**kwargs):return Response(self.get(path))
    def cancel(self,prompt):
        if not self.race:raise SystemExit('simulated exit after reservation before network')
        self.running=B
        self.history[A]={'status':{'completed':True,'status_str':'success'},'outputs':{
           '100':{'gifs':[{'filename':'preview.mp4','type':'temp'}]},'79':{'gifs':[RESULT]}}}
        self.posts.append(prompt);return False
    def call_api(self,path,body=None,timeout=30):
        if path=='/api/config':return {'features':{'explicit_duration':True}}
        if path=='/api/generate':
            cfg=dict(body);cfg.update({'width':576,'height':1024})
            return {'job':'012345abcd','prompt_id':A,'seed':123,'frames':120,'fps':24,'effective_config':cfg}
        if path.startswith('/api/events/'):
            self.events+=1
            return {'done':A in self.history,'result':{'filename':'preview.mp4','subfolder':'tmp','type':'temp'} if A in self.history else None}
        raise AssertionError(path)

class Guard:
    def valid(self):return True

class FullWatcherTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.base=Path(self.temp.name);self.old_base=worker.BASE;worker.BASE=self.base;self.addCleanup(setattr,worker,'BASE',self.old_base)
        self.sheet=FakeSheets();self.drive=FakeDrive();self.engine=Engine()
        self.db=worker.open_db();sheets_queue.ensure_schema(self.db);bridge.ensure_publications(self.db)
        sheets_queue.accept_rows(self.db,[self.sheet.rows[0]])
        self.journal=self.open_journal();self.control=self.open_control()
        self.clock=0
    def tick(self):self.clock+=11;return self.clock
    def open_journal(self):return DeliveryJournal(self.base/'kura-watcher.sqlite3',self.drive,media_factory=lambda path:path.read_bytes())
    def open_control(self):return StopIntegration(self.base/'kura-watcher.sqlite3',Guard(),bridge,self.sheet,get_json=self.engine.get,cancel_job=self.engine.cancel)
    def reopen(self):
        self.control.close();self.journal.close();self.db.close()
        self.db=worker.open_db();sheets_queue.ensure_schema(self.db);bridge.ensure_publications(self.db)
        self.journal=self.open_journal();self.control=self.open_control()
    def patches(self):
        return (patch.object(worker,'ensure_studio'),patch.object(worker,'run_prompt',side_effect=AssertionError('GPT forbidden')),
          patch.object(worker,'default_visual_reference',return_value='reference-fixture.png'),
          patch.object(worker,'call_api',side_effect=self.engine.call_api),patch.object(worker.time,'sleep'),
          patch.object(worker.time,'monotonic',side_effect=self.tick),patch.object(bridge.requests,'get',side_effect=self.engine.response),
          patch.object(bridge.urllib.request,'urlopen',side_effect=lambda *a,**k:io.BytesIO(BODY)))
    def run_request(self):
        from contextlib import ExitStack
        with ExitStack() as stack:
            for p in self.patches():stack.enter_context(p)
            bridge.execute_request(self.db,self.sheet,self.drive,worker,RID,self.control,self.journal)
    def recover(self):
        with patch.object(bridge.requests,'get',side_effect=self.engine.response),patch.object(bridge.urllib.request,'urlopen',side_effect=lambda *a,**k:io.BytesIO(BODY)):
            bridge.reconcile(self.db,self.sheet,self.drive,worker,self.control,self.journal)
    def test_1_stop_a_restart_and_confirm_without_upload(self):
        with self.assertRaises(SystemExit):self.run_request()
        self.reopen();self.recover()
        self.assertNotEqual(next(r for r in self.sheet.rows if r['ID richiesta']==RID)['Stato'],'Interrotta')
        self.assertEqual(self.engine.posts,[]);self.assertEqual(self.drive.creates,0)
        self.engine.running=B;self.engine.history[A]={'status':{'completed':False,'status_str':'error','messages':[['execution_interrupted',{'prompt_id':A}]]}}
        self.recover()
        row=next(r for r in self.sheet.rows if r['ID richiesta']==RID)
        self.assertEqual(row['Stato'],'Interrotta');self.assertEqual(self.engine.posts,[]);self.assertEqual(self.drive.creates,0)
        self.assertEqual(next(r for r in self.sheet.rows if r['ID richiesta']==OLD)['Video Drive'],'https://example.com/old')
        self.assertEqual(self.engine.running,B)
        self.control.close();self.journal.close();self.db.close()
    def test_2_completion_drive_timeout_and_publication_restart(self):
        self.engine.race=True;self.sheet.fail_ready_once=True
        self.run_request()
        self.assertEqual(self.engine.posts,[A]);self.assertEqual(self.engine.running,B)
        self.assertEqual(self.drive.creates,1)
        self.reopen()
        with patch.object(self.journal,'complete',side_effect=SystemExit('simulated exit after Drive verification')):
            with self.assertRaises(SystemExit):self.recover()
        self.assertEqual(self.db.execute('select phase from kura_video_delivery_v1 where request_id=?',(RID,)).fetchone()[0],'verified')
        self.engine.history.clear()  # a verified delivery survives a bridge/history restart
        self.reopen();self.recover()
        self.assertEqual(self.db.execute('select state from jobs where tab_id=?',('sheet:'+RID,)).fetchone()[0],'done')
        self.assertEqual(self.db.execute('select phase from kura_video_delivery_v1 where request_id=?',(RID,)).fetchone()[0],'pending')
        self.reopen();self.recover()
        row=next(r for r in self.sheet.rows if r['ID richiesta']==RID)
        self.assertEqual((row['Stato'],row['Video Drive']),('Pronto','https://drive.google.com/file/d/driveA/view'))
        self.assertEqual(self.db.execute('select phase from kura_video_delivery_v1 where request_id=?',(RID,)).fetchone()[0],'published')
        self.assertEqual(self.drive.creates,1);self.assertEqual(self.drive.objects['driveA']['size'],str(len(BODY)))
        self.assertEqual(self.db.execute('select count(*) from usage_records where request_id=?',('sheet:'+RID,)).fetchone()[0],1)
        self.assertEqual(next(r for r in self.sheet.rows if r['ID richiesta']==OLD)['Video Drive'],'https://example.com/old')
        self.control.close();self.journal.close();self.db.close()

if __name__=='__main__':unittest.main()
