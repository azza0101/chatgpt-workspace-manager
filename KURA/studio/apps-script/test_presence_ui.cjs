'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

test('la presenza segue la lettura dei lavori, scade e si ripristina', async () => {
  const html = fs.readFileSync(path.join(__dirname, 'Studio.html'), 'utf8');
  function extract(start, end) {
    const first = html.indexOf(start), last = html.indexOf(end, first);
    assert.ok(first >= 0 && last > first, start);
    return html.slice(first, last);
  }
  const nodes = new Map();
  function byId(id) {
    if (!nodes.has(id)) nodes.set(id, {dataset:{}, textContent:''});
    return nodes.get(id);
  }
  let now = 1000, reply, onExpiry, onVisibility;
  const noop = () => {};
  const ui = vm.createContext({
    byId, Date:{now:() => now}, setTimeout:callback => {onExpiry = callback;},
    clearTimeout:() => {onExpiry = null;},
    document:{hidden:false, addEventListener:(_, callback) => {onVisibility = callback;}},
    serverLoad:async () => {if (reply instanceof Error) throw reply; return reply;},
    ready:true, viewPreferencesReady:true, savingPreferences:new Set(), mode:'brief',
    renderComfyHealth:noop, syncMode:noop, renderLists:noop
  });
  vm.runInContext(extract('let peerPresence =', 'function renderComfyHealth()'), ui);
  vm.runInContext(extract("document.addEventListener('visibilitychange'", 'function estimateSrt('), ui);
  vm.runInContext(extract('let lastListRead =', "document.querySelectorAll('[data-work-filter]')"), ui);
  const badge = byId('peerPresence');
  const read = async presence => {reply = {presence}; await ui.readJobs();};

  await read(null); assert.equal(badge.hidden, true);
  await read({name:'Kiwi', online:true, remainingMs:2000});
  assert.equal(badge.textContent, 'Kiwi online'); assert.equal(badge.hidden, false);
  now += 2000; onExpiry(); assert.equal(badge.dataset.state, 'unknown');
  await read({name:'Kiwi', online:true, remainingMs:2000});
  now += 3000; onVisibility(); assert.equal(badge.dataset.state, 'unknown');
  await read({name:'Kiwi', online:false, remainingMs:0});
  assert.equal(badge.textContent, 'Kiwi offline');
  reply = new Error('Rete indisponibile'); await ui.readJobs();
  assert.equal(badge.dataset.state, 'unknown');
  await read({name:'Kiwi', online:null, remainingMs:0}); assert.equal(badge.dataset.state, 'unknown');
  await read({name:'Giacomo', online:true, remainingMs:90000}); assert.equal(badge.textContent, 'Giacomo online');
  await read(undefined); assert.equal(badge.hidden, true);
});
