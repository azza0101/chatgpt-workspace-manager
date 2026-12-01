'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('La nuova versione si apre e le versioni storiche si possono riaprire dopo un aggiornamento', () => {
  const html = fs.readFileSync(path.join(__dirname, 'Studio.html'),'utf8');
  function element(tag, cls, text) {
    const childNodes = [];
    return {tag, cls, text, dataset:{}, isConnected:true, childNodes, open:false,
      append(...nodes) { childNodes.push(...nodes); }, setAttribute() {}};
  }
  const ui = vm.createContext({element, jobButton: () => element('button'),
    renderIsActive: () => false, queueNote: () => '', statusLabel: value => value,
    openVersions:new Set(), openAttempts:new Set(), pendingJobActions:new Set(),
    sending:false, dispatchGrace:null, safeDrive:value=>value, ready:true});
  vm.runInContext(html.slice(html.indexOf('function jobItem('),html.indexOf('function familyPreferenceButton(')), ui);
  vm.runInContext(html.slice(html.indexOf('function familyCard('),html.indexOf('function renderLists(')), ui);
  const job = n => ({id:'id'+n,familyRoot:'fam-a',attemptRoot:'a'+n,scene:'Mela',versionNumber:n,
    submissionOrder:n,versionId:'v'+n,video:'https://drive.google.com/file/d/v'+n+'/view',status:'Pronto'});
  const prior = {...job(1),id:'original',submissionOrder:0.5};
  const rows = [prior, job(1), job(2), job(3)];
  const card = (list,jobs) => ui.familyCard(ui.groupFamilies(jobs)[0],list).childNodes.slice(1);
  const expectSummary = (version,title) => {
    assert.equal(version.tag,'details');
    const summary = version.childNodes[0];
    assert.equal(summary.tag,'summary'); assert.equal(summary.childNodes[0].text,title);
    assert.equal(summary.childNodes[1].text,'Pronto');
  };
  for (const list of ['sideList','jobList']) {
    const [latest,middle,oldest] = card(list,rows);
    assert.equal(latest.tag,'section');
    assert.equal(latest.childNodes[0].childNodes[0].text,'V3');
    expectSummary(middle,'V2'); expectSummary(oldest,'V1');
    assert.equal(middle.open,false); assert.equal(oldest.open,false);
    assert.ok(oldest.childNodes.some(node=>node.cls==='attempt-history'));
    assert.ok(middle.childNodes.some(node=>node.cls==='links' && node.childNodes[0].href.endsWith('/v2/view')));
    middle.open=true; middle.ontoggle();
    assert.equal(card(list,rows)[1].open,true);
    const [four,three,two] = card(list,[...rows,job(4)]);
    assert.equal(four.tag,'section'); expectSummary(three,'V3'); assert.equal(three.open,false);
    assert.equal(two.open,true); two.open=false; two.ontoggle();
    assert.equal(card(list,rows)[1].open,false);
  }
});
