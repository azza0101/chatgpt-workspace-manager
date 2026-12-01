const KURA_SHEET_ID_ = '18Vm1I1SIF5IS3XN3CjKsuZ8rFn6tUre0Byob3P9TlHc';

const KURA_FIELDS_ = {
  id: 'ID richiesta', scene: 'Scena', brief: 'Brief', srt: 'SRT',
  reference: 'Reference Drive', format: 'Formato', duration: 'Durata (s)',
  seed: 'Seed', parent: 'Versione di partenza', feedback: 'Feedback',
  status: 'Stato', versionId: 'ID versione', actualSeed: 'Seed effettivo',
  video: 'Video Drive', error: 'Errore', version: 'Versione', prompt: 'Prompt già pronto'
};
const KURA_FORMATS_ = ['9:16', '16:9', '1:1'];

const KURA_SCOPES_ = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/userinfo.email'
];
const KURA_ACCESS_ = {
  CONSENT: ['Completa i permessi Google', 'Per aprire il portale servono l’identità Google e l’accesso a Fogli Google. Dopo aver autorizzato entrambi, riapri questo link.'],
  IDENTITY: ['Account da verificare', 'Google non ha comunicato l’identità dell’account. Riapri il portale con l’account Google usato per il foglio KURA.'],
  EXECUTION: ['Configurazione del portale', 'L’account di esecuzione è diverso da quello collegato. Segnala questo messaggio al proprietario del portale.'],
  FILE: ['Impossibile aprire il foglio KURA', 'Verifica che l’account in uso possa aprire il foglio KURA, quindi riprova.'],
  STRUCTURE: ['Verifica il registro KURA', 'Il proprietario deve controllare la scheda Richieste e la sua intestazione Scena.'],
  EDIT: ['Serve il permesso di modifica', 'Per usare il portale serve il ruolo Editor sul foglio KURA e il permesso di scrivere nella coda.'],
  SERVICE: ['Verifica momentaneamente indisponibile', 'Riprova tra poco. Se il problema continua, segnala il codice mostrato al proprietario.']
};

function kuraAccessError_(code, stage, url) {
  console.warn('KURA access ' + code + '/' + stage);
  const error = new Error(KURA_ACCESS_[code][1] + ' (' + code + '/' + stage + ')');
  error.kuraCode = code;
  error.kuraStage = stage;
  // The link stays in this execution and is shown only to the same visitor.
  if (url && /^https:\/\/(accounts|script)\.google\.com\//i.test(url) && !/[\\\x00-\x20\x7f]/.test(url)) error.kuraConsentUrl = url;
  return error;
}

function kuraEscapeHtml_(value) {
  const repl = {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'};
  return String(value).replace(/[&<>"']/g, ch => repl[ch]);
}

function doGet() {
  try {
    kuraSheetForUser_();
  } catch (problem) {
    const error = problem && problem.kuraCode ? problem : kuraAccessError_('SERVICE', 'START');
    const title = KURA_ACCESS_[error.kuraCode][0];
    const action = error.kuraConsentUrl ? '<p><a target="_top" rel="noreferrer" href="' +
      kuraEscapeHtml_(error.kuraConsentUrl) + '">Rivedi i permessi su Google</a></p>' : '';
    const html = '<main lang="it" style="max-width:36rem;margin:10vh auto;padding:1.5rem;font:1rem/1.6 system-ui;color:#20302a"><h1>' +
      kuraEscapeHtml_(title) + '</h1><p>' + kuraEscapeHtml_(KURA_ACCESS_[error.kuraCode][1]) + '</p>' +
      action + '<small>Codice ' + kuraEscapeHtml_(error.kuraCode + '/' + error.kuraStage) + '</small></main>';
    return HtmlService.createHtmlOutput(html).setTitle(title).addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  return HtmlService.createTemplateFromFile('Studio').evaluate()
    .setTitle('KURA Studio')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function kuraSheetForUser_() {
  let stage = 'CONSENT';
  try {
    const consent = ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL, KURA_SCOPES_);
    const status = consent.getAuthorizationStatus();
    if (status === ScriptApp.AuthorizationStatus.REQUIRED)
      throw kuraAccessError_('CONSENT', stage, consent.getAuthorizationUrl());
    if (status !== ScriptApp.AuthorizationStatus.NOT_REQUIRED)
      throw kuraAccessError_('SERVICE', stage);

    stage = 'IDENTITY';
    const active = String(Session.getActiveUser().getEmail() || '').trim().toLowerCase();
    const effective = String(Session.getEffectiveUser().getEmail() || '').trim().toLowerCase();
    if (!active || !effective) throw kuraAccessError_('IDENTITY', stage);
    if (active !== effective) throw kuraAccessError_('EXECUTION', stage);

    stage = 'OPEN';
    const spreadsheet = SpreadsheetApp.openById(KURA_SHEET_ID_);
    stage = 'STRUCTURE';
    const sheet = spreadsheet.getSheetByName('Richieste');
    if (!sheet || sheet.getLastColumn() < 1) throw kuraAccessError_('STRUCTURE', stage);
    const labels = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
    const column = labels.indexOf('Scena') + 1;
    if (!column || labels.lastIndexOf('Scena') !== column - 1) throw kuraAccessError_('STRUCTURE', stage);

    stage = 'CAN_EDIT';
    const row = Math.min(sheet.getLastRow() + 1, sheet.getMaxRows());
    if (!sheet.getRange(row, column).canEdit()) throw kuraAccessError_('EDIT', stage);
    return sheet;
  } catch (error) {
    if (error && error.kuraCode) throw error;
    throw kuraAccessError_(stage === 'OPEN' ? 'FILE' : 'SERVICE', stage);
  }
}

function kuraTable_(sheet) {
  if (sheet.getLastColumn() < 1) throw new Error('Scheda Richieste non disponibile.');
  const labels = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
  const index = {};
  for (const key of Object.keys(KURA_FIELDS_)) {
    const label = KURA_FIELDS_[key];
    const col = labels.indexOf(label);
    if (col >= 0 && labels.lastIndexOf(label) !== col)
      throw new Error('Intestazione duplicata nel foglio: ' + label);
    if (col < 0 && key !== 'prompt')
      throw new Error('Colonna mancante nel foglio: ' + label);
    index[key] = col;
  }
  return {sheet, index, width: Math.max(...Object.values(index)) + 1};
}

function kuraVideoLink_(value, rich, formula) {
  let raw = String(value || '').trim();
  if (!/^https:\/\//i.test(raw) && rich) {
    raw = rich.getLinkUrl() || '';
    if (!raw) {
      const linked = rich.getRuns().find(run => run.getLinkUrl());
      if (linked) raw = linked.getLinkUrl();
    }
  }
  if (!raw || !/^https:\/\//i.test(raw)) {
    const link = String(formula || '').match(/^=HYPERLINK\s*\(\s*"([^"]+)"/i);
    raw = link ? link[1] : '';
  }
  return /^https:\/\/(drive|docs)\.google\.com\//i.test(raw) ? raw : '';
}

function kuraComfyStatus_(spreadsheet) {
  const unknown = (detail, checkedAt = null) => ({state: 'unknown', checkedAt, detail});
  try {
    const tab = spreadsheet.getSheetByName('Stato servizi');
    if (!tab) return unknown('In attesa del monitor sul PC.');
    const [value, checkedAt] = tab.getRange('A2:B2').getValues()[0];
    if (checkedAt === '' && value === '') return unknown('In attesa del primo controllo dal PC.');
    if (!Number.isSafeInteger(checkedAt) || checkedAt <= 0)
      return unknown('Orario del controllo non valido.');
    const age = Date.now() - checkedAt;
    if (age < -15000) return unknown('Verifica l’orologio del PC.');
    if (age >= 240000) return unknown('Il PC non invia aggiornamenti recenti.', checkedAt);
    if (value === 'online') return {state: value, checkedAt, detail: 'ComfyUI risponde al controllo del PC.'};
    if (value === 'offline') return {state: value, checkedAt, detail: 'Il PC non riesce a contattare ComfyUI.'};
    return unknown('Il PC non ha riconosciuto una risposta valida di ComfyUI.', checkedAt);
  } catch (error) {
    return unknown('Impossibile leggere lo stato dal foglio.');
  }
}

function loadStudio() {
  const {sheet, index, width} = kuraTable_(kuraSheetForUser_());
  const jobs = [];
  const lastRow = sheet.getLastRow();
  // Bounded payload on each UI refresh. The full version history stays in Richieste.
  const first = Math.max(2, lastRow - 59);
  if (lastRow >= first) {
    const count = lastRow - first + 1;
    const rows = sheet.getRange(first, 1, count, width).getDisplayValues();
    const links = sheet.getRange(first, index.video + 1, count, 1);
    const rich = links.getRichTextValues();
    const formulas = links.getFormulas();
    rows.forEach((row, n) => {
      const job = {};
      Object.keys(index).forEach(key => { job[key] = index[key] >= 0 ? row[index[key]] : ''; });
      if (!job.scene || /^test completato\b/i.test(job.status)) return;
      job.video = kuraVideoLink_(job.video, rich[n][0], formulas[n][0]);
      jobs.push(job);
    });
  }
  return {jobs: jobs.reverse(), formats: KURA_FORMATS_, promptReady: index.prompt >= 0,
    comfy: kuraComfyStatus_(sheet.getParent())};
}

function findKuraRow_(sheet, col, value) {
  if (!value || sheet.getLastRow() < 2) return null;
  const cell = sheet.getRange(2, col + 1, sheet.getLastRow() - 1, 1)
    .createTextFinder(value).useRegularExpression(false).matchEntireCell(true)
    .matchCase(true).findNext();
  return cell ? cell.getRow() : null;
}

function kuraRequest_(input) {
  if (!input || typeof input !== 'object') throw new Error('Richiesta vuota.');
  const req = {};
  const keys = ['id', 'scene', 'brief', 'srt', 'reference', 'format', 'duration',
    'seed', 'parent', 'feedback', 'prompt'];
  keys.forEach(key => {
    const raw = input[key] == null ? '' : String(input[key]);
    if (raw.length > 50000) throw new Error('Il campo ' + KURA_FIELDS_[key] + ' supera 50.000 caratteri.');
    req[key] = ['brief', 'srt', 'prompt', 'feedback'].includes(key) ? raw : raw.trim();
  });
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(req.id))
    throw new Error('ID invio non valido. Riapri la schermata.');
  if (!req.scene) throw new Error('Inserisci il nome della scena.');
  if (!req.parent && !req.prompt.trim() && !req.brief.trim() && !req.srt.trim())
    throw new Error('Inserisci un brief, un SRT o un prompt pronto.');
  if (req.format && !KURA_FORMATS_.includes(req.format)) throw new Error('Formato non valido.');
  req.duration = req.duration.replace(',', '.');
  if (req.duration && (!/^\d+(?:\.\d+)?$/.test(req.duration) ||
      !Number.isFinite(Number(req.duration)) || Number(req.duration) <= 0))
    throw new Error('Inserisci una durata positiva in secondi.');
  if (req.seed && !/^\d+$/.test(req.seed)) throw new Error('Il seed deve essere un intero positivo o zero.');
  if (req.prompt.trim()) {
    const lines = req.prompt.replace(/\r\n?/g, '\n').trim().split('\n');
    if (lines[0].trim() !== 'GLOBAL' || !lines.some(line => /^EVENT\s+/.test(line)))
      throw new Error('Controlla il prompt pronto: servono GLOBAL sulla prima riga e una o più righe EVENT.');
  }
  return req;
}

// Write inputs as literal rich text, including multiline SRT and numeric-looking seeds.
// Queue visibility is committed separately so a watcher never reads half a submission.
function writeKuraText_(cell, text) {
  if (text === '') {
    cell.clearContent();
    return;
  }
  cell.setRichTextValue(SpreadsheetApp.newRichTextValue().setText(text).build());
}

function submitStudio(input) {
  const authorizedSheet = kuraSheetForUser_();
  const req = kuraRequest_(input);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const {sheet, index} = kuraTable_(authorizedSheet);
    if (req.prompt.trim() && index.prompt < 0)
      throw new Error('Manca la colonna Prompt già pronto. La richiesta non è stata inviata.');
    let row = findKuraRow_(sheet, index.id, req.id);
    if (row) {
      const status = sheet.getRange(row, index.status + 1).getDisplayValue().trim();
      if (status && status !== 'Bozza') return {id: req.id, status};
    }
    if (req.parent && !findKuraRow_(sheet, index.versionId, req.parent))
      throw new Error('La versione di partenza non è presente nel foglio.');
    if (!row) {
      row = Math.max(2, sheet.getLastRow() + 1);
      if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 1);
      writeKuraText_(sheet.getRange(row, index.id + 1), req.id);
    }
    const statusCell = sheet.getRange(row, index.status + 1);
    statusCell.setValue('Bozza');
    Object.keys(req).forEach(key => {
      if (key === 'id' || index[key] < 0) return;
      const cell = sheet.getRange(row, index[key] + 1);
      if (key === 'format') {
        // Sheets can interpret an aspect ratio such as 9:16 as a time.
        cell.setNumberFormat('@').setValue(req.format);
      } else {
        writeKuraText_(cell, req[key]);
      }
    });
    SpreadsheetApp.flush();
    if (req.format && sheet.getRange(row, index.format + 1).getValue() !== req.format)
      throw new Error('Il foglio non ha conservato il formato video come testo. La richiesta è ancora in bozza.');
    statusCell.setValue('Da elaborare');
    SpreadsheetApp.flush();
    return {id: req.id, status: 'Da elaborare'};
  } finally {
    lock.releaseLock();
  }
}
