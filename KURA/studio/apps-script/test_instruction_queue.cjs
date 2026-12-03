'use strict';

// One VM per scenario. Only the Apps Script services and the worksheet cells are simulated.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const headers = ['ID richiesta', 'Scena', 'Brief', 'SRT', 'Reference Drive', 'Formato',
  'Durata (s)', 'Seed', 'Versione di partenza', 'Feedback', 'Stato', 'ID versione',
  'Seed effettivo', 'Video Drive', 'Errore', 'Versione', 'Prompt già pronto', 'Riprova di', 'Stop render'];
const pending = id => 'Da elaborare · Istruzioni · '+id;
const explicitCode = process.argv.slice(2);
if (!explicitCode.length && process.env.KURA_TEST_CODE) explicitCode.push(process.env.KURA_TEST_CODE);
const candidates = explicitCode.length ? explicitCode :
  [path.join(__dirname, 'Code.gs')];

class Sheet {
  constructor(book) { this.book = book; this.rows = []; }
  getParent() { return this.book; }
  getLastRow() { return this.rows.length; }
  getLastColumn() { return Math.max(0, ...this.rows.map(row => row.length)); }
  getMaxRows() { return 1000; }
  getMaxColumns() { return 26; }
  getRange(row, col, height = 1, width = 1) { return new Range(this,row,col,height,width); }
  job(id) {
    const row = this.rows.findIndex((cells,index) => index && cells[this.rows[0].indexOf('ID richiesta')] === id);
    assert.ok(row > 0, 'Richiesta assente dal foglio');
    return Object.fromEntries(this.rows[0].map((key,column) => [key,this.rows[row][column] ?? '']));
  }
  workerUpdate(id, fields) {
    const row = this.rows.findIndex(cells => cells[0] === id);
    assert.ok(row > 0);
    for (const [key,value] of Object.entries(fields)) this.getRange(row + 1, this.rows[0].indexOf(key) + 1).setValue(value);
  }
}

class Range {
  constructor(sheet,row,col,height,width) { Object.assign(this,{sheet,row,col,height,width}); }
  matrix(read) {
    return Array.from({length:this.height}, (_,i) => Array.from({length:this.width}, (_,j) => read(i,j)));
  }
  getRow() { return this.row; }
  getDisplayValues() { return this.matrix((i,j) => String(this.sheet.rows[this.row+i-1]?.[this.col+j-1] ?? '')); }
  getDisplayValue() { return this.getDisplayValues()[0][0]; }
  getValue() { return this.sheet.rows[this.row-1]?.[this.col-1] ?? ''; }
  getRichTextValues() { return this.matrix(() => null); }
  getFormulas() { return this.matrix(() => ''); }
  canEdit() { return true; }
  setNumberFormat(format) { assert.equal(format,'@'); return this; }
  setRichTextValue(text) { return this.setValue(text); }
  clearContent() { return this.setValue(''); }
  setValue(value) { return this.setValues([[value]]); }
  setValues(values) {
    assert.equal(values.length,this.height);
    for (const [i,row] of values.entries()) {
      assert.equal(row.length,this.width);
      for (const [j,value] of row.entries()) (this.sheet.rows[this.row+i-1] ??= [])[this.col+j-1] = value;
    }
    return this;
  }
  createTextFinder(needle) {
    const range = this;
    return {
      matchEntireCell(flag) { assert.equal(flag,true); return this; },
      matchCase(flag) { assert.equal(flag,true); return this; },
      useRegularExpression(flag) { assert.equal(flag,false); return this; },
      findAll() {
        return range.getDisplayValues().flatMap((row,i) => row.flatMap((value,j) =>
          value === needle ? [range.sheet.getRange(range.row+i,range.col+j)] : []));
      },
      replaceAllWith(value) {
        const cells = this.findAll();
        cells.forEach(cell => cell.setValue(value));
        return cells.length;
      }
    };
  }
}

function start(code) {
  const tabs = new Map();
  const book = {
    getSheetByName: name => tabs.get(name),
    insertSheet(name) { assert.ok(!tabs.has(name)); const sheet = new Sheet(this); tabs.set(name,sheet); return sheet; }
  };
  const queue = book.insertSheet('Richieste');
  queue.rows.push([...headers]);
  let locked = false;
  const account = {getEmail: () => 'queue-test@example.invalid'};
  const services = {
    ScriptApp: {AuthMode:{FULL:'FULL'}, AuthorizationStatus:{NOT_REQUIRED:'NO',REQUIRED:'YES'},
      getAuthorizationInfo: () => ({getAuthorizationStatus: () => 'NO'})},
    Session: {getActiveUser:() => account, getEffectiveUser:() => account},
    LockService: {getScriptLock: () => ({
      waitLock() { assert.equal(locked,false); locked=true; }, releaseLock() { assert.equal(locked,true); locked=false; }
    })},
    SpreadsheetApp: {
      openById: () => book, flush() {},
      newRichTextValue() { return {setText(text) { return {build:() => text}; }}; }
    },
    Utilities: {
      DigestAlgorithm:{SHA_256:'sha256'}, Charset:{UTF_8:'utf8'}, getUuid:crypto.randomUUID,
      newBlob: value => ({getBytes:() => [...Buffer.from(value)], getDataAsString:() => Buffer.from(value).toString('utf8')}),
      computeDigest: (algorithm,value) => [...crypto.createHash(algorithm).update(Buffer.from(value)).digest()],
      base64Encode: value => Buffer.from(value).toString('base64'), base64Decode: value => [...Buffer.from(value,'base64')]
    }
  };
  const app = vm.createContext(services);
  for (const file of [code,...['IstruzioniOriginali.gs','Istruzioni.gs'].map(name => path.join(__dirname,name))])
    vm.runInContext(fs.readFileSync(file,'utf8'),app,{filename:file});
  return {app,queue};
}

const newJob = fields => ({id:crypto.randomUUID(),scene:'Spiaggia',format:'9:16',duration:'5',...fields});
const setDraft = {name:'Set iniziale',format:'relay',creativeText:'Segui il brief.\r\nCon accento è.',styleText:'Carta.  '};
const relay = 'GLOBAL\r\nCarta color avorio.\r\nEVENT 1 0-5s\r\nUna barca scivola.  ';
const change = (app,revision) => app.saveInstructionSet({...setDraft,operationId:crypto.randomUUID(),name:'Set cambiato',creativeText:'Testo diverso.',
  setId:revision.setId,baseRevisionId:revision.revisionId});
const selection = row => JSON.parse(row['Selezione istruzioni']);

for (const file of candidates) {
  const code = path.resolve(file);
  const suite = path.relative(process.cwd(),code);
  test(suite + ' — invio, risposte duplicate, ritiro e gara con il watcher', () => {
    const {app,queue} = start(code);
    app.inizializzaIstruzioni_();
    const request = newJob({brief:'Una vela rossa.',instructionMode:'creative',instructionRevisionId:'stile-fisso-kura@1'});
    assert.equal(app.submitStudio(request).status,'Da elaborare');
    const initial = queue.job(request.id);
    assert.equal(initial.Stato,pending(request.id));
    assert.equal(selection(initial).revisionId,request.instructionRevisionId);
    assert.equal(app.submitStudio(request).status,'Da elaborare');
    assert.equal(queue.getLastRow(),2);
    assert.deepEqual(queue.job(request.id),initial);
    assert.equal(app.cancelStudio(request.id,true).status,'Ritirata');
    assert.equal(app.cancelStudio(request.id,true).status,'Ritirata');
    assert.equal(app.submitStudio(request).status,'Ritirata');
    assert.equal(queue.job(request.id)['Selezione istruzioni'],initial['Selezione istruzioni']);
    const other = {...request,id:crypto.randomUUID()};
    app.submitStudio(other);
    queue.workerUpdate(other.id,{Stato:'Render in corso'});
    assert.equal(app.cancelStudio(other.id,true).withdrawn,false);
    assert.equal(queue.job(other.id).Stato,'Render in corso');
    assert.equal(queue.getLastRow(),3);
  });

  test(suite + ' — retry di un errore dopo modifica conserva lo snapshot originale, anche al doppio clic', () => {
    const {app,queue} = start(code);
    app.inizializzaIstruzioni_();
    const original = app.saveInstructionSet({...setDraft,operationId:crypto.randomUUID()});
    const request = newJob({brief:'Una vela.',srt:'1\n00:00:00,000 --> 00:00:05,000\nVela',seed:'128',
      instructionMode:'creative',instructionRevisionId:original.revisionId});
    app.submitStudio(request);
    const old = queue.job(request.id), originalExport = app.exportInstructionSet(original.revisionId);
    assert.equal(selection(old).sha256,crypto.createHash('sha256').update(originalExport,'utf8').digest('hex'));
    const newer = change(app,original);
    assert.notEqual(app.exportInstructionSet(newer.revisionId),originalExport);
    assert.equal(app.exportInstructionSet(original.revisionId),originalExport);
    assert.throws(() => app.retryStudio(request.id),/Errore/);
    queue.workerUpdate(request.id,{Stato:'Errore',Errore:'Esempio'});
    const first = app.retryStudio(request.id), second = app.retryStudio(request.id);
    assert.equal(first.id,second.id);
    assert.equal(first.status,'Da elaborare');
    assert.equal(second.status,first.status);
    const retry = queue.job(first.id);
    assert.equal(retry.Stato,pending(retry['ID richiesta']));
    assert.equal(retry['Riprova di'],request.id);
    for (const field of ['Selezione istruzioni','Brief','SRT','Seed','Formato','Durata (s)'])
      assert.equal(retry[field],old[field],field);
    assert.equal(queue.job(request.id).Stato,'Errore');
    assert.equal(queue.getLastRow(),3);
  });

  test(suite + ' — scelta nuova per revisione creativa, scelta ereditata per soli parametri e storico visibile', () => {
    const {app,queue} = start(code);
    app.inizializzaIstruzioni_();
    const original = app.saveInstructionSet({...setDraft,operationId:crypto.randomUUID()});
    const request = newJob({brief:'Una barca.',instructionMode:'creative',instructionRevisionId:original.revisionId});
    app.submitStudio(request);
    const base = selection(queue.job(request.id));
    queue.workerUpdate(request.id,{Stato:'Pronto',Versione:'V1','ID versione':'video-1'});
    const current = change(app,original);
    const parametric = newJob({parent:'video-1',seed:'00127',instructionMode:'inherited'});
    assert.throws(() => app.submitStudio({...parametric,instructionRevisionId:current.revisionId}),/revisione creativa/i);
    app.submitStudio(parametric);
    const inherited = selection(queue.job(parametric.id));
    assert.equal(inherited.mode,'inherited');
    assert.equal(inherited.sha256,base.sha256);
    assert.equal(inherited.revisionId,original.revisionId);
    assert.equal(queue.job(parametric.id).Seed,'00127');
    assert.throws(() => app.submitStudio({...parametric,id:crypto.randomUUID(),feedback:'Aggiungi persone'}),/modalità/i);
    const creative = newJob({parent:'video-1',feedback:'Aggiungi persone.',instructionMode:'creative',
      instructionRevisionId:current.revisionId});
    app.submitStudio(creative);
    const updated = selection(queue.job(creative.id));
    assert.equal(updated.revisionId,current.revisionId);
    assert.notEqual(updated.sha256,base.sha256);
    assert.equal(selection(queue.job(request.id)).sha256,base.sha256);
    const jobs = app.loadStudio(false).jobs;
    for (const [id,revision,mode] of [[request.id,original,'creative'],[parametric.id,original,'inherited'],[creative.id,current,'creative']]) {
      const row = jobs.find(job => job.id===id);
      assert.equal(row.familyRoot,request.id);
      assert.equal(row.instruction.revisionId,revision.revisionId);
      assert.equal(row.instruction.name,revision.name);
      assert.equal(row.instruction.source,mode);
      assert.equal(row.status,id===request.id ? 'Pronto' : 'Da elaborare');
      assert.ok(!('selection' in row));
    }
  });

  test(suite + ' — prompt Relay letterale, richieste storiche e fail-closed per prompt non supportato', () => {
    const {app,queue} = start(code);
    const old = newJob({prompt:relay});
    assert.equal(app.submitStudio(old).status,'Da elaborare');
    assert.equal(queue.job(old.id)['Prompt già pronto'],relay);
    queue.workerUpdate(old.id,{Stato:'Errore'});
    app.inizializzaIstruzioni_();
    const retry = app.retryStudio(old.id);
    assert.equal(queue.job(retry.id)['Prompt già pronto'],relay);
    assert.equal(queue.job(retry.id)['Selezione istruzioni'],'');
    assert.equal(queue.job(retry.id).Stato,'Da elaborare');
    const ready = newJob({prompt:relay,instructionMode:'provided',instructionRevisionId:'stile-fisso-kura@1'});
    app.submitStudio(ready);
    assert.equal(queue.job(ready.id)['Prompt già pronto'],relay);
    assert.equal(selection(queue.job(ready.id)).mode,'provided');
    assert.equal(queue.job(ready.id).Stato,pending(ready.id));
    assert.throws(() => app.submitStudio({...ready,id:crypto.randomUUID(),prompt:'GLOBAL KURA STYLE & RULES\nsubject_definitions: cane'}),/omni/i);
    assert.throws(() => app.submitStudio({...ready,id:crypto.randomUUID(),prompt:'Nessun blocco EVENT'}),/GLOBAL/);
    const native=newJob({brief:'Barca',instructionMode:'creative',instructionRevisionId:'omni-originale@1'});
    app.submitStudio(native);
    assert.equal(selection(queue.job(native.id)).format,'omni');
    assert.equal(queue.getLastRow(),5);
  });
  test(suite + ' — una scheda del portale già aperta può inviare un Relay durante la transizione', () => {
    const {app,queue}=start(code);
    app.inizializzaIstruzioni_();
    const request=newJob({prompt:relay});
    assert.equal(app.submitStudio(request).status,'Da elaborare');
    assert.equal(queue.job(request.id)['Prompt già pronto'],relay);
    assert.equal(queue.job(request.id)['Selezione istruzioni'],'');
    assert.equal(queue.job(request.id).Stato,'Da elaborare');
  });
  test(suite + ' — prompt OMNI completo conservato letteralmente', () => {
    const {app,queue}=start(code);
    app.inizializzaIstruzioni_();
    const prompt='GLOBAL KURA STYLE & RULES\nCarta.\n\nsubject_definitions:\nGiulia.\nsummary:\n[reference generation] 5 seconds.\nretention_analysis:\nGiulia.\ndetailed_description:\n[Shot 1] Giulia cammina.\noverall_soundscape:\nPassi.\nnon_diegetic_music:\nSilent.';
    const request=newJob({prompt,instructionMode:'provided',instructionRevisionId:'omni-kura-positivo@1'});
    app.submitStudio(request);
    assert.equal(queue.job(request.id)['Prompt già pronto'],prompt);
    assert.equal(selection(queue.job(request.id)).format,'omni');
  });
}
