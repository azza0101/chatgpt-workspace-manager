'use strict';
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const test=require('node:test');
test('avviso per il proprietario e applicazione dello stile senza perdere la bozza',async()=>{
 const html=fs.readFileSync(path.join(__dirname,'Studio.html'),'utf8');
 assert.match(html,/id="styleUpdateControl"/);
 const start=html.indexOf('let kuraStyleSyncBusy='),end=html.indexOf('// End KURA style update',start);
 assert.ok(start>=0&&end>start,'funzioni aggiornamento stile mancanti');
 const fields=new Map();
 function byId(id){if(!fields.has(id))fields.set(id,{textContent:'',hidden:true,disabled:false,title:'',dataset:{},value:'bozza'});return fields.get(id);}
 let calls=[],refreshes=0,state='available';
 const ui=vm.createContext({live:true,byId,refreshInstructionSets:async()=>{refreshes++;},
  kuraUpdateCall:async(method,arg)=>{calls.push([method,arg]);if(method==='getKuraStyleSyncStatus')return {state,canRequest:true,fingerprint:'a'.repeat(64)};state='installed';return {version:3};}});
 vm.runInContext(html.slice(start,end),ui);
 await vm.runInContext('refreshKuraStyleSync()',ui);
 assert.equal(byId('styleUpdateControl').hidden,false);
 assert.equal(byId('styleUpdateButton').hidden,false);
 await byId('styleUpdateButton').onclick();
 assert.equal(calls.find(c=>c[0]==='applyKuraStyleSync')[1],'a'.repeat(64));
 assert.equal(refreshes,1);
 assert.equal(byId('brief').value,'bozza');
});
