'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const A = '70ba11f6-af10-4036-96f2-b8a4d91a7831';
const B = '9b4ef0fb-a767-4e59-bdba-50f573d88a6d';
const code = fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8');

function fixture() {
  const app = vm.createContext({
    SpreadsheetApp: {flush() {}},
    LockService: {getScriptLock: () => ({waitLock() {}, releaseLock() {}})}
  });
  vm.runInContext(code, app);
  const fields = vm.runInContext('Object.entries(KURA_FIELDS_)', app);
  const sheetRows = [fields.map(pair => pair[1]).concat(['Stop render'])];
  const idColumn = sheetRows[0].indexOf('ID richiesta');
  const k = sheetRows[0].indexOf('Stato');
  for (const id of [A, B]) {
    const row = Array(sheetRows[0].length).fill('');
    row[idColumn] = id;
    row[k] = 'Render in corso';
    row[sheetRows[0].indexOf('Scena')] = id === A ? 'A' : 'B';
    row[sheetRows[0].indexOf('Stop render')] = 'Disponibile'; // superseded v1 signal
    sheetRows.push(row);
  }
  const logs = [];
  let log;
  const hooks = {};
  function range(rows, r, c, h = 1, w = 1) {
    const matrix = fn => Array.from({length:h}, (_,i) =>
      Array.from({length:w}, (_,j) => fn(rows[r + i - 1]?.[c + j - 1] ?? '')));
    return {
      getDisplayValues: () => matrix(String),
      getDisplayValue: () => String(rows[r-1]?.[c-1] ?? ''),
      setValue: v => { (rows[r-1] ??= [])[c-1] = v; },
      getRichTextValues: () => matrix(() => null), getFormulas: () => matrix(() => ''),
      createTextFinder(value) {
        const finder = {
          useRegularExpression: () => finder, matchEntireCell: () => finder, matchCase: () => finder,
          findAll() {
            const cells = [];
            for (let i = 0; i < h; i++) if (rows[r+i-1]?.[c-1] === value) cells.push({getRow: () => r+i});
            hooks.afterLookup?.();
            return cells;
          }
        };
        return finder;
      }
    };
  }
  const book = {
    getSheetByName: name => name === 'Registro stop' ? log : null,
    insertSheet() {
      log = {
        getLastRow: () => logs.length, getName: () => 'Registro stop',
        getRange: (...args) => range(logs, ...args),
        appendRow(event) { hooks.beforeAppend?.();logs.push(event); }
      };
      return log;
    }
  };
  app.kuraSheetForUser_ = () => ({
    getParent: () => book, getLastColumn: () => sheetRows[0].length,
    getLastRow: () => sheetRows.length, getRange: (...args) => range(sheetRows,...args)
  });
  const job = id => app.loadStudio().jobs.find(j => j.id === id);
  return {app, rows:sheetRows, k, logs, hooks, job};
}

test('Handshake, double click and row reorder before and after the identity check', () => {
  const {app, rows, k, logs, hooks, job} = fixture();
  assert.equal(job(A).renderStop, '');
  assert.throws(() => app.stopRenderStudio(A));
  assert.deepEqual(logs, []);
  assert.equal(app.inizializzaRegistroStop_(), 'Registro stop');
  app.inizializzaRegistroStop_();
  logs.push(['v1|'+A+'|offerto'], ['v1|'+B+'|offerto']);
  rows[1][k] = 'In lavorazione';
  assert.equal(job(A).status, 'Render in corso');
  hooks.afterLookup = () => { [rows[1],rows[2]]=[rows[2],rows[1]]; delete hooks.afterLookup; };
  assert.throws(() => app.stopRenderStudio(A), /posizione/);
  hooks.beforeAppend = () => { [rows[1],rows[2]]=[rows[2],rows[1]]; delete hooks.beforeAppend; };
  assert.equal(app.stopRenderStudio(A).renderStop, 'Richiesto');
  assert.equal(app.stopRenderStudio(A).renderStop, 'Richiesto');
  assert.equal(logs.filter(([v]) => v.endsWith('|richiesto')).length, 1);
  assert.equal(job(A).renderStop, 'Richiesto');
  assert.equal(job(B).renderStop, 'Disponibile');
  rows.push(rows[1].slice());
  assert.throws(() => app.stopRenderStudio(A), /duplicato/);
  assert.equal(job(A).renderStop, '');
});

test('Terminal evidence, reordered events and completion racing ahead of an append', () => {
  const {app, rows, k, logs, hooks, job} = fixture();
  app.inizializzaRegistroStop_();
  logs.push(['v1|'+A+'|offerto'],['v1|'+B+'|offerto']);
  hooks.beforeAppend = () => {logs.push(['v1|'+A+'|chiuso']); rows[1][k]='Pronto';};
  app.stopRenderStudio(A);
  assert.equal(job(A).status, 'Pronto');
  assert.equal(job(A).renderStop, 'Non eseguito');
  logs.push(['v1|'+B+'|interrotto'],['v1|'+B+'|richiesto'],['v1|'+B+'|offerto']);
  assert.equal(job(B).status,'Interrotta');
  assert.equal(job(B).renderStop,'Confermato');
  for (const status of ['Caricamento su Drive', 'Pronto', 'Errore']) {
    rows[2][k] = status;
    assert.equal(job(B).status, status);
    assert.equal(job(B).renderStop, 'Non eseguito');
  }
  rows[2][k]='Render in corso';
  logs.push(['v1|'+B+'|chiuso']);
  assert.equal(job(B).renderStop, 'Non eseguito');
  assert.notEqual(job(B).status, 'Interrotta');
});
