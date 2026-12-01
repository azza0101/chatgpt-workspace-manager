'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');

require('node:test')('Invio immediato, doppio clic e risposta persa', async () => {
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname,'Studio.html'),'utf8');
  const start = html.indexOf("byId('jobForm').onsubmit=");
  const end = html.indexOf('renderLists();refresh();',start);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(html, /dispatchGrace|waitBeforeDispatch|Hai 8 secondi/);
  const form = {};
  const fields = {scene:'Test Mela',brief:'Una mela',format:'9:16',duration:'5',seed:'7'};
  const calls = [];
  let reply, sequence = 0;
  const ui = vm.createContext({
    byId: key => key === 'jobForm' ? form : {value: fields[key] || ''},
    ready:true, sending:false, requestId:'', revision:null, mode:'brief',
    activeView:'compose', receipt:null, loading:null,
    makeId: () => 'test-' + (++sequence),
    serverSend: data => {
      calls.push(data);
      return new Promise((ok,fail) => {reply={ok,fail};});
    },
    safeDrive: () => true, message() {}, syncMode() {}, renderLists() {},
    resetForm() {ui.requestId='';}, renderQueueFeedback() {}, refresh: async()=>{}
  });
  vm.runInContext(html.slice(start,end),ui);
  const submit = () => form.onsubmit({preventDefault(){}});
  const first = submit();
  assert.equal(calls.length,1);
  assert.equal(form.inert,true);
  await submit();
  assert.equal(calls.length,1);
  reply.fail(new Error('Risposta persa'));
  await first;
  assert.equal(form.inert,false);
  const retry = submit();
  assert.equal(calls.length,2);
  assert.equal(calls[0].id,calls[1].id);
  reply.ok({id:calls[1].id,status:'Da elaborare'});
  await retry;
  ui.revision={versionId:'versione-mela'};
  const revision = submit();
  assert.equal(calls.length,3);
  assert.equal(calls[2].parent,'versione-mela');
  assert.notEqual(calls[1].id,calls[2].id);
  reply.ok({id:calls[2].id,status:'Da elaborare'});
  await revision;
});
