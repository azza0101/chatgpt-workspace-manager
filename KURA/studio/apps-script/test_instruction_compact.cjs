'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const {webcrypto} = require('node:crypto');

test('il selettore mostra il set base e soltanto le alternative disponibili', async () => {
  const html = fs.readFileSync(path.join(__dirname, 'Studio.html'), 'utf8');
  const fields = new Map(), sent = [];
  const node = (tag, cls, text='') => ({
    tag, textContent:text, value:'', hidden:false, checked:false, classList:{toggle(){}}, children:[], options:[],
    addEventListener(){}, focus(){}, append(...items){this.children.push(...items);},
    replaceChildren(...items){this.children=items;this.options=items;}
  });
  const byId = id => { if (!fields.has(id)) fields.set(id,node('field')); return fields.get(id); };
  const base = {setId:'omni-kura-positivo',revisionId:'base@2',name:'KURA Base',version:2,format:'omni'};
  const old = {setId:'omni-originale',revisionId:'omni-originale@1',name:'OMNI originale',version:1,format:'omni'};
  const short = {setId:'omni-short',revisionId:'omni-short@1',name:'OMNI short',version:1,format:'omni'};
  const unused = {setId:'2d-paper-flat',revisionId:'2d-paper-flat@1',name:'2D Paper Flat',version:1,format:'relay'};
  const working = {setId:'stile-fisso-kura',revisionId:'stile-fisso-kura@1',name:'Stile fisso KURA',version:1,format:'relay'};
  const custom = {setId:'custom-style',revisionId:'custom-style@1',name:'Stile personale',version:1,format:'omni'};
  const rows = [old, short, unused, working, base, custom];
  const rpc = {withSuccessHandler(ok){return {withFailureHandler(){return {
    listInstructionSets(){ok(rows);}, submitStudio(data){sent.push(data);ok({id:data.id});}
  };}};}};
  const ui = vm.createContext({byId,element:node,document:{createElement:node},
    Option:function(text,value){return {text,value};}, google:{script:{run:rpc}},
    live:true,crypto:webcrypto,window:{confirm:()=>true},syncMode(){},revision:null,mode:'brief',activeView:'compose'});
  const run = text => vm.runInContext(text,ui);
  run(html.slice(html.indexOf('function makeId('),html.indexOf('function serverLoad(')));
  run(html.slice(html.indexOf('function serverSend('),html.indexOf('function setView(')));
  run('selectionAvailable=true');
  await run('refreshInstructionSets()');
  assert.equal(run('selectedSetId'),'base@2');
  const holder = byId('instructionRadios');
  assert.equal(holder.children.length,1);
  const menu = holder.children[0];
  assert.equal(menu.tag,'select');
  assert.equal(menu.value,'base@2');
  assert.equal(menu.options.find(x=>x.value==='base@2').text,'KURA Base');
  assert.deepEqual(menu.options.map(x=>x.value).sort(),['base@2','custom-style@1','stile-fisso-kura@1'].sort());
  menu.value='stile-fisso-kura@1';menu.onchange();
  await run('serverSend({id:"prova"})');
  assert.equal(sent.at(-1).instructionRevisionId,'stile-fisso-kura@1');

  // Real history snapshots include the revision ID, but may omit setId.
  ui.revision={instruction:{revisionId:old.revisionId,format:old.format,name:old.name,version:old.version}};byId('feedback').value='';
  run('selectedSetId="omni-originale@1"');
  const inherit=run('instructionSelection()');
  assert.equal(inherit.mode,'inherited');
  assert.equal(inherit.id,'omni-originale@1');
  byId('feedback').value='Cambia il colore';
  run('updateInstructionForm(true)');
  assert.equal(run('selectedSetId'),'base@2');
  assert.equal(run('instructionSelection().id'),'base@2');
});
