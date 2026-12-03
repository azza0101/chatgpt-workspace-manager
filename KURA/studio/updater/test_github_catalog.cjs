'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { evaluateInstructionSync, instructionFingerprint, syncGithubInstructionCatalog } = require('./github-status.cjs');
const setId = 'omni-kura-positivo';
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
function row(version, creative, style) {
  const record={schema:1,setId,revisionId:setId+'@'+version,version,format:'omni',
    name:'KURA Base',creativeText:creative,styleText:style,locked:false};
  const raw=Buffer.from(JSON.stringify(record));
  return [record.revisionId,setId,String(version),sha(raw),'~'+raw.toString('base64')];
}
const rows = item => [['ID revisione','ID set','Versione','SHA-256','Dati 1'],item];
const commit = 'a'.repeat(40);
const current = row(2,'Istruzioni attuali','GLOBAL KURA STYLE & RULES\nStile attuale');
const newer = {creativeText:'Istruzioni attuali',styleText:'GLOBAL KURA STYLE & RULES\nNuovo stile',commit};
test('inizializza senza creare un aggiornamento quando il catalogo coincide',()=>{
  const result=evaluateInstructionSync({rows:rows(current),candidate:{creativeText:'Istruzioni attuali',styleText:'GLOBAL KURA STYLE & RULES\nStile attuale',commit}});
  assert.equal(result.state,'idle');
  assert.equal(result.baseline.hash,instructionFingerprint('Istruzioni attuali','GLOBAL KURA STYLE & RULES\nStile attuale'));
});
test('un commit che cambia lo stile produce una richiesta versionata',()=>{
  const baseline={revisionId:setId+'@2',hash:instructionFingerprint('Istruzioni attuali','GLOBAL KURA STYLE & RULES\nStile attuale')};
  const result=evaluateInstructionSync({rows:rows(current),candidate:newer,baseline});
  assert.equal(result.state,'available');
  assert.equal(result.payload.baseRevisionId,setId+'@2');
  assert.equal(result.payload.baseHash,current[3]);
  assert.equal(result.payload.styleText,newer.styleText);
});
test('una modifica locale non viene sovrascritta dalle modifiche GitHub',()=>{
  const baseline={revisionId:setId+'@2',hash:instructionFingerprint('Istruzioni attuali','GLOBAL KURA STYLE & RULES\nStile attuale')};
  const changed=row(3,'Modifica locale','GLOBAL KURA STYLE & RULES\nStile locale');
  const result=evaluateInstructionSync({rows:rows(changed),candidate:newer,baseline});
  assert.equal(result.state,'conflict');
  assert.equal(result.payload,null);
});
test('un aggiornamento applicato viene riconosciuto e può precedere un altro',()=>{
  const baseline={revisionId:setId+'@2',hash:instructionFingerprint('Istruzioni attuali','GLOBAL KURA STYLE & RULES\nStile attuale')};
  const applied=row(3,newer.creativeText,newer.styleText);
  const pendingHash=instructionFingerprint(newer.creativeText,newer.styleText);
  const later={...newer,styleText:'GLOBAL KURA STYLE & RULES\nTerzo stile',commit:'b'.repeat(40)};
  const result=evaluateInstructionSync({rows:rows(applied),candidate:later,baseline,pendingHash});
  assert.equal(result.state,'available');
  assert.equal(result.baseline.revisionId,setId+'@3');
  assert.equal(result.payload.baseRevisionId,setId+'@3');
});
test('dati corrotti e candidati vuoti sono respinti',()=>{
  const corrupt=[...current];corrupt[3]='f'.repeat(64);
  assert.throws(()=>evaluateInstructionSync({rows:rows(corrupt),candidate:newer}),/impronta/i);
  assert.throws(()=>evaluateInstructionSync({rows:rows(current),candidate:{...newer,styleText:''}}),/stile/i);
});

test('il controllo a cinque minuti pubblica la proposta ma non cambia il catalogo',async()=>{
 const state={},writes=[];
 let sourceStyle='GLOBAL KURA STYLE & RULES\nStile attuale';
 const registry=[['sync_stato','sync_impronta','sync_base','sync_base_sha','sync_dati','sync_commit','sync_controllo_ms','sync_nota']];
 const io={state,save:()=>{},now:()=>12345,read:async range=>range.includes('K1:R2')?registry:rows(current),
  write:async(range,values)=>writes.push({range,values}),
  git:(action,arg)=>action==='rev-parse'?commit:arg.endsWith('GLOBAL-stile.txt')?sourceStyle:'Istruzioni attuali'};
 await syncGithubInstructionCatalog(io);
 assert.equal(state.instructionSync.baseline.revisionId,setId+'@2');
 assert.equal(writes.at(-1).values[0][0],'idle');
 sourceStyle='GLOBAL KURA STYLE & RULES\nNuovo stile';
 await syncGithubInstructionCatalog(io);
 const line=writes.at(-1).values[0];
 assert.equal(line[0],'available');
 assert.equal(line[2],setId+'@2');
 assert.equal(JSON.parse(Buffer.from(line[4].slice(1),'base64').toString('utf8')).styleText,sourceStyle);
 assert.equal(state.instructionSync.pendingHash,line[1]);
 assert.equal(writes.every(x=>x.range.includes('Aggiornamenti')),true);
});
test('un registro mancante non viene scritto',async()=>{
 let written=false;
 await assert.rejects(syncGithubInstructionCatalog({state:{},read:async()=>[],write:async()=>{written=true;},git:()=>commit,save(){},now:()=>1}),/registro/i);
 assert.equal(written,false);
});test('una modifica fatta solo nell’app non appare come proposta GitHub',()=>{
 const baseline={revisionId:setId+'@2',hash:instructionFingerprint('Istruzioni attuali','GLOBAL KURA STYLE & RULES\nStile attuale')};
 const changed=row(3,'Modifica locale','GLOBAL KURA STYLE & RULES\nStile locale');
 const sameGithub={creativeText:'Istruzioni attuali',styleText:'GLOBAL KURA STYLE & RULES\nStile attuale',commit};
 const result=evaluateInstructionSync({rows:rows(changed),candidate:sameGithub,baseline});
 assert.equal(result.state,'idle');
 assert.equal(result.baseline.hash,baseline.hash);
});
