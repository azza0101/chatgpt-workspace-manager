'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');

test('catalogo, selezione congelata, bozze, bypass e copia originale', async () => {
  const html = fs.readFileSync(path.join(__dirname,'Studio.html'),'utf8');
  assert.match(html,/prompt:!revision&&mode==='relay'\?byId\('prompt'\)\.value/);
  const fields = new Map(), calls = [], contents = new Map();
  const node = (tag, cls, text='') => ({
    tag, textContent:text, value:'', hidden:false, classList:{toggle(){}}, children:[], options:[],
    addEventListener(){}, focus(){}, append(...items){this.children.push(...items);},
    replaceChildren(...items){this.children=items;this.options=items;}
  });
  const byId = id => {
    if(!fields.has(id)) fields.set(id,node('field'));
    return fields.get(id);
  };
  const base = {name:'Stile fisso KURA',setId:'stile-fisso-kura',revisionId:'fixed-r1',version:1,
    format:'relay',locked:true,description:'Stile carta',creativeText:'Regole\r\nper il brief',styleText:'Carta'};
  const native = {...base,setId:'omni-originale',revisionId:'omni-r1',name:'OMNI originale',format:'omni'};
  const positive = {...native,setId:'omni-kura-positivo',revisionId:'positive-r1',name:'OMNI KURA',locked:false};
  let catalog = [base,native,positive], rejectSave=false, loseReply=false;
  const savedOperations=new Map();
  catalog.forEach(item=>contents.set(item.revisionId,item));
  const rpc = {withSuccessHandler(ok){return {withFailureHandler(fail){return {
    listInstructionSets(){calls.push(['list']);ok(catalog);},
    getInstructionSet(id){calls.push(['get',id]);ok(contents.get(id));},
    submitStudio(data){calls.push(['submit',data]);ok({id:data.id});},
    saveInstructionSet(data){
      calls.push(['save',data]);
      if (rejectSave) {fail(new Error('La revisione è cambiata.'));return;}
      if (savedOperations.has(data.operationId)) {ok(savedOperations.get(data.operationId));return;}
      const saved={...data,setId:'copia',revisionId:'copy-r1',version:1,locked:false};
      catalog=[...catalog,saved];contents.set(saved.revisionId,saved);savedOperations.set(data.operationId,saved);
      if(loseReply){loseReply=false;fail(new Error('Risposta persa'));return;}
      ok(saved);
    }
  };}};}};
  const ui=vm.createContext({byId,element:node,document:{createElement:node},
    Option:function(text,value){return {text,value};}, google:{script:{run:rpc}},
    live:true,crypto:webcrypto,window:{confirm:()=>true}, syncMode(){},revision:null,mode:'brief',activeView:'compose'
  });
  const run = src => vm.runInContext(src,ui);
  run(html.slice(html.indexOf('function makeId('),html.indexOf('function serverLoad(')));
  run(html.slice(html.indexOf('function serverSend('),html.indexOf('function setView(')));
  run('selectionAvailable=true');
  await run('refreshInstructionSets()');
  assert.equal(run('selectedSetId'),'positive-r1');
  const chooser=byId('instructionRadios').children[0];
  assert.equal(chooser.tag,'select');
  assert.equal(chooser.value,'positive-r1');
  assert.deepEqual(chooser.options.map(option=>option.value),['fixed-r1','positive-r1']);
  await run('serverSend({id:"a"})');
  assert.equal(calls.at(-1)[1].instructionRevisionId,'positive-r1');
  assert.equal(calls.at(-1)[1].instructionMode,'creative');

  run('mode="relay"');await run('serverSend({id:"b",prompt:"GLOBAL\\nEVENT intero"})');
  assert.equal(calls.at(-1)[1].instructionMode,'provided');
  assert.equal(calls.at(-1)[1].prompt,'GLOBAL\nEVENT intero');
  run('selectedSetId="positive-r1"');
  await run('serverSend({id:"traced-native",prompt:"GLOBAL\\nEVENT intero"})');
  assert.equal(calls.at(-1)[1].instructionRevisionId,'positive-r1');
  run('mode="brief"');
  await run('serverSend({id:"native-creative"})');
  assert.equal(calls.at(-1)[1].instructionRevisionId,'positive-r1');

  ui.revision={instruction:{...base,revisionId:'fixed-old',version:0}};
  byId('feedback').value='';run('selectedSetId="omni-r1"');
  await run('serverSend({id:"c",seed:"8"})');assert.equal(calls.at(-1)[1].instructionMode,'inherited');
  assert.equal(calls.at(-1)[1].instructionRevisionId,'fixed-old');
  byId('regenerateWithSet').checked=true;run('selectedSetId="fixed-r1"');
  await run('serverSend({id:"c-replan",feedback:""})');
  assert.equal(calls.at(-1)[1].instructionMode,'creative');
  assert.equal(calls.at(-1)[1].instructionRevisionId,'fixed-r1');
  byId('regenerateWithSet').checked=false;
  byId('feedback').value='Cambia spiaggia';run('selectedSetId="fixed-old";updateInstructionForm(true)');
  await run('serverSend({id:"d"})');assert.equal(calls.at(-1)[1].instructionMode,'creative');
  assert.equal(calls.at(-1)[1].instructionRevisionId,'fixed-old');
  ui.revision={};byId('feedback').value='';await run('serverSend({id:"e"})');
  assert.equal(calls.at(-1)[1].instructionRevisionId,'');

  await run('openSetRevision("fixed-r1")');assert.equal(byId('setCreative').readOnly,true);
  assert.equal(byId('saveSet').hidden,true);byId('duplicateSet').onclick();
  assert.equal(byId('setCreative').readOnly,false);byId('setCreative').value='Regole\nper il brief';
  const save=()=>byId('setForm').onsubmit({preventDefault(){}});
  const saves=()=>calls.filter(call=>call[0]==='save').map(call=>call[1]);
  loseReply=true;await save();
  assert.match(byId('setNotice').textContent,/Risposta persa/);
  await save();
  const copied=calls.find(call=>call[0]==='save')[1];
  assert.match(copied.operationId,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.equal(saves()[1].operationId,copied.operationId);assert.equal(savedOperations.size,1);
  assert.equal(copied.duplicateOf,'fixed-r1');assert.equal(copied.creativeText,'Regole\r\nper il brief');
  assert.equal(copied.setId,undefined);assert.equal(byId('setStyle').value,'Carta');
  byId('setCreative').value='Bozza in conflitto';rejectSave=true;
  await byId('setForm').onsubmit({preventDefault(){}});
  assert.equal(calls.at(-1)[1].baseRevisionId,'copy-r1');
  assert.equal(byId('setCreative').value,'Bozza in conflitto');assert.match(byId('setNotice').textContent,/cambiata/);
  const firstEdit=saves().at(-1).operationId;
  assert.notEqual(firstEdit,copied.operationId);
  await save();assert.equal(saves().at(-1).operationId,firstEdit);
  byId('setCreative').value='Testo cambiato';await save();assert.notEqual(saves().at(-1).operationId,firstEdit);

  const newSet=()=>{byId('newSet').onclick();byId('setName').value='Set mensile';byId('setCreative').value='Testo';};
  rejectSave=false;newSet();await save();
  const created=saves().at(-1);assert.equal(created.setId,undefined);assert.equal(created.duplicateOf,undefined);
  newSet();await save();assert.notEqual(saves().at(-1).operationId,created.operationId);
});

test('SRT senza brief avvia la creatività, il prompt pronto richiede il testo Relay', async ()=>{
  const html=fs.readFileSync(path.join(__dirname,'Studio.html'),'utf8');
  assert.doesNotMatch(html,/<textarea[^>]*id="brief"[^>]*\brequired\b/);
  const fields={scene:'Scena',brief:'  ',srt:'1\n00:00:00,000 --> 00:00:02,000\nUna mela.'};
  const form={},sent=[],messages=[];
  const ui=vm.createContext({
    byId:key=>key==='jobForm'?form:{value:fields[key]||''},
    ready:true,sending:false,requestId:'',revision:null,mode:'brief',activeView:'compose',loading:null,receipt:null,
    makeId:()=>webcrypto.randomUUID(),serverSend:async data=>{sent.push(data);return {id:data.id};},
    message:text=>messages.push(text),syncMode(){},renderLists(){},resetForm(){},renderQueueFeedback(){},refresh:async()=>{}
  });
  vm.runInContext(html.slice(html.indexOf("byId('jobForm').onsubmit="),html.indexOf('renderLists();refresh();')),ui);
  const submit=()=>form.onsubmit({preventDefault(){}});
  await submit();assert.equal(sent.length,1);assert.equal(sent[0].srt,fields.srt);assert.equal(sent[0].brief,'');
  fields.srt='  ';await submit();assert.equal(sent.length,1);assert.match(messages.at(-1),/SRT/);
  fields.srt='Sottotitoli';ui.mode='relay';await submit();assert.equal(sent.length,1);assert.match(messages.at(-1),/Relay/);
});

test('ogni nuova scena usa OMNI e una revisione conserva il set OMNI della versione scelta',()=>{
  const html=fs.readFileSync(path.join(__dirname,'Studio.html'),'utf8');
  const fields=new Map();
  const byId=id=>{
    if(!fields.has(id)) fields.set(id,{value:'',open:false,querySelector:()=>null,focus(){},reset(){}});
    return fields.get(id);
  };
  const ui=vm.createContext({byId,revision:null,requestId:'',mode:'brief',selectedSetId:'',durationIsManual:false,
    sending:false,instructionSets:[{setId:'stile-fisso-kura',format:'relay',revisionId:'r1'},
      {setId:'omni-kura-positivo',format:'omni',revisionId:'o1'}],
    updateReferenceValidity(){},updateRelayPresetMenu(){},updateEstimate(){},updateSeedControls(){},
    updateInstructionForm(){},syncMode(){},setView(){},message(){},setRevisionDuration(){}});
  vm.runInContext(html.slice(html.indexOf('function resetForm('),html.indexOf('function element(')),ui);
  vm.runInContext('resetForm()',ui);
  assert.equal(ui.selectedSetId,'o1');
  ui.job={scene:'Lisbona',versionId:'v1',duration:'5',format:'9:16',instruction:{format:'omni',revisionId:'o1'}};
  vm.runInContext('editRevision(job)',ui);
  assert.equal(ui.selectedSetId,'o1');
});
