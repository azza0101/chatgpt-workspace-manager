/** @OnlyCurrentDoc */

const KURA_FIELDS_ = {
  id: 'ID richiesta', scene: 'Scena', brief: 'Brief', srt: 'SRT',
  reference: 'Reference Drive', format: 'Formato', duration: 'Durata (s)',
  seed: 'Seed', parent: 'Versione di partenza', feedback: 'Feedback',
  status: 'Stato', versionId: 'ID versione', actualSeed: 'Seed effettivo',
  video: 'Video Drive', error: 'Errore', version: 'Versione', prompt: 'Prompt già pronto'
};
const KURA_FORMATS_ = ['9:16', '16:9', '1:1'];

function onOpen() {
  SpreadsheetApp.getUi().createMenu('KURA Studio')
    .addItem('Apri studio', 'openKuraStudio').addToUi();
}

function openKuraStudio() {
  const panel = HtmlService.createHtmlOutputFromFile('Studio')
    .setWidth(1160).setHeight(780);
  SpreadsheetApp.getUi().showModalDialog(panel, 'KURA Studio');
}

function kuraTable_() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Richieste');
  if (!sheet || sheet.getLastColumn() < 1) throw new Error('Scheda Richieste non disponibile.');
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

function loadStudio() {
  const {sheet, index, width} = kuraTable_();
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
  return {jobs: jobs.reverse(), formats: KURA_FORMATS_, promptReady: index.prompt >= 0};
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
  const req = kuraRequest_(input);
  const lock = LockService.getDocumentLock();
  lock.waitLock(10000);
  try {
    const {sheet, index} = kuraTable_();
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
      if (key !== 'id' && index[key] >= 0) writeKuraText_(sheet.getRange(row, index[key] + 1), req[key]);
    });
    SpreadsheetApp.flush();
    statusCell.setValue('Da elaborare');
    SpreadsheetApp.flush();
    return {id: req.id, status: 'Da elaborare'};
  } finally {
    lock.releaseLock();
  }
}
