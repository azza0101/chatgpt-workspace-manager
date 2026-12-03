'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

class Sheet {
  constructor() { this.rows = []; }
  getLastRow() { return this.rows.length; }
  getLastColumn() { return Math.max(0,...this.rows.map(row=>row.length)); }
  getMaxColumns() { return 26; }
  getMaxRows() { return 1000; }
  getRange(r,c,h=1,w=1) {
    return {
      getDisplayValues: () => Array.from({length:h}, (_,i) =>
        Array.from({length:w}, (_,j) => String(this.rows[r+i-1]?.[c+j-1] ?? ''))),
      setValues: rows => rows.forEach((row,i) => row.forEach((value,j) => {
        (this.rows[r+i-1] ||= [])[c+j-1] = value;
      }))
    };
  }
}
function runtime(tabs) {
  const book = {getSheetByName:n=>tabs[n],insertSheet:n=>tabs[n]=new Sheet()};
  const queue = tabs.Richieste;
  const app = vm.createContext({
    kuraSheetForUser_:()=>queue,
    withKuraQueue_:func=>func({sheet:queue}),
    Utilities: {
      Charset: {UTF_8:'utf8'}, DigestAlgorithm:{SHA_256:'sha256'},
      getUuid:()=>crypto.randomUUID(),
      newBlob: value=>({getBytes:()=>Buffer.from(value),getDataAsString:()=>Buffer.from(value).toString('utf8')}),
      computeDigest:(alg,value)=>Array.from(crypto.createHash(alg).update(Buffer.from(value)).digest()),
      base64Encode:value=>Buffer.from(value).toString('base64'),
      base64Decode:value=>Buffer.from(value,'base64')
    },
    SpreadsheetApp: {flush(){}}
  });
  queue.getParent=()=>book;
  for(const name of ['IstruzioniOriginali.gs','Istruzioni.gs'])
    vm.runInContext(fs.readFileSync(path.join(__dirname,name),'utf8'),app);
  return app;
}
test('preset OMNI positivo predefinito e selezionabile conserva il catalogo esistente',()=>{
  const tabs={Richieste:new Sheet()};
  tabs.Richieste.rows=[['ID richiesta','Stop render']];
  const app=runtime(tabs);
  app.inizializzaIstruzioni_();
  const set=app.getInstructionSet('omni-kura-positivo@1');
  assert.equal(set.format,'omni');
  assert.match(set.styleText,/GLOBAL KURA STYLE & RULES/);
  assert.match(set.creativeText,/KURA VIAGGI/);
  assert.equal(app.kuraSelectionForJob_(tabs.Richieste,{mode:'creative',revisionId:set.revisionId},null,null).format,'omni');
  assert.equal(app.getInstructionSet('omni-originale@1').locked,true);
});
test('migrazione idempotente del catalogo esistente senza sostituire le versioni',()=>{
  const tabs={Richieste:new Sheet()};
  tabs.Richieste.rows=[['ID richiesta','Stop render']];
  const app=runtime(tabs);
  app.inizializzaIstruzioni_();
  const before=app.exportInstructionSet('omni-originale@1');
  tabs.Istruzioni.rows=tabs.Istruzioni.rows.filter(row=>row[0]!=='omni-kura-positivo@1');
  assert.ok(app.listInstructionSets().some(set=>set.revisionId==='omni-kura-positivo@1'));
  const length=tabs.Istruzioni.rows.length;
  app.listInstructionSets();
  assert.equal(tabs.Istruzioni.rows.length,length);
  assert.equal(app.exportInstructionSet('omni-originale@1'),before);
});
test('Archivio locale, duplicazione, scritture concorrenti, snapshot e riavvio',()=>{
  const tabs={Richieste:new Sheet()};
  tabs.Richieste.rows=[['ID richiesta','Stop render']];
  let app=runtime(tabs);
  app.inizializzaIstruzioni_(); app.inizializzaIstruzioni_();
  assert.equal(app.listInstructionSets().length,7);
  for (const id of ['2d-paper-flat@1','2d-paper-cutout@1','2d-paper-handmade@1'])
    assert.ok(app.getInstructionSet(id));
  const original=app.getInstructionSet('omni-originale@1');
  assert.equal(JSON.parse(app.exportInstructionSet(original.revisionId)).sourceFiles.length,6);
  assert(original.creativeText.length>33000);
  const opts={operationId:crypto.randomUUID(),name:'KURA breve',description:'Prova',format:'relay',creativeText:'Azione\ncon accento è\r\n',styleText:'Ritagli di carta.  '};
  const saved=app.saveInstructionSet({...opts,duplicateOf:original.revisionId});
  assert.equal(app.saveInstructionSet({...opts,duplicateOf:original.revisionId}).revisionId,saved.revisionId);
  assert.throws(()=>app.saveInstructionSet({...opts,name:"Modificato",duplicateOf:original.revisionId}),/aggiorna/i);
  assert.throws(()=>app.saveInstructionSet({...opts,setId:original.setId,baseRevisionId:original.revisionId}));
  const selected=app.kuraSelectionForJob_(tabs.Richieste,{mode:'creative',revisionId:saved.revisionId},null,null);
  const change={...opts,operationId:crypto.randomUUID(),name:'Nuovo nome',creativeText:'Nuovo',setId:saved.setId,baseRevisionId:saved.revisionId};
  const edited=app.saveInstructionSet(change);
  assert.equal(app.saveInstructionSet(change).revisionId,edited.revisionId);
  assert.equal(edited.version,2);
  assert.throws(()=>app.saveInstructionSet({...opts,setId:saved.setId,baseRevisionId:saved.revisionId}),/aggiorna/i);
  app=runtime(tabs);
  const exported=app.exportInstructionSet(selected.revisionId);
  assert.equal(JSON.parse(exported).creativeText,opts.creativeText);
  assert.equal(JSON.parse(exported).styleText,opts.styleText);
  assert.equal(crypto.createHash('sha256').update(exported).digest('hex'),selected.sha256);
  assert.equal(app.listInstructionSets().length,8);
  assert.equal(app.kuraSelectionForJob_(tabs.Richieste,{mode:'creative',revisionId:original.revisionId},null,null).format,'omni');
  const inherited=app.kuraSelectionForJob_(tabs.Richieste,{mode:'inherited',revisionId:null},JSON.stringify(selected),true);
  assert.equal(inherited.sha256,selected.sha256);
  assert.equal(inherited.mode,'inherited');
  assert.throws(()=>app.kuraSelectionForJob_(tabs.Richieste,{mode:'inherited',revisionId:edited.revisionId},JSON.stringify(selected),true));
  const legacy=app.kuraSelectionForJob_(tabs.Richieste,{mode:'inherited',revisionId:null},'',true);
  assert.equal(legacy.revisionId,null);
  assert.equal(tabs.Richieste.rows.length,1);
});
