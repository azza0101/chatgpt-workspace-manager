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
  assert.deepEqual(options.map(option => Number(option[1])), [1,2,3,4,5,6,7,8,9,10]);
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

  byId('srt').value = '1\n00:00:01,000 --> 00:00:14,300\nMela';
  ui.updateEstimate();
  assert.equal(byId('duration').validity.valid, false);
  assert.match(byId('estimateValue').textContent, /13,3/);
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

async function verifyPreferences(app, html, assert) {
  let account = 'montatrice';
  const records = new Map();
  const ownerPrivate = new Map();
  const editorPrivate = new Map();
  function propertyStore(map) {
    return {
      getProperties: () => Object.fromEntries(map),
      getProperty: key => map.get(key) ?? null,
      setProperty: (key, value) => map.set(key, value),
      setProperties: values => Object.entries(values).forEach(([key, value]) => map.set(key, value)),
      deleteProperty: key => map.delete(key)
    };
  }
  app.PropertiesService = {
    getScriptProperties: () => propertyStore(records),
    getUserProperties: () => propertyStore(account === 'proprietario' ? ownerPrivate : editorPrivate)
  };
  app.Session = {getActiveUser: () => ({getEmail: () => account + '@example.com'})};

  const {sheet, index, width} = app.kuraTable_(app.kuraSheetForUser_());
  const original = sheet.getRange(1, 1, sheet.getLastRow(), width);
  const ids = original.getDisplayValues().slice(1, 3).map(row => row[index.id]);
  const [familyA, familyB] = ids;
  sheet.getParent().getOwner = () => ({getEmail: () => 'proprietario@example.com'});
  ownerPrivate.set('studio.view.v1.hidden.' + familyA, '1');
  ownerPrivate.set('studio.view.v1.hidden.' + familyB, '1');
  editorPrivate.set('studio.view.v1.favorite.' + familyB, '1');
  const link = sheet.getRange(2, index.video + 1);
  const oldLink = link.getDisplayValue();
  const existingVideo = 'https://drive.google.com/file/d/test_kura_v1/view';
  link.setValue(existingVideo);
  try {
    const snapshot = original.getDisplayValues();
    const read = () => JSON.parse(JSON.stringify(app.loadStudio(true).viewPreferences));
    const empty = {favorite:[], hidden:[]};
    assert.deepEqual(read(), empty);
    assert.throws(() => app.inizializzaVistaCondivisa_(), /proprietario/);
    app.setStudioViewPreference(familyB, 'hidden', false);
    account = 'proprietario';
    app.inizializzaVistaCondivisa_();
    assert.deepEqual(read(), {favorite:[], hidden:[familyA]});
    account = 'montatrice';
    app.setStudioViewPreference(familyA, 'favorite', true);
    app.setStudioViewPreference(familyA, 'hidden', true);
    app.setStudioViewPreference(familyA, 'hidden', true);
    assert.deepEqual(read(), {favorite:[familyA], hidden:[familyA]});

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

    account = 'proprietario';
    assert.deepEqual(read(), {favorite:[familyA], hidden:[familyA]});
    assertLists('visible', [familyB], [familyB]);
    app.setStudioViewPreference(familyB, 'favorite', true);
    assertLists('favorite', [familyB], [familyB]);
    account = 'montatrice';
    app.setStudioViewPreference(familyA, 'hidden', false);
    assertLists('visible', ids, ids);
    assertLists('favorite', ids, ids);
    app.setStudioViewPreference(familyA, 'favorite', false);
    assert.deepEqual(read(), {favorite:[familyB], hidden:[]});
    account = 'proprietario';
    app.inizializzaVistaCondivisa_();
    assert.deepEqual(read(), {favorite:[familyB], hidden:[]});

    // Simulate an already-open portal. Every ordinary refresh must reflect the
    // other user's edits, while a response predating a local edit must be ignored.
    let deliver;
    const rpc = {
      withSuccessHandler(ok) { this.ok = ok; return this; },
      withFailureHandler() { return this; },
      loadStudio(include) {
        assert.equal(include, true);
        const snapshot = app.loadStudio(include);
        deliver = () => this.ok(snapshot);
      }
    };
    const refreshView = vm.createContext({
      live:true, ready:true, mode:'brief', byId, google:{script:{run:rpc}},
      preferenceEpoch:0, savingPreferences:new Set(), viewPreferencesReady:true,
      viewPreferences:{favorite:new Set(), hidden:new Set()},
      syncMode() {}, renderLists() {}, renderComfyHealth() {}
    });
    vm.runInContext(between(html,'function serverLoad()', 'function serverSend('), refreshView);
    vm.runInContext(between(html,'async function readJobs()', "document.querySelectorAll('[data-work-filter]')"), refreshView);
    const first = refreshView.readJobs(); deliver(); await first;
    assert.deepEqual([...refreshView.viewPreferences.favorite], [familyB]);
    account = 'montatrice';
    app.setStudioViewPreference(familyA, 'hidden', true);
    account = 'proprietario';
    const second = refreshView.readJobs(); deliver(); await second;
    assert.deepEqual([...refreshView.viewPreferences.hidden], [familyA]);
    const pending = refreshView.readJobs();
    refreshView.preferenceEpoch++;
    refreshView.viewPreferences.hidden.delete(familyA);
    app.setStudioViewPreference(familyA, 'hidden', false);
    refreshView.preferenceEpoch++;
    deliver(); await pending;
    assert.equal(refreshView.viewPreferences.hidden.size, 0);
    assert.deepEqual(original.getDisplayValues(), snapshot);
    assert.equal(link.getDisplayValue(), existingVideo);
  } finally {
    link.setValue(oldLink);
  }
}

module.exports = async function verify(app, html, assert) {
  verifyControls(app, html, assert);
  await verifyPreferences(app, html, assert);
};
