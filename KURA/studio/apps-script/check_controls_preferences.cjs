'use strict';

const vm = require('node:vm');
const {webcrypto} = require('node:crypto');

function between(source, start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  if (from === -1 || to <= from) throw new Error('Blocco del portale non trovato: ' + start);
  return source.slice(from, to);
}

function verifyControls(app, html, assert) {
  const options = [...between(html, '<select id="duration"', '</select>')
    .matchAll(/value="(\d+)"( selected)?/g)];
  assert.deepEqual(options.map(option => Number(option[1])), [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15]);
  assert.equal(options.find(option => option[2])[1], '5');

  const nodes = {};
  function byId(id) {
    if (!nodes[id]) {
      nodes[id] = {
        value: '', classList: {toggle() {}, add() {}}, validity: {valid: true},
        setCustomValidity(message) { this.validity.valid = !message; },
        add(option) { this.lastOption = option; }
      };
    }
    return nodes[id];
  }
  const ui = vm.createContext({
    byId, Option: function(label, value) { this.text = label; this.value = value; this.dataset = {}; },
    durationIsManual: false, revision: null, crypto: webcrypto, Uint16Array
  });
  vm.runInContext(between(html, 'function estimateSrt(', 'function makeId('), ui);

  ui.setRevisionDuration('12,5');
  assert.equal(byId('duration').lastOption.value, '12.5');
  ui.setRevisionDuration('6');
  assert.equal(byId('duration').value, '6');

  byId('srt').value = '1\n00:00:01,000 --> 00:00:18,300\nMela';
  ui.updateEstimate();
  assert.equal(byId('duration').validity.valid, false);
  assert.match(byId('estimateValue').textContent, /17,3/);
  assert.equal(byId('duration').selectedIndex, -1);
  byId('srt').value = '1\n00:00:00,000 --> 00:00:05,100\nMela';
  ui.updateEstimate();
  assert.equal(byId('duration').value, '6');
  assert.equal(byId('duration').validity.valid, true);
  byId('srt').value = ''; ui.updateEstimate();
  assert.equal(byId('duration').value, '5');

  byId('seed').value = '281474976710655';
  byId('seedUp').onclick();
  assert.equal(byId('seed').value, '281474976710656');
  assert.equal(byId('seedUp').disabled, true);
  byId('seedDown').onclick();
  assert.equal(byId('seed').value, '281474976710655');
  byId('seed').value = '0'; ui.updateSeedControls();
  assert.equal(byId('seedDown').disabled, true);
  byId('seedRandom').onclick();
  assert.match(byId('seed').value, /^\d+$/);
  assert.ok(Number(byId('seed').value) < 2 ** 48);
  byId('seed').value = '281474976710657'; ui.updateSeedControls();
  assert.equal(byId('seed').validity.valid, false);

  const request = {id:'70ba11f6-af10-4036-96f2-b8a4d91a7831', scene:'Mela', brief:'Prova',
    format:'9:16', duration:'5', seed:'281474976710656'};
  assert.equal(app.kuraRequest_(request).seed, request.seed);
  assert.throws(() => app.kuraRequest_({...request, seed:'281474976710657'}), /seed/i);
}

function verifyPreferences(app, html, assert) {
  let account = 'montatrice', locked = false;
  const accounts = new Map(), shared = new Map();
  const previousLock = app.LockService;
  app.LockService = {getScriptLock: () => ({
    waitLock() { assert.equal(locked,false); locked=true; },
    releaseLock() { assert.equal(locked,true); locked=false; }
  })};
  function properties(map) {
    return {
      getProperties: () => Object.fromEntries(map),
      getProperty: key => map.get(key) ?? null,
      setProperty(key,value) { assert.equal(locked,true,'Scrittura non protetta dal lock'); map.set(key,value); },
      setProperties(values, destructive) {
        assert.equal(locked,true);
        assert.equal(destructive,false);
        for (const [key,value] of Object.entries(values)) map.set(key,value);
      }
    };
  }
  function userMap(name) {
    if (!accounts.has(name)) accounts.set(name,new Map());
    return accounts.get(name);
  }
  app.PropertiesService = {getUserProperties:() => properties(userMap(account)),getScriptProperties:() => properties(shared)};
  const {sheet, index, width} = app.kuraTable_(app.kuraSheetForUser_());
  const original = sheet.getRange(1, 1, sheet.getLastRow(), width);
  const ids = original.getDisplayValues().slice(1, 3).map(row => row[index.id]);
  const [familyA, familyB] = ids;
  const link = sheet.getRange(2, index.video + 1);
  const oldLink = link.getDisplayValue();
  const existingVideo = 'https://drive.google.com/file/d/test_kura_v1/view';
  link.setValue(existingVideo);
  try {
    const snapshot = original.getDisplayValues();
    const read = (initial = true) => {
      const result = JSON.parse(JSON.stringify(app.loadStudio(initial ? true : 'shared').viewPreferences));
      result.favorite.sort();
      result.hidden.sort();
      return result;
    };
    const old = 'studio.view.v1.', team = 'studio.team.view.v1.';
    userMap('montatrice').set(old+'favorite.'+familyA,'1');
    userMap('proprietario').set(old+'favorite.'+familyA,'1');
    userMap('proprietario').set(old+'favorite.'+familyB,'1');
    userMap('proprietario').set(old+'hidden.'+familyB,'1');
    userMap('proprietario').set(old+'hidden.'+familyB+'.bad','1');
    shared.set('another.setting','preserved');
    assert.deepEqual(read(), {favorite:[familyA],hidden:[]});
    assert.equal(userMap('montatrice').get(old+'favorite.'+familyA),'1');
    assert.equal(shared.get('another.setting'),'preserved');
    app.setStudioViewPreference(familyA, 'hidden', true);
    app.setStudioViewPreference(familyA, 'hidden', true);
    assert.deepEqual(read(false), {favorite:[familyA], hidden:[familyA]});

    const panels = new Map();
    function byId(id) {
      if (!panels.has(id)) panels.set(id, {
        children: [], replaceChildren() { this.children.length = 0; },
        append(child) { this.children.push(child); }
      });
      return panels.get(id);
    }
    const view = vm.createContext({
      byId, document: {activeElement:null}, element: () => ({empty:true}), familyCard: group => group.id, ready: true,
      jobs: app.loadStudio().jobs, workFilter: 'visible', viewPreferences: {}
    });
    vm.runInContext(between(html,'function groupFamilies(', 'function familyPreferenceButton('), view);
    vm.runInContext(between(html,'function renderLists()', 'function refresh()'), view);
    function assertLists(filter, expectedSide, expectedArchive) {
      const preferences = read();
      view.workFilter = filter;
      view.viewPreferences = {favorite:new Set(preferences.favorite), hidden:new Set(preferences.hidden)};
      view.renderLists();
      const families = id => byId(id).children.filter(item => typeof item === 'string').sort();
      assert.deepEqual(families('sideList'), [...expectedSide].sort());
      assert.deepEqual(families('jobList'), [...expectedArchive].sort());
    }
    assertLists('visible', [familyB], [familyB]);
    assertLists('hidden', [familyB], [familyA]);
    assertLists('favorite', [familyB], []);

    // A later first visit imports old choices only where the team has never taken a decision.
    app.setStudioViewPreference(familyA,'favorite',false);
    assert.equal(shared.get(team+'favorite.'+familyA),'0');
    account = 'proprietario';
    assert.deepEqual(read(), {favorite:[familyB],hidden:[familyA,familyB].sort()});
    assert.ok(!shared.has(team+'hidden.'+familyB+'.bad'));
    assertLists('visible', [], []);
    app.setStudioViewPreference(familyA,'hidden',false);
    app.setStudioViewPreference(familyB,'hidden',false);
    assertLists('visible',ids,ids);
    assertLists('favorite',ids,[familyB]);
    account = 'montatrice';
    assert.deepEqual(read(false),{favorite:[familyB],hidden:[]});
    app.setStudioViewPreference(familyB,'favorite',false);
    account = 'proprietario';
    assert.deepEqual(read(false),{favorite:[],hidden:[]});
    assert.deepEqual(read(),{favorite:[],hidden:[]});
    assert.equal(userMap(account).get(old+'favorite.'+familyB),'1');
    assert.throws(() => app.setStudioViewPreference('invalid','favorite',true),/non valida/);
    assert.throws(() => app.setStudioViewPreference('00000000-0000-4000-8000-000000000300','hidden',true),/non trovata/i);
    assert.equal(shared.get('another.setting'),'preserved');
    assert.deepEqual(original.getDisplayValues(), snapshot);
    assert.equal(link.getDisplayValue(), existingVideo);
  } finally {
    link.setValue(oldLink);
    app.LockService = previousLock;
  }
}

async function verifySharedRefresh(html, assert) {
  let returnRead, returnWrite;
  const payload = preferences => ({jobs:[],formats:[],promptReady:true,viewPreferences:preferences});
  const ui = vm.createContext({
    ready:true, savingPreferences:new Set(), viewPreferences:{favorite:new Set(),hidden:new Set()},
    viewPreferencesReady:true,viewPreferencesGeneration:0,activeView:'compose',lastListRead:0,
    workFilter:'visible', mode:'brief',jobs:[],canRelay:true,revision:null,comfySample:null,peerPresence:null,
    serverLoad:() => new Promise(ok => {returnRead=ok;}),
    google:{script:{run:{withSuccessHandler(fn) {returnWrite=fn;return this;},withFailureHandler(){return this;},setStudioViewPreference(){}}}},
    byId:() => ({}),syncMode(){},actionNotice(){},renderLists(){},renderPeerPresence(){},renderComfyHealth(){},
    document:{activeElement:{},body:{}}
  });
  vm.runInContext(between(html,'async function changeFamilyPreference(', 'function familyCard('),ui);
  vm.runInContext(between(html,'async function readJobs()', "document.querySelectorAll('[data-work-filter]"),ui);
  const first = ui.readJobs(), click = ui.changeFamilyPreference({id:'a',name:'A'},'favorite');
  returnWrite();
  await click;
  returnRead(payload({favorite:[],hidden:[]}));
  await first;
  assert.deepEqual([...ui.viewPreferences.favorite],['a']);
  const next=ui.readJobs();
  returnRead(payload({favorite:['b'],hidden:['a']}));
  await next;
  assert.deepEqual([...ui.viewPreferences.favorite],['b']);
  assert.deepEqual([...ui.viewPreferences.hidden],['a']);
  assert.match(html,/loadStudio\(viewPreferencesReady \? 'shared' : true\)/);
}

module.exports = async function verify(app, html, assert) {
  verifyControls(app, html, assert);
  verifyPreferences(app, html, assert);
  await verifySharedRefresh(html, assert);
};
