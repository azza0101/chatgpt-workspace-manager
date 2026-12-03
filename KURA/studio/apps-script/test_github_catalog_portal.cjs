'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const headers=['sync_stato','sync_impronta','sync_base','sync_base_sha','sync_dati','sync_commit','sync_controllo_ms','sync_nota'];
class Sheet {
 constructor(){this.rows=[];}
 getLastRow(){return this.rows.length;}
 getLastColumn(){return Math.max(26,...this.rows.map(r=>r.length));}
 getMaxColumns(){return 26;}
 getMaxRows(){return 1000;}
 getRange(r,c,h=1,w=1){return {
  getDisplayValues:()=>Array.from({length:h},(_,i)=>Array.from({length:w},(_,j)=>String(this.rows[r+i-1]?.[c+j-1]??''))),
  canEdit:()=>true,
  setValues:rows=>rows.forEach((row,i)=>row.forEach((v,j)=>{(this.rows[r+i-1]||=[])[c+j-1]=v;}))
 }}
}
function setup(){
 const tabs={Richieste:new Sheet(),Aggiornamenti:new Sheet()};
 const book={getSheetByName:n=>tabs[n],insertSheet:n=>tabs[n]=new Sheet()};
 const q=tabs.Richieste;q.rows=[['ID richiesta','Stop render']];q.getParent=()=>book;
 const app=vm.createContext({
  KURA_UPDATE_CHANNEL_:'owner', kuraSheetForUser_:()=>q,withKuraQueue_:fn=>fn({sheet:q}),
  Utilities:{Charset:{UTF_8:'utf8'},DigestAlgorithm:{SHA_256:'sha256'},getUuid:()=>crypto.randomUUID(),
   newBlob:value=>({getBytes:()=>Buffer.from(value),getDataAsString:()=>Buffer.from(value).toString('utf8')}),
   computeDigest:(alg,value)=>Array.from(crypto.createHash(alg).update(Buffer.from(value)).digest()),
   base64Encode:value=>Buffer.from(value).toString('base64'),base64Decode:value=>Buffer.from(value,'base64')},
  SpreadsheetApp:{flush(){}}
 });
 for(const n of ['IstruzioniOriginali.gs','Istruzioni.gs'])vm.runInContext(fs.readFileSync(path.join(__dirname,n),'utf8'),app);
 app.inizializzaIstruzioni_(false);
 const base=app.getInstructionSet('omni-kura-positivo@1');
 const raw=app.exportInstructionSet(base.revisionId);
 const baseHash=crypto.createHash('sha256').update(raw).digest('hex');
 const creativeText='Azioni corrette.',styleText='GLOBAL KURA STYLE & RULES\nStile nuovo';
 const fingerprint=crypto.createHash('sha256').update(JSON.stringify([creativeText,styleText])).digest('hex');
 const candidate={schema:1,setId:base.setId,baseRevisionId:base.revisionId,baseHash,creativeText,styleText,fingerprint,commit:'a'.repeat(40)};
 tabs.Aggiornamenti.rows=[Array(10).fill('').concat(headers),Array(10).fill('').concat(['available',fingerprint,base.revisionId,baseHash,'~'+Buffer.from(JSON.stringify(candidate)).toString('base64'),candidate.commit,String(Date.now()),''])];
 return {app,tabs,base,candidate};
}
test('richiesta GitHub crea una sola revisione e conserva l’originale',()=>{
 const {app,base,candidate}=setup();
 assert.equal(app.getKuraStyleSyncStatus().state,'available');
 const saved=app.applyKuraStyleSync(candidate.fingerprint);
 assert.equal(saved.revisionId,'omni-kura-positivo@2');
 assert.equal(app.getInstructionSet(saved.revisionId).styleText,candidate.styleText);
 assert.equal(app.getInstructionSet(base.revisionId).styleText,base.styleText);
 assert.equal(app.applyKuraStyleSync(candidate.fingerprint).revisionId,saved.revisionId);
});
test('un set modificato nell’app viene protetto da sovrascritture',()=>{
 const {app,base,candidate}=setup();
 app.saveInstructionSet({operationId:crypto.randomUUID(),setId:base.setId,baseRevisionId:base.revisionId,
  name:base.name,format:'omni',creativeText:'Modifica locale',styleText:base.styleText});
 assert.throws(()=>app.applyKuraStyleSync(candidate.fingerprint),/modificat|aggiorna/i);
 assert.equal(app.listInstructionSets().find(s=>s.setId===base.setId).version,2);
});
test('impronta alterata e aggiornamento vecchio non vengono applicati',()=>{
 const {app,tabs,candidate}=setup();
 tabs.Aggiornamenti.rows[1][11]='f'.repeat(64);
 assert.throws(()=>app.applyKuraStyleSync(candidate.fingerprint),/impronta|aggiorna/i);
});
test('il portale Kiwi può vedere ma non applicare il cambiamento',()=>{
 const {app,candidate}=setup();
 vm.runInContext('KURA_UPDATE_CHANNEL_="kiwi"',app);
 assert.equal(app.getKuraStyleSyncStatus().state,'available');
 assert.equal(app.getKuraStyleSyncStatus().canRequest,false);
 assert.throws(()=>app.applyKuraStyleSync(candidate.fingerprint),/disponibile/i);
});
test('un controllo scaduto non consente di applicare la proposta',()=>{
 const {app,tabs,candidate}=setup();
 tabs.Aggiornamenti.rows[1][16]=String(Date.now()-24*60*60*1000);
 assert.equal(app.getKuraStyleSyncStatus().state,'offline');
 assert.throws(()=>app.applyKuraStyleSync(candidate.fingerprint),/disponibile/i);
});
