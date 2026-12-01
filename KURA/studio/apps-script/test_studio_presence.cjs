'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

test('Due sessioni autorizzate vedono soltanto la presenza recente del collega', () => {
  const entries = new Map();
  let now = 1000000;
  let cacheDown = false;
  const cache = {
    put(key, value, seconds) {
      if (cacheDown) throw new Error('Unavailable');
      entries.set(key, {value, until: now + 1000 * seconds});
    },
    get(key) {
      const item = entries.get(key);
      return item && item.until > now ? item.value : null;
    },
  };
  const source = fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8');
  function session(name) {
    const app = vm.createContext({
      Session: {getActiveUser: () => ({getEmail: () => name + '@example.com'})},
      CacheService: {getScriptCache: () => cache},
      Utilities: {
        DigestAlgorithm: {SHA_256: 'SHA-256'},
        computeDigest: (_, email) => email,
        base64EncodeWebSafe: email => {
          const who = email.split('@')[0];
          const person = vm.runInContext('KURA_PRESENCE_USERS_', app).find(user => user.name.toLowerCase() === who);
          return person ? person.account : 'unrelated-user';
        }
      },
      Date: {now: () => now},
    });
    vm.runInContext(source, app);
    return app;
  }
  const a = session('Giacomo'), b = session('Kiwi');
  assert.equal(a.kuraTeamPresence_().online, false);
  assert.equal(b.kuraTeamPresence_().name, 'Giacomo');
  assert.equal(b.kuraTeamPresence_().online, true);
  now += 5000;
  assert.deepEqual({...a.kuraTeamPresence_()}, {name:'Kiwi', online:true, remainingMs:85000});
  assert.equal(entries.size, 2);
  assert.equal(session('unrelated').kuraTeamPresence_(), null);
  assert.equal(entries.size, 2);
  now += 90000;
  assert.equal(a.kuraTeamPresence_().online, false);
  cacheDown = true;
  assert.deepEqual({...a.kuraTeamPresence_()}, {name:'Kiwi', online:null, remainingMs:0});
  a.kuraSheetForUser_ = () => { throw new Error('Accesso negato'); };
  a.kuraTeamPresence_ = () => { throw new Error('Presenza letta prima dei permessi'); };
  assert.throws(() => a.loadStudio(false), /Accesso negato/);
});
