'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),test=require('node:test');
const src=n=>fs.readFileSync(path.join(__dirname,n),'utf8').replace(/\r\n/g,'\n');
const code=src('Code.gs'),html=src('Studio.html'),sets=src('Istruzioni.gs'),original=src('IstruzioniOriginali.gs');
const cut=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+1);assert.ok(x>=0&&y>x);return s.slice(x,y)};
const server=()=>{const ctx=vm.createContext({Utilities:{base64Decode:s=>Buffer.from(s,'base64'),newBlob:b=>({getDataAsString:()=>Buffer.from(b).toString('utf8')})}});vm.runInContext(code+'\n'+original+'\n'+sets,ctx);return ctx};
test('Compila sorgenti e conserva limite durata, API di coda legacy',()=>{
 server();new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
 assert.match(html,/value="15">15 s/);
 assert.match(code,/statusCell\.setValue\('Da elaborare'\)/);
 assert.doesNotMatch(code,/kuraQueuedWithInstructions_/);
 assert.doesNotMatch(sets,/headers\.includes\(KURA_SET_COLUMN_\)/);
});
test('Catalogo: tre nuovi Relay, stile 05 intatto, OMNI originale bloccato',()=>{
 const ctx=server(),all=ctx.kuraBuiltinSets_(),paper=all.filter(x=>x.setId.startsWith('2d-paper-'));
 assert.equal(all.length,6);assert.equal(paper.length,3);assert.equal(new Set(all.map(x=>x.revisionId)).size,6);
 assert.equal(all.find(x=>x.setId==='omni-originale').locked,true);
 const old=all.find(x=>x.setId==='stile-fisso-kura').styleText;
 assert.equal(old,vm.runInContext('KURA_TESTED_STYLE_',ctx));
 for(const p of paper){
  assert.equal(p.format,'relay');assert.equal(p.locked,false);
  assert.equal(p.styleText.split('GLOBAL KURA STYLE & RULES').length,2);
  assert.match(p.styleText,/octagonal glasses/);assert.match(p.styleText,/AUDIO: NO MUSIC\./);
  assert.doesNotMatch(p.styleText,/^EVENT /m);
 }
});
test('Reference: cartella respinta, immagine e vuoto ammessi',()=>{
 const ctx=server();
 const request={id:'08e749e7-cd8f-4fa2-bb20-7562784c6ce5',scene:'Fixture',brief:'Scena',duration:'15',format:'9:16'};
 assert.throws(()=>ctx.kuraRequest_({...request,reference:'https://drive.google.com/drive/folders/abcdefghijklmn'}),/cartella/i);
 assert.equal(ctx.kuraRequest_({...request,reference:''}).reference,'');
 assert.equal(ctx.kuraRequest_({...request,reference:'https://drive.google.com/file/d/abcdefghijk/view'}).reference,'https://drive.google.com/file/d/abcdefghijk/view');
});
test('Duplica: seed zero, SRT, feedback, prompt, reference e durata',()=>{
 const ctx=vm.createContext({MAX_SEED:2**48,kuraReferenceError_:v=>v.includes('/folders/')?'folder':''});
 vm.runInContext(cut(html,'function generationDuplicateDraft(','function duplicateGeneration('),ctx);
 const prompt='GLOBAL\nScene\nEVENT 0-5 | Action';
 const d=ctx.generationDuplicateDraft({scene:'Fixture',actualSeed:'0',originalBrief:'brief',originalSrt:'srt',feedback:'fix',prompt,reference:'https://drive.google.com/drive/folders/123',duration:'15'});
 assert.equal(d.seed,'0');assert.equal(d.mode,'relay');assert.equal(d.prompt,prompt);assert.equal(d.srt,'srt');assert.match(d.brief,/fix/);assert.equal(d.reference,'');assert.equal(d.referenceOmitted,true);assert.equal(d.duration,'15');
 assert.equal(ctx.generationDuplicateDraft({}).hasInput,false);
});
test('Stile Relay: inserimento esplicito, non duplicato, EVENT invariato',()=>{
 const ctx=vm.createContext({});vm.runInContext(cut(html,'function relayWithPreset(','function updateRelayPresetMenu('),ctx);
 const prompt='GLOBAL\nScene\nEVENT 0-5 | Action',style='GLOBAL KURA STYLE & RULES\nFlat paper';
 const out=ctx.relayWithPreset(prompt,style);assert.ok(out.endsWith('EVENT 0-5 | Action'));
 assert.equal(out.split('GLOBAL KURA STYLE & RULES').length,2);
 assert.throws(()=>ctx.relayWithPreset(out,style),/già/);
 assert.throws(()=>ctx.relayWithPreset(prompt,'EVENT 0-5 | wrong'),/incompatibile/);
});
test('Dettagli: la mancanza di una ricevuta non inventa il prompt effettivo',()=>{
 const ctx=server();
 assert.equal(ctx.kuraExecutionReceipt_({getParent:()=>({getSheetByName:()=>null})},'req'),null);
});
