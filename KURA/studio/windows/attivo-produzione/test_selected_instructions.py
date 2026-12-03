"""Two offline scenarios across real intake, SQLite, planner subprocess and render-payload assembly."""
import base64
import importlib
import json
import os
import shutil
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest import mock
import uuid

import instruction_sets as sets
import sheets_queue as queue

SCENE = 'GLOBAL\nGiulia sulla spiaggia.\nEVENT 0.00-5.00 | Alza la mano.'
CUES = '1\n00:00:00,000 --> 00:00:05,000\nArrivo alla spiaggia'
STUB_PREPARER = """
import json
from pathlib import Path
import sys
from selected_planner import send_planning_payload
KURA_PLANNER_CONTRACT = 1
root = Path(__file__).parent
def send(payload):
    with (root / 'outgoing.jsonl').open('a', encoding='utf-8') as stream:
        stream.write(json.dumps(payload) + '\\n')
    return {'prompt': %r}
out = send_planning_payload({'instructions':'vecchie','model':'fixture','input':sys.stdin.read()}, send)
(root / 'prova_vulcano_prompt.json').write_text(json.dumps({'response':out}), encoding='utf-8')
""" % SCENE


class AtRenderBoundary(BaseException):
    pass


def unpack(value):
    text, options = value.rsplit('\n[KURA-OPZIONI] ', 1)
    return text, json.loads(options)


def revision(version, fmt='relay', style_only=False, style_text=None):
    identifier='brief@'+str(version)
    obj=dict(schema=1,setId='brief',revisionId=identifier,name='Brief '+str(version),version=version,
             format=fmt,creativeText='Regole '+str(version)+'\n🌊\n', styleText='GLOBAL KURA STYLE & RULES\nStile '+str(version),locked=False)
    if style_only: obj['creativeText']=''
    if style_text is not None: obj['styleText']=style_text
    raw=json.dumps(obj,ensure_ascii=False).encode()
    meta={k:obj[k] for k in ('schema','revisionId','name','version','format')}
    meta['sha256']=sets.digest(raw)
    encoded=base64.b64encode(raw).decode()
    row=[identifier,obj['setId'],version,meta['sha256'],'~'+encoded[:32],'~'+encoded[32:]]
    return obj,raw,meta,row


class OfflineInstructions(unittest.TestCase):
    def enterContext(self, context):
        value=context.__enter__()
        self.addCleanup(context.__exit__,None,None,None)
        return value

    def setUp(self):
        self.tmp=self.enterContext(tempfile.TemporaryDirectory())
        self.folder=Path(self.tmp)
        source=Path(__file__).parent.resolve()
        self.enterContext(mock.patch.dict(os.environ,LOCALAPPDATA=self.tmp,PYTHONPATH=str(source)))
        # Existing Windows-only modules are replaced at their documented entry points. No HTTP clients are used.
        no_call=mock.Mock(side_effect=AssertionError('unexpected Windows service'))
        dependencies={'requests':{}, 'google.oauth2.credentials':{'Credentials':no_call},
            'googleapiclient.discovery':{'build':no_call},'googleapiclient.http':{'MediaFileUpload':no_call},
            'googleapiclient.errors':{'HttpError':ValueError},'tab_queue':{'requests_from_tabs':no_call,'tab_text':no_call},
            'revision_parser':{'submissions':no_call},'srt_tools':{'parse_srt':lambda text:[]},
            'conversation_flow':{'action':no_call},'kura_names':{'filename':no_call},
            'parametrics':{'classify':no_call,'apply_changes':lambda config,changes:{**config,**changes}},
            'gui_protocol':{'unpack':unpack},'usage_ledger':{'record_usage':mock.Mock(),'ensure_schema':lambda db:None},
            'studio_form':{'take_submission':no_call}}
        modules={}
        for name,attrs in dependencies.items():
            module=types.ModuleType(name)
            for key,value in attrs.items(): setattr(module,key,value)
            modules[name]=module
        self.enterContext(mock.patch.dict(sys.modules,modules))
        # Import a fresh watcher even when the project runs tests via unittest discovery.
        for name in ('kura_watcher','sheets_bridge'): sys.modules.pop(name,None)
        self.worker=importlib.import_module('kura_watcher')
        self.bridge=importlib.import_module('sheets_bridge')
        self.worker.BASE=self.worker.HERE=self.folder
        self.worker.ensure_studio=lambda:None
        self.packets=[]
        def endpoint(route,body=None,**kwargs):
            if route=='/api/config': return {'features':{'explicit_duration':True}}
            if route!='/api/generate': raise AssertionError(route)
            self.packets.append(body)
            raise AtRenderBoundary()
        self.worker.call_api=endpoint
        self.rows=[]
        self.bridge.read_rows=lambda sheets:list(enumerate(self.rows,2))
        def batch_update(spreadsheetId,body):
            req=body['requests'][0]['findReplace']
            rg=req['range']
            changed=0
            for n,row in enumerate(self.rows,1):
                if not rg.get('startRowIndex',0)<=n<rg.get('endRowIndex',float('inf')): continue
                if row['Stato']==req['find']:
                    row['Stato']=req['replacement']
                    changed+=1
            result={'replies':[{'findReplace':{'occurrencesChanged':changed}}]}
            return mock.Mock(execute=lambda:result)
        self.sheets=mock.Mock()
        self.sheets.spreadsheets.return_value.batchUpdate=batch_update
        self.bridge.sync_status=lambda *args:None
        self.bridge.publish_by_uuid=mock.Mock(return_value=True)
        self.open_db()
        script=self.folder/'kura_prompt.py'
        script.write_text(STUB_PREPARER,encoding='utf-8')

    def open_db(self):
        self.db=self.worker.open_db()
        self.addCleanup(self.db.close)
        queue.ensure_schema(self.db)
        self.bridge.ensure_publications(self.db)

    def request(self,mode,rev,parent='',**inputs):
        _,_,meta,catalog=rev
        rid=str(uuid.uuid4())
        row={**inputs, 'ID richiesta':rid,'Scena':'Spiaggia','Versione di partenza':parent,'Stato':sets.queued(rid),
             sets.COLUMN:json.dumps(dict(meta,mode=mode),ensure_ascii=False)}
        self.rows.append(dict(row))
        get_revision=mock.Mock(return_value=[catalog])
        self.assertEqual(queue.accept_rows(self.db,[row],get_revision),[rid])
        self.assertEqual(get_revision.call_count,int(mode!='inherited'))
        return rid,row

    def run_request(self,rid):
        self.bridge.execute_request(self.db,self.sheets,None,self.worker,rid)

    def simulate_completed_parent(self,rid):
        # Only seed historical effective config for the following revision. No render or upload occurs.
        config=dict(width=640,height=960,steps=4,seed=7,duration_seconds=5,
                    advanced=dict.fromkeys(('reference_image','style_lora','tao_lora','sampler','shift_video','shift_audio','keep_percent')))
        with self.db:
            self.db.execute("UPDATE jobs SET state='done',seed=7,config_json=? WHERE tab_id=?",(json.dumps(config),'sheet:'+rid))
            self.db.execute("UPDATE sheet_requests SET state='done' WHERE request_id=?",(rid,))

    def sent(self):
        path=self.folder/'outgoing.jsonl'
        return [json.loads(line) for line in path.read_text(encoding='utf-8').splitlines()] if path.exists() else []

    def test_creative_snapshot_restart_style_and_change_of_set(self):
        a,b=revision(1),revision(2,style_only=True)
        rid,row=self.request('creative',a,SRT=CUES)
        self.db.close()
        self.open_db()
        self.assertEqual(queue.accept_rows(self.db,[row],mock.Mock(side_effect=AssertionError('duplicate catalog lookup'))),[])
        self.assertEqual(sets.read_snapshot(self.db,rid).raw,a[1])
        with self.assertRaises(AtRenderBoundary): self.run_request(rid)
        sent=self.sent()
        self.assertEqual(len(sent),1)
        self.assertTrue(sent[0]['instructions'].startswith(a[0]['creativeText']))
        self.assertIn(CUES,sent[0]['input'])
        self.assertNotIn(a[0]['styleText'],sent[0]['input'])
        self.assertEqual(self.packets[0]['prompt'],SCENE.replace('\nEVENT','\n\n'+a[0]['styleText']+'\n\nEVENT'))
        self.assertEqual(self.db.execute('SELECT creative_text,style_text,scene_prompt,rendered_prompt FROM kura_request_instructions_v1 WHERE request_id=?',(rid,)).fetchone(),
                         (a[0]['creativeText'],a[0]['styleText'],SCENE,self.packets[0]['prompt']))
        self.run_request(rid)
        self.assertEqual(len(self.sent()),1)
        self.simulate_completed_parent(rid)
        child,_=self.request('creative',b,parent=rid)
        with self.assertRaises(AtRenderBoundary): self.run_request(child)
        self.assertTrue(self.sent()[-1]['instructions'].startswith(b[0]['creativeText']))
        self.assertIn(CUES,self.sent()[-1]['input'])
        self.assertIn(SCENE,self.sent()[-1]['input'])
        self.assertNotIn(a[0]['styleText'],self.packets[-1]['prompt'])
        blocked,_=self.request('creative',revision(3,'omni'),Brief='Una scena')
        self.run_request(blocked)
        self.assertIn('ISTRUZIONI_OMNI',self.bridge.publish_by_uuid.call_args.args[-1])
        (self.folder/'kura_prompt.py').write_text('pass')
        blocked,_=self.request('creative',a,Brief='Una scena')
        self.run_request(blocked)
        self.assertIn('ISTRUZIONI_PREPARATORE',self.bridge.publish_by_uuid.call_args.args[-1])
        stale=dict(row)
        for status in (sets.QUEUED,sets.queued(str(uuid.uuid4())),'Da elaborare'):
            stale['ID richiesta']=str(uuid.uuid4())
            stale['Stato']=status
            self.assertEqual(queue.accept_rows(self.db,[stale],mock.Mock(side_effect=AssertionError('invalid marker'))),[])
        withdrawn,_=self.request('creative',a,Brief='Già ritirata')
        # Withdrawal occurs after the worker read but before its conditional write.
        real_batch=self.sheets.spreadsheets.return_value.batchUpdate
        def racing_withdrawal(**kwargs):
            self.rows[-1]['Stato']='Ritirata'
            return real_batch(**kwargs)
        self.sheets.spreadsheets.return_value.batchUpdate=racing_withdrawal
        self.run_request(withdrawn)
        self.assertEqual(self.rows[-1]['Stato'],'Ritirata')
        self.assertEqual(self.db.execute('SELECT state FROM sheet_requests WHERE request_id=?',(withdrawn,)).fetchone()[0],'withdrawn')
        self.sheets.spreadsheets.return_value.batchUpdate=real_batch
        held,_=self.request('creative',a,Brief='Riavvio dopo il claim')
        self.rows[-1]['Stato']='In lavorazione · '+held
        self.rows.reverse()
        self.assertEqual(self.bridge.claim_selected_queue(self.sheets,held),'claimed')
        # Two extra planning attempts returned the wrong format for the Omni job;
        # neither was sent to the renderer.
        self.assertEqual((len(self.sent()),len(self.packets)),(4,2))

    def test_ready_verbatim_parametric_native_and_bad_digest(self):
        rev=revision(1,'omni')
        ready=' \n'+SCENE+'   \r\n'
        (self.folder/'kura_prompt.py').write_text('pass')
        rid,_=self.request('provided',rev,**{'Prompt già pronto':ready})
        with self.assertRaises(AtRenderBoundary): self.run_request(rid)
        self.assertEqual(self.packets[-1]['prompt'],ready)
        self.simulate_completed_parent(rid)
        child,_=self.request('inherited',rev,parent=rid,Seed='42')
        with self.assertRaises(AtRenderBoundary): self.run_request(child)
        self.assertEqual(self.packets[-1]['prompt'],ready)
        self.assertEqual(self.packets[-1]['seed'],42)
        self.assertEqual(sets.read_snapshot(self.db,child).raw,rev[1])
        self.assertEqual(self.db.execute('SELECT prompt FROM jobs WHERE tab_id=?',('sheet:'+child,)).fetchone()[0],ready)
        native,_=self.request('provided',rev,**{'Prompt già pronto':'SUBJECT_DEFINITIONS\nGiulia al mare'})
        self.run_request(native)
        self.assertIn('ISTRUZIONI_OMNI',self.bridge.publish_by_uuid.call_args.args[-1])
        broken=list(rev[3])
        broken[3]='0'*64
        with self.assertRaisesRegex(sets.InstructionError,'ISTRUZIONI_SNAPSHOT'):
            self.request('creative',(rev[0],rev[1],rev[2],broken),Brief='Ciao')
        self.assertEqual((self.sent(),len(self.packets)),([],2))

    def test_candidate_watcher_invokes_real_adapted_preparer_with_fake_transport(self):
        source=Path(__file__).parent.resolve()
        shutil.copyfile(source/'kura_prompt.py',self.folder/'kura_prompt.py')
        (self.folder/'chatgpt_models.py').write_text("def get_access_token(): return 'offline-fake-token'\n",encoding='utf-8')
        (self.folder/'requests.py').write_text('''
import json
from pathlib import Path
class Response:
    ok=True
    def __enter__(self): return self
    def __exit__(self,*args): return False
    def iter_lines(self,decode_unicode=True):
        response={'type':'response.completed','response':{'output':[{'content':[{'type':'output_text','text':json.dumps({'prompt':%r})}]}],'model':'simulated'}}
        yield 'data: '+json.dumps(response)
        yield 'data: [DONE]'
def post(url,**kwargs):
    payload=kwargs['json']
    with (Path(__file__).parent/'outgoing.jsonl').open('a',encoding='utf-8') as f: f.write(json.dumps(payload)+'\\n')
    return Response()
''' % SCENE,encoding='utf-8')
        chosen=revision(1)
        rid,_=self.request('creative',chosen,SRT=CUES)
        with self.assertRaises(AtRenderBoundary): self.run_request(rid)
        sent=self.sent()
        self.assertEqual(len(sent),1)
        self.assertTrue(sent[0]['instructions'].startswith(chosen[0]['creativeText']))
        self.assertEqual(sent[0]['model'],'gpt-5.6-luna')
        self.assertEqual(sent[0]['reasoning'],{'effort':'low'})
        self.assertIn(CUES,sent[0]['input'][0]['content'])
        self.assertEqual(self.packets[0]['prompt'],SCENE.replace('\nEVENT','\n\n'+chosen[0]['styleText']+'\n\nEVENT'))

    def test_duration_from_gui_reaches_creative_planner_and_render(self):
        chosen=revision(1)
        rid,_=self.request('creative',chosen,Brief='Scena',**{'Durata (s)':'15'})
        expected='GLOBAL\nA scene lasting 15 seconds.\nEVENT 0-15 | Action.'
        with mock.patch.object(self.worker,'run_prompt',return_value=(expected,None,None,'fixture')) as planner:
            with self.assertRaises(AtRenderBoundary): self.run_request(rid)
        self.assertIn('15',planner.call_args.args[0])
        self.assertIn('durata',planner.call_args.args[0].lower())
        self.assertEqual(self.packets[-1]['duration_seconds'],15)

    def test_creative_prompt_with_wrong_duration_does_not_render(self):
        chosen=revision(1)
        rid,_=self.request('creative',chosen,Brief='Scena',**{'Durata (s)':'15'})
        with mock.patch.object(self.worker,'run_prompt',return_value=(SCENE,None,None,'fixture')):
            try: self.run_request(rid)
            except AtRenderBoundary: pass
        self.assertEqual(self.packets,[])
        self.assertEqual(self.db.execute('SELECT state FROM sheet_requests WHERE request_id=?',(rid,)).fetchone()[0],'needs_review')

    def test_srt_narration_is_stopped_before_render(self):
        chosen=revision(1)
        rid,_=self.request('creative',chosen,Brief='Giulia cammina.',SRT=CUES)
        self.worker.parse_srt=lambda text: ([{'start_ms':0,'end_ms':5000,'text':'Arrivo alla spiaggia'}]
                                           if '00:00:00,000' in text else [])
        bad=('GLOBAL\nAudio: gentle footsteps and the spoken Italian narration matching the subtitles.\n'
             'EVENT 0-5 | Giulia walks.')
        with mock.patch.object(self.worker,'run_prompt',return_value=(bad,None,None,'fixture')):
            try: self.run_request(rid)
            except AtRenderBoundary: self.fail('La narrazione SRT ha raggiunto il render')
        self.assertEqual(self.packets,[])
        self.assertEqual(self.db.execute('SELECT state FROM sheet_requests WHERE request_id=?',(rid,)).fetchone()[0],'needs_review')
        self.assertIn('ISTRUZIONI_SRT',self.db.execute('SELECT error FROM jobs WHERE tab_id=?',('sheet:'+rid,)).fetchone()[0])

    def test_unsafe_planner_output_is_retried_once_and_usage_is_aggregated(self):
        chosen=revision(1)
        rid,_=self.request('creative',chosen,Brief='Giulia cammina.',SRT=CUES)
        self.worker.parse_srt=lambda text: ([{'start_ms':0,'end_ms':5000,'text':'Arrivo alla spiaggia'}]
                                           if '00:00:00,000' in text else [])
        bad='GLOBAL\nAdd voiceover narration.\nEVENT 0-5 | Giulia walks.'
        first={'input_tokens':100,'input_tokens_details':{'cached_tokens':10},'output_tokens':20,
               'output_tokens_details':{'reasoning_tokens':5},'total_tokens':120}
        second={'input_tokens':110,'input_tokens_details':{'cached_tokens':20},'output_tokens':30,
                'output_tokens_details':{'reasoning_tokens':7},'total_tokens':140}
        with mock.patch.object(self.worker,'run_prompt',side_effect=[(bad,first,1.5,'fixture'),(SCENE,second,2.0,'fixture')]) as run:
            with self.assertRaises(AtRenderBoundary): self.run_request(rid)
        self.assertEqual(run.call_count,2)
        self.assertEqual(len(self.packets),1)
        entries=[x.kwargs for x in self.worker.record_usage.call_args_list if x.kwargs.get('calls')==2]
        self.assertTrue(entries)
        usage=entries[-1]['usage']
        self.assertEqual((usage['input_tokens'],usage['input_tokens_details']['cached_tokens'],usage['output_tokens'],usage['output_tokens_details']['reasoning_tokens'],usage['total_tokens']),
                         (210,30,50,12,260))
        self.assertEqual(entries[-1]['latency'],3.5)

    def test_completed_but_malformed_planner_response_is_retried(self):
        chosen=revision(1)
        rid,_=self.request('creative',chosen,Brief='Giulia cammina.')
        err=RuntimeError('Risposta salvata, ma prompt Relay da correggere.')
        err.gpt_calls=1; err.saved_usage={'input_tokens':20,'output_tokens':10,'total_tokens':30}
        err.saved_latency=1.0; err.saved_model='fixture'; err.retryable_planning=True
        second={'input_tokens':30,'output_tokens':12,'total_tokens':42}
        with mock.patch.object(self.worker,'run_prompt',side_effect=[err,(SCENE,second,2.0,'fixture')]) as run:
            with self.assertRaises(AtRenderBoundary): self.run_request(rid)
        self.assertEqual(run.call_count,2)
        self.assertEqual(len(self.packets),1)
        entries=[x.kwargs for x in self.worker.record_usage.call_args_list if x.kwargs.get('calls')==2]
        self.assertEqual(entries[-1]['usage']['total_tokens'],72)
        self.assertEqual(entries[-1]['latency'],3.0)

    def test_incorrect_duration_gets_one_corrected_attempt_before_render(self):
        chosen=revision(1); rid,_=self.request('creative',chosen,Brief='Giulia cammina.',**{'Durata (s)':'15'})
        corrected='GLOBAL\nGiulia walks.\nEVENT 0-15 | She walks.'
        with mock.patch.object(self.worker,'run_prompt',side_effect=[(SCENE,None,None,'fixture'),(corrected,None,None,'fixture')]) as run:
            with self.assertRaises(AtRenderBoundary): self.run_request(rid)
        self.assertEqual(run.call_count,2)
        self.assertEqual(len(self.packets),1)
        self.assertEqual(self.packets[0]['duration_seconds'],15)

    def test_only_saved_completed_invalid_response_is_retryable(self):
        script=self.folder/'kura_prompt.py'
        script.write_text('''
import json,sys
from pathlib import Path
sys.stderr.write('GPT_REQUEST_ATTEMPTED')
(Path(__file__).parent/'prova_vulcano_prompt.json').write_text(json.dumps({'response':{'wrong':'shape'},'usage':{'total_tokens':11},'model':'fixture','seconds':1.0}))
print('Risposta salvata, ma prompt Relay da correggere.')
raise SystemExit(1)
''',encoding='utf-8')
        with self.assertRaises(RuntimeError) as caught: self.worker._run_prompt('brief',None)
        self.assertTrue(caught.exception.retryable_planning)
        self.assertEqual(caught.exception.gpt_calls,1)

    def test_failed_second_attempt_counts_calls_and_unknown_usage(self):
        chosen=revision(1); rid,_=self.request('creative',chosen,Brief='Giulia cammina.')
        first={'input_tokens':100,'output_tokens':20,'total_tokens':120}
        bad='GLOBAL\nAdd voiceover narration.\nEVENT 0-5 | Giulia walks.'
        err=RuntimeError('Errore di rete'); err.gpt_calls=1
        err.saved_usage=None; err.saved_latency=None; err.saved_model=None
        with mock.patch.object(self.worker,'run_prompt',side_effect=[(bad,first,1.0,'fixture'),err]) as run:
            self.run_request(rid)
        self.assertEqual(run.call_count,2)
        self.assertEqual(self.packets,[])
        entries=[x.kwargs for x in self.worker.record_usage.call_args_list if x.kwargs.get('calls')==2]
        self.assertIsNone(entries[-1]['usage']['total_tokens'])
        self.assertIsNone(entries[-1]['latency'])

    def test_uncertain_network_failure_is_not_retried(self):
        chosen=revision(1); rid,_=self.request('creative',chosen,Brief='Giulia cammina.')
        err=RuntimeError('Risposta di rete incerta'); err.gpt_calls=1
        err.saved_usage=None; err.saved_latency=None; err.saved_model=None
        with mock.patch.object(self.worker,'run_prompt',side_effect=err) as run:
            self.run_request(rid)
        self.assertEqual(run.call_count,1)
        self.assertEqual(self.packets,[])

    def test_srt_parametric_revision_preserves_prompt_without_another_planner_call(self):
        chosen=revision(1)
        self.worker.parse_srt=lambda text: ([{'start_ms':0,'end_ms':5000,'text':'Arrivo alla spiaggia'}]
                                           if '00:00:00,000' in text else [])
        parent,_=self.request('creative',chosen,Brief='Giulia cammina.',SRT=CUES)
        with self.assertRaises(AtRenderBoundary): self.run_request(parent)
        first_prompt=self.packets[-1]['prompt']
        self.assertEqual(len(self.sent()),1)
        self.simulate_completed_parent(parent)
        child,_=self.request('inherited',chosen,parent=parent,Seed='42')
        with self.assertRaises(AtRenderBoundary): self.run_request(child)
        self.assertEqual(self.packets[-1]['prompt'],first_prompt)
        self.assertEqual(self.packets[-1]['seed'],42)
        self.assertEqual(len(self.sent()),1)

    def test_window_scene_drops_subtitle_cue_from_render_but_preserves_original_snapshot(self):
        original=('GLOBAL KURA STYLE & RULES\nPaper-cut style, leaving the lower-middle area quiet for later subtitles.\n'
                  'AUDIO: NO MUSIC. NO DIALOGUE. NO SPOKEN WORDS. NO VOICEOVER. NO LIP SYNC. '
                  'Use the environmental sounds and SFX specified in the scene.')
        chosen=revision(1,style_text=original)
        rid,_=self.request('creative',chosen,Brief='Giulia apre una finestra.',SRT='')
        scene=('GLOBAL\nGiulia opens a window. No written text appears on any element.\n'
               'EVENT 0-5 | She looks upward.')
        with mock.patch.object(self.worker,'run_prompt',return_value=(scene,None,None,'fixture')):
            with self.assertRaises(AtRenderBoundary): self.run_request(rid)
        self.assertNotIn('subtitle',self.packets[-1]['prompt'].lower())
        self.assertNotIn('No written text',self.packets[-1]['prompt'])
        self.assertNotIn('NO DIALOGUE',self.packets[-1]['prompt'])
        self.assertIn('environmental sounds and SFX',self.packets[-1]['prompt'])
        saved=self.db.execute('SELECT style_text,rendered_prompt FROM kura_request_instructions_v1 WHERE request_id=?',(rid,)).fetchone()
        self.assertEqual(saved[0],original)
        self.assertEqual(saved[1],self.packets[-1]['prompt'])


if __name__=='__main__':
    unittest.main()

