'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

test('Richiesta nativa di consenso e controlli per visitatori e chiamate dirette', () => {
  const source = fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8');
  const nativePrompt = new Error('Consenso richiesto dal runtime');
  const scopes = ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/userinfo.email'];
  const events = [];
  let status = 'REQUIRED', writable = true, active = 'editor@example.com';
  const sheet = {
    getLastColumn: () => 1, getLastRow: () => 1, getMaxRows: () => 100,
    getRange: () => ({getDisplayValues: () => [['Scena']], canEdit: () => writable})
  };
  function result(content) {
    return {content, setTitle() {return this;}, addMetaTag() {return this;}};
  }
  const app = vm.createContext({
    console: {warn() {}},
    Utilities: {DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(alg,value)=>[...require('node:crypto').createHash(alg).update(value).digest()]},
    ScriptApp: {
      AuthMode: {FULL: 'FULL'}, AuthorizationStatus: {REQUIRED:'REQUIRED', NOT_REQUIRED:'NOT_REQUIRED'},
      requireScopes(mode, required) {
        assert.equal(mode, 'FULL'); assert.deepEqual(Array.from(required), scopes);
        events.push('requireScopes');
        if (status === 'REQUIRED') throw nativePrompt;
      },
      getAuthorizationInfo() {
        events.push('consentStatus');
        return {getAuthorizationStatus: () => status};
      }
    },
    Session: {getActiveUser: () => ({getEmail: () => active}), getEffectiveUser: () => ({getEmail: () => 'editor@example.com'})},
    SpreadsheetApp: {openById() {events.push('openSheet'); return {getSheetByName: () => sheet};}},
    HtmlService: {
      createTemplateFromFile(name) {events.push('template'); return {evaluate: () => result(name)};},
      createHtmlOutput: result
    }
  });
  vm.runInContext(source, app);

  assert.throws(() => app.doGet(), error => error === nativePrompt);
  assert.deepEqual(events, ['requireScopes']);
  const id = '70ba11f6-af10-4036-96f2-b8a4d91a7831';
  const rpcs = [
    () => app.loadStudio(true), () => app.submitStudio({}), () => app.retryStudio(id),
    () => app.cancelStudio(id), () => app.stopRenderStudio(id),
    () => app.setStudioViewPreference(id, 'hidden', true)
  ];
  for (const rpc of rpcs) assert.throws(rpc, error => error.kuraCode === 'CONSENT');
  assert.ok(!events.includes('openSheet'));

  events.length = 0;
  status = 'NOT_REQUIRED';
  assert.equal(app.doGet().content, 'Studio');
  assert.deepEqual(events, ['requireScopes','consentStatus','openSheet','template']);

  events.length = 0;
  writable = false;
  assert.match(app.doGet().content, /EDIT\/CAN_EDIT/);
  for (const rpc of rpcs) assert.throws(rpc, error => error.kuraCode === 'EDIT');
  assert.ok(!events.includes('template'));

  active = 'different@example.com';
  writable = true;
  events.length = 0;
  assert.match(app.doGet().content, /EXECUTION\/IDENTITY/);
  for (const rpc of rpcs) assert.throws(rpc, error => error.kuraCode === 'EXECUTION');
  assert.ok(!events.includes('openSheet'));
});
