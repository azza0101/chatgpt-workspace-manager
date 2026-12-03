const KURA_SHEET_ID_ = '18Vm1I1SIF5IS3XN3CjKsuZ8rFn6tUre0Byob3P9TlHc';

const KURA_FIELDS_ = {
  id: 'ID richiesta', scene: 'Scena', brief: 'Brief', srt: 'SRT',
  reference: 'Reference Drive', format: 'Formato', duration: 'Durata (s)',
  seed: 'Seed', parent: 'Versione di partenza', feedback: 'Feedback',
  status: 'Stato', versionId: 'ID versione', actualSeed: 'Seed effettivo',
  video: 'Video Drive', error: 'Errore', version: 'Versione', prompt: 'Prompt già pronto',
  retryOf: 'Riprova di', selection: 'Selezione istruzioni'
};
const KURA_STOP_TAB_ = 'Registro stop';
const KURA_STOP_HEADER_ = 'Evento stop v1';
const KURA_REQUEST_UUID_ = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KURA_INPUTS_ = ['scene', 'brief', 'srt', 'reference', 'format', 'duration', 'seed', 'parent', 'feedback', 'prompt'];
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
    .setFaviconUrl('https://raw.githubusercontent.com/azza0101/kura-studio/22ccaca9ba849bdb3596cd289d9153ff656b5af3/assets/kura-favicon.png')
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
    if (col < 0 && !['prompt', 'retryOf', 'selection'].includes(key))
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

function studioSummaryRows_(sheet, index, count, width) {
  const rows = Array.from({length: count}, () => Array(width).fill(''));
  // The lists only need version summaries. Leave creative inputs on the sheet.
  const fields = ['id', 'scene', 'format', 'duration', 'seed', 'parent', 'feedback', 'status',
    'versionId', 'actualSeed', 'video', 'error', 'version', 'retryOf', 'selection'];
  const cols = fields.map(key => index[key]).filter(col => col >= 0).sort((a, b) => a - b);
  for (let offset = 0; offset < cols.length;) {
    const first = cols[offset++];
    let last = first;
    while (offset < cols.length && cols[offset] === last + 1) last = cols[offset++];
    const block = sheet.getRange(2, first + 1, count, last - first + 1).getDisplayValues();
    block.forEach((values, i) => values.forEach((value, j) => { rows[i][first + j] = value; }));
  }
  return rows;
}

function kuraUniqueIndex_(jobs, key) {
  const index = new Map();
  jobs.forEach(job => {
    const id = job[key];
    if (id) index.set(id, index.has(id) ? null : job);
  });
  return index;
}

function kuraRoots_(jobs, byId, predecessor) {
  const roots = new Map();
  function ownKey(job) {
    if (byId.get(job.id) === job) return job.id;
    let fallback = 'kura-row:' + job.submissionOrder;
    while (byId.has(fallback)) fallback = '@' + fallback;
    return fallback;
  }
  jobs.forEach(job => {
    if (roots.has(job)) return;
    const path = [], positions = new Map();
    let current = job, root;
    while (current && !roots.has(current)) {
      if (positions.has(current)) {
        // A malformed cycle in a manually edited sheet must not block the whole archive.
        const cycle = path.slice(positions.get(current));
        const first = cycle.reduce((a, b) => a.submissionOrder < b.submissionOrder ? a : b);
        root = ownKey(first);
        break;
      }
      positions.set(current, path.length);
      path.push(current);
      const parent = predecessor(current);
      if (!parent) { root = ownKey(current); break; }
      current = parent;
    }
    if (!root) root = roots.get(current);
    path.forEach(item => roots.set(item, root));
  });
  return roots;
}

function studioFailureCode_(raw) {
  const message = String(raw || '').slice(0, 8000);
  const instructionCode = message.match(/\bISTRUZIONI_(?:SNAPSHOT|FORMATO|MODALITA|STILE|PREPARATORE|RELAY|OMNI)\b/);
  if (instructionCode) return instructionCode[0];
  if (/formato (?:video )?non valido|invalid (?:aspect ratio|video format)/i.test(message)) return 'KURA-FORMATO';
  if (/cuda(?: error:)? out of memory|cuda\.OutOfMemoryError|torch\.OutOfMemoryError/i.test(message)) return 'KURA-VRAM';
  const unavailable = /connection refused|ECONNREFUSED|WinError 10061|offline|non raggiungibile/i.test(message);
  if (unavailable && /ComfyUI|(?:localhost|127\.0\.0\.1):8188\b/i.test(message)) return 'KURA-COMFY';
  if (unavailable && /Kura Studio|(?:localhost|127\.0\.0\.1):7860\b/i.test(message)) return 'KURA-STUDIO';
  if (/(?:drive.{0,35}(?:upload|caricamento)|(?:upload|caricamento).{0,35}drive)/i.test(message) &&
      /errore|fallit|impossibile|failed|forbidden|denied|quota|insufficient/i.test(message)) return 'KURA-DRIVE';
  return 'KURA-LAVORO';
}

const KURA_VIEW_PREFIX_ = 'studio.view.v1.';
const KURA_TEAM_VIEW_PREFIX_ = 'studio.team.view.v1.';
const KURA_VERSION_VIEW_PREFIX_ = 'studio.team.version.v1.';
const KURA_VIEW_MIGRATED_ = 'studio.team.migrated.v1';

function kuraViewEntry_(key, prefix) {
  if (!key.startsWith(prefix)) return null;
  const parts = key.slice(prefix.length).split('.');
  if (parts.length !== 2 || !['hidden','favorite'].includes(parts[0]) || !KURA_REQUEST_UUID_.test(parts[1])) return null;
  return parts;
}

function kuraMigrateView_(shared) {
  const personal = PropertiesService.getUserProperties();
  if (personal.getProperty(KURA_VIEW_MIGRATED_) === '1') return;
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    if (personal.getProperty(KURA_VIEW_MIGRATED_) === '1') return;
    const team = shared.getProperties(), old = personal.getProperties(), additions = {};
    for (const [key,value] of Object.entries(old)) {
      const parsed = kuraViewEntry_(key, KURA_VIEW_PREFIX_);
      if (value !== '1' || !parsed) continue;
      const target = KURA_TEAM_VIEW_PREFIX_ + parsed.join('.');
      if (!Object.prototype.hasOwnProperty.call(team,target)) additions[target] = '1';
    }
    if (Object.keys(additions).length) shared.setProperties(additions,false);
    personal.setProperty(KURA_VIEW_MIGRATED_,'1');
  } finally {
    lock.releaseLock();
  }
}

function kuraViewPreferences_(firstRead) {
  const shared = PropertiesService.getScriptProperties();
  if (firstRead) kuraMigrateView_(shared);
  const result = {favorite: [], hidden: [], versionFavorite: [], versionHidden: []};
  for (const [key,value] of Object.entries(shared.getProperties())) {
    const parsed = kuraViewEntry_(key, KURA_TEAM_VIEW_PREFIX_);
    if (value === '1' && parsed) result[parsed[0]].push(parsed[1]);
    const version=kuraViewEntry_(key,KURA_VERSION_VIEW_PREFIX_);
    if(value==='1'&&version)result[version[0]==='favorite'?'versionFavorite':'versionHidden'].push(version[1]);
  }
  return result;
}

function setStudioViewPreference(id, kind, enabled) {
  if (typeof id !== 'string' || !KURA_REQUEST_UUID_.test(id) ||
      !['favorite','hidden'].includes(kind) || typeof enabled !== 'boolean')
    throw new Error('Preferenza non valida.');
  return withKuraQueue_(table => {
    kuraActionRow_(table, id);
    // Explicit removals survive lazy migration from another member's older view.
    PropertiesService.getScriptProperties().setProperty(KURA_TEAM_VIEW_PREFIX_ + kind + '.' + id, enabled ? '1' : '0');
    return enabled;
  });
}

function setStudioVersionPreference(id,kind,enabled) {
  if(typeof id!=='string'||!KURA_REQUEST_UUID_.test(id)||!['favorite','hidden'].includes(kind)||typeof enabled!=='boolean')throw Error('Preferenza versione non valida.');
  return withKuraQueue_(table=>{
    const row=kuraActionRow_(table,id);
    if(enabled&&table.sheet.getRange(row,table.index.status+1).getDisplayValue()!=='Pronto')throw Error('Puoi selezionare soltanto un video pronto.');
    const props=PropertiesService.getScriptProperties(),key=KURA_VERSION_VIEW_PREFIX_+kind+'.'+id;
    if(enabled)props.setProperty(key,'1');else props.deleteProperty(key);
    return enabled;
  });
}

// Match the two participating accounts on the server. Only the colleague's first name reaches the page.
const KURA_PRESENCE_USERS_ = [
  {name: 'Giacomo', account: '9lhpbjSWRtQTDoERo6FDS7nvASjCSQLG_zUCPjYnEKo='},
  {name: 'Kiwi', account: '6hOtaS79VvI_MTuX_x316hYJV09bKfijkmOUZx88kkk='}
];
const KURA_PRESENCE_SECONDS_ = 90;

function kuraTeamPresence_() {
  let peer;
  try {
    const email = Session.getActiveUser().getEmail().trim().toLowerCase();
    const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, email);
    const account = Utilities.base64EncodeWebSafe(digest);
    const self = KURA_PRESENCE_USERS_.find(person => person.account === account);
    if (!self) return null;
    peer = KURA_PRESENCE_USERS_.find(person => person !== self);
    const cache = CacheService.getScriptCache();
    const now = Date.now();
    const ttlMs = KURA_PRESENCE_SECONDS_ * 1000;
    const prefix = 'studio.presence.v1.';
    cache.put(prefix + self.name, String(now + ttlMs), KURA_PRESENCE_SECONDS_);
    const expiresAt = Number(cache.get(prefix + peer.name));
    const remainingMs = Math.max(0, Math.min(ttlMs, expiresAt - now)) || 0;
    return {name: peer.name, online: remainingMs > 0, remainingMs};
  } catch (_) {
    // A temporary problem with presence must not interrupt the job list.
    return peer ? {name: peer.name, online: null, remainingMs: 0} : null;
  }
}

function kuraQueuedWithInstructions_(id) {
  return 'Da elaborare · Istruzioni · ' + id;
}

function kuraDisplayQueueStatus_(status, id) {
  if (status === kuraQueuedWithInstructions_(id)) return 'Da elaborare';
  if (status === 'In lavorazione · ' + id) return 'In lavorazione';
  return status;
}

function loadStudio(includeViewPreferences) {
  const {sheet, index, width} = kuraTable_(kuraSheetForUser_());
  const journal = readKuraStopLog_(sheet.getParent());
  const count = Math.max(0, sheet.getLastRow() - 1);
  const jobs = [];
  if (count) {
    const rows = studioSummaryRows_(sheet, index, count, width);
    const links = sheet.getRange(2, index.video + 1, count, 1);
    const rich = links.getRichTextValues();
    const formulas = links.getFormulas();
    rows.forEach((row, n) => {
      const job = {submissionOrder: n + 2};
      Object.keys(index).forEach(key => { job[key] = index[key] >= 0 ? row[index[key]] : ''; });
      if (!job.scene || /^test completato\b/i.test(job.status)) return;
      if (job.status === 'Errore') job.errorCode = studioFailureCode_(job.error);
      // Worker messages may contain absolute paths, payloads and credentials.
      delete job.error;
      if (job.selection) {
        try {
          const item = JSON.parse(job.selection);
          job.instruction = {name:item.name || '',version:item.version || null,source:item.mode,
            revisionId:item.revisionId || null,format:item.format || null};
        } catch (_) { job.instruction = {source:'unreadable'}; }
      }
      delete job.selection;
      job.status = kuraDisplayQueueStatus_(job.status,job.id);
      job.video = kuraVideoLink_(job.video, rich[n][0], formulas[n][0]);
      const number = /^V?\s*([1-9]\d*)$/i.exec(job.version.trim());
      job.versionNumber = number && Number.isSafeInteger(Number(number[1])) ? Number(number[1]) : null;
      jobs.push(job);
    });
  }
  // A retry refers to a request ID. A creative revision refers to a version ID.
  const byId = kuraUniqueIndex_(jobs, 'id');
  const byVersion = kuraUniqueIndex_(jobs, 'versionId');
  const retryParent = job => byId.get(job.retryOf);
  const attempts = kuraRoots_(jobs, byId, retryParent);
  const families = kuraRoots_(jobs, byId, job => retryParent(job) || byVersion.get(job.parent));
  const retried = new Map();
  jobs.forEach(job => {
    if (job.retryOf && job.id && job.status && job.status !== 'Bozza') retried.set(job.retryOf, job.id);
  });
  jobs.forEach(job => {
    job.retriedBy = retried.get(job.id) || '';
    job.familyRoot = families.get(job);
    job.attemptRoot = attempts.get(job);
    const events = journal.events.get(job.id);
    const addressable = journal.log && KURA_REQUEST_UUID_.test(job.id) && byId.get(job.id) === job;
    job.renderStop = addressable ? kuraStopMarker_(events, job.status) : '';
    job.status = kuraStopDisplayStatus_(job.status, job.renderStop, events);
    // A v10 PC ignores early intents. Forward an existing click only when that PC
    // has published its own offer. stopRenderStudio checks the live UUID and state.
    if (job.renderStop === 'Richiesto' && events.has('intento') &&
        events.has('offerto') && !events.has('richiesto')) {
      try { stopRenderStudio(job.id); }
      catch (_) { /* The next read observes completion or retries a transient failure. */ }
    }
  });
  let viewPreferences;
  if (includeViewPreferences === true || includeViewPreferences === 'shared') {
    try { viewPreferences = kuraViewPreferences_(includeViewPreferences === true); }
    catch (_) { viewPreferences = null; }
  }
  return {jobs: jobs.reverse(), viewPreferences: viewPreferences || null, formats: KURA_FORMATS_, promptReady: index.prompt >= 0, instructionSelectionReady: index.selection >= 0,
    comfy: kuraComfyStatus_(sheet.getParent()), presence: kuraTeamPresence_()};
}

function findKuraRow_(sheet, col, value, unique = false) {
  if (!value || sheet.getLastRow() < 2) return null;
  const finder = sheet.getRange(2, col + 1, sheet.getLastRow() - 1, 1)
    .createTextFinder(value).useRegularExpression(false).matchEntireCell(true)
    .matchCase(true);
  if (unique) {
    const cells = finder.findAll();
    if (cells.length > 1) throw new Error('Identificativo duplicato nel foglio. Controlla la coda prima di riprovare.');
    return cells.length ? cells[0].getRow() : null;
  }
  const cell = finder.findNext();
  return cell ? cell.getRow() : null;
}

function kuraReferenceError_(value) {
  const text = String(value == null ? '' : value).trim();
  if (!text) return '';
  // Raw IDs are supported by the Windows watcher (including historical/manual requests).
  if (/^[A-Za-z0-9_-]{10,}$/.test(text)) return '';
  const link = /^https:\/\/(drive\.google\.com|docs\.google\.com)(\/[^?\s#]*)?(?:\?([^#\s]*))?(?:#[^\s]*)?$/i.exec(text);
  if (!link) return 'Incolla il link HTTPS di una singola immagine su Google Drive, oppure lascia il campo vuoto.';
  const path = link[2] || '/', query = link[3] || '';
  if (/(?:^|\/)folders(?:\/|$)/i.test(path))
    return 'Hai incollato il link di una cartella Drive. Apri una singola immagine PNG/JPG, copia il suo link oppure lascia il campo vuoto per usare la reference KURA predefinita.';
  if (link[1].toLowerCase() === 'drive.google.com' &&
      /^\/(?:u\/\d+\/)?file\/(?:u\/\d+\/)?d\/[A-Za-z0-9_-]{10,}(?:\/(?:view|preview|edit))?\/?$/i.test(path)) return '';
  if (/^\/(?:open|uc|thumbnail)\/?$/.test(path) && /(?:^|&)id=[A-Za-z0-9_-]{10,}(?:&|$)/.test(query)) return '';
  return 'Il link non identifica un singolo file immagine di Drive. Copia il link dalla singola immagine, non dalla cartella o da un documento.';
}

function kuraRequest_(input) {
  if (!input || typeof input !== 'object') throw new Error('Richiesta vuota.');
  const req = {};
  ['id', ...KURA_INPUTS_].forEach(key => {
    const raw = input[key] == null ? '' : String(input[key]);
    if (raw.length > 50000) throw new Error('Il campo ' + KURA_FIELDS_[key] + ' supera 50.000 caratteri.');
    req[key] = ['brief', 'srt', 'prompt', 'feedback'].includes(key) ? raw : raw.trim();
  });
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(req.id))
    throw new Error('ID invio non valido. Riapri la schermata.');
  if (!req.scene) throw new Error('Inserisci il nome della scena.');
  const referenceError = kuraReferenceError_(req.reference);
  if (referenceError) throw new Error(referenceError);
  if (!req.parent && !req.prompt.trim() && !req.brief.trim() && !req.srt.trim())
    throw new Error('Inserisci un brief, un SRT o un prompt pronto.');
  if (req.format && !KURA_FORMATS_.includes(req.format)) throw new Error('Formato non valido.');
  req.duration = req.duration.replace(',', '.');
  if (req.duration && (!/^\d+(?:\.\d+)?$/.test(req.duration) ||
      !Number.isFinite(Number(req.duration)) || Number(req.duration) <= 0))
    throw new Error('Inserisci una durata positiva in secondi.');
  if (req.seed && (!/^\d+$/.test(req.seed) || Number(req.seed) > 2 ** 48))
    throw new Error('Il seed deve essere un intero da 0 a 281474976710656.');
  if (input.instructionMode || input.instructionRevisionId) {
    req.instruction = {mode:input.instructionMode,revisionId:input.instructionRevisionId || null};
    if ((req.instruction.mode === 'provided') !== Boolean(req.prompt.trim()) ||
        (req.instruction.mode === 'inherited' && (!req.parent || req.feedback || req.brief || req.srt || req.reference)))
      throw new Error('La modalità delle istruzioni non è compatibile con il contenuto della richiesta.');
  }
  if (req.prompt.trim()) {
    const text=req.prompt.replace(/\r\n?/g, '\n').trim();
    if (/^GLOBAL KURA STYLE\s*&\s*RULES\b/i.test(text) || /^subject_definitions\s*:/im.test(text)) {
      const expected=['subject_definitions','summary','retention_analysis','detailed_description','overall_soundscape','non_diegetic_music'];
      const headings=Array.from(text.matchAll(/^\s*(subject_definitions|summary|retention_analysis|detailed_description|overall_soundscape|non_diegetic_music)\s*:/gim),m=>m[1].toLowerCase());
      if (!/^GLOBAL KURA STYLE\s*&\s*RULES\b/i.test(text) || headings.join('|')!==expected.join('|') ||
          !/\[reference generation\]/i.test(text) || !/^\s*\[Shot\s+1\]/im.test(text))
        throw new Error('Controlla il prompt Omni: servono GLOBAL KURA e tutte le sei sezioni con almeno uno shot.');
    } else {
      const lines=text.split('\n');
      if (lines[0].trim() !== 'GLOBAL' || !lines.some(line => /^EVENT\s+/.test(line)))
        throw new Error('Controlla il prompt pronto: servono GLOBAL sulla prima riga e una o più righe EVENT.');
    }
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

function withKuraQueue_(action) {
  const sheet = kuraSheetForUser_();
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    return action(kuraTable_(sheet));
  } finally {
    lock.releaseLock();
  }
}

function submitStudio(input) {
  return withKuraQueue_(table => writeKuraRequest_(table, kuraRequest_(input)));
}

function writeKuraRequest_(table, req, retry = null) {
  const {sheet, index} = table;
  if (req.prompt.trim() && index.prompt < 0)
    throw new Error('Manca la colonna Prompt già pronto. La richiesta non è stata inviata.');
  if (retry && index.retryOf < 0) throw new Error('Manca la colonna Riprova di nel foglio.');
  let row = findKuraRow_(sheet, index.id, req.id, true);
  if (row) {
    const status = sheet.getRange(row, index.status + 1).getDisplayValue();
    const source = index.retryOf >= 0 ? sheet.getRange(row, index.retryOf + 1).getDisplayValue() : '';
    // A timeout after allocating the ID can leave a retry row without any other fields.
    const emptyAllocation = !source && !status && !sheet.getRange(row, index.scene + 1).getDisplayValue();
    if (source !== (retry ? retry.id : '') && !emptyAllocation)
      throw new Error('Questo ID appartiene già a un’altra richiesta.');
    if (status && status !== 'Bozza') return {id: req.id, status:kuraDisplayQueueStatus_(status,req.id)};
  }
  const parentRow = req.parent ? findKuraRow_(sheet, index.versionId, req.parent, true) : null;
  if (req.parent && !parentRow) throw new Error('La versione di partenza non è presente nel foglio.');
  if (!retry) {
    if (!req.duration && !parentRow) req.duration = '5';
    const seconds = Number(req.duration);
    if (!Number.isInteger(seconds) || seconds < 1 || seconds > 15) {
      const previous = parentRow ? sheet.getRange(parentRow, index.duration + 1).getDisplayValue().trim().replace(',', '.') : null;
      if (req.duration !== previous)
        throw new Error('Scegli una durata da 1 a 15 secondi o mantieni la durata originale della versione.');
    }
  }
  let selection = '';
  if (index.selection >= 0) {
    if (retry) {
      // Carry the accepted revision/hash across retries, including a legacy empty selection.
      selection = sheet.getRange(retry.row,index.selection+1).getDisplayValue();
    } else if (req.instruction) {
      const parentSelection = parentRow ? sheet.getRange(parentRow,index.selection+1).getDisplayValue() : '';
      selection = JSON.stringify(kuraSelectionForJob_(sheet,req.instruction,parentSelection,Boolean(parentRow)));
    }
    if (row) {
      const frozen = sheet.getRange(row,index.selection+1).getDisplayValue();
      if (frozen && frozen !== selection) throw new Error('L’ID richiesta ha già una selezione diversa.');
    }
  } else if (req.instruction) {
    throw new Error('Configura la colonna Selezione istruzioni prima di inviare i lavori.');
  }
  if (!row) {
    row = Math.max(2, sheet.getLastRow() + 1);
    if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 1);
    writeKuraText_(sheet.getRange(row, index.id + 1), req.id);
  }
  if (retry) writeKuraText_(sheet.getRange(row, index.retryOf + 1), retry.id);
  const statusCell = sheet.getRange(row, index.status + 1);
  statusCell.setValue('Bozza');
  if (selection) writeKuraText_(sheet.getRange(row,index.selection+1), selection);
  KURA_INPUTS_.forEach(key => {
    if (index[key] < 0) return;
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
  if (retry && (sheet.getRange(retry.row, index.status + 1).getDisplayValue() !== 'Errore' ||
      sheet.getRange(row, index.retryOf + 1).getDisplayValue() !== retry.id))
    throw new Error('Il tentativo originale è cambiato. La nuova richiesta è ancora in bozza.');
  statusCell.setValue(selection ? kuraQueuedWithInstructions_(req.id) : 'Da elaborare');
  SpreadsheetApp.flush();
  return {id: req.id, status: 'Da elaborare'};
}

function kuraActionRow_(table, id) {
  if (typeof id !== 'string' || !id || id.trim() !== id || id.length > 200 || /[\x00-\x1f\x7f]/.test(id))
    throw new Error('ID richiesta non valido.');
  const row = findKuraRow_(table.sheet, table.index.id, id, true);
  if (!row) throw new Error('Richiesta non trovata. Aggiorna i lavori.');
  return row;
}

// Read only the requested version, never the full prompt history on a list refresh.
// Optional receipt from an independently verified SQLite publisher. Never infer execution from requested values.
function kuraExecutionReceipt_(sheet,id) {
  const tab=sheet.getParent().getSheetByName('Dettagli generazione');
  if(!tab||tab.getLastRow()<2)return null;
  const header=tab.getRange(1,1,1,3).getDisplayValues()[0];
  if(header.join('|')!=='ID richiesta|SHA-256|Dati 1')throw Error('Registro dettagli non valido.');
  const row=findKuraRow_(tab,0,id,true);
  if(!row)return null;
  const cells=tab.getRange(row,1,1,tab.getLastColumn()).getDisplayValues()[0];
  if(cells[0]!==id||!/^[a-f0-9]{64}$/.test(cells[1]))throw Error('Ricevuta non valida.');
  const chunks=cells.slice(2);
  while(chunks.length&&chunks[chunks.length-1]==='')chunks.pop();
  if(!chunks.length||chunks.length>40||chunks.some(x=>typeof x!=='string'||x.length>24001||!/^~[A-Za-z0-9+/=]+$/.test(x)))throw Error('Ricevuta incompleta.');
  const bytes=Utilities.base64Decode(chunks.map(x=>x.slice(1)).join(''));
  if(kuraSetDigest_(bytes)!==cells[1])throw Error('Impronta non valida.');
  const d=JSON.parse(Utilities.newBlob(bytes).getDataAsString('UTF-8'));
  if(d.schema!==1||d.requestId!==id||d.source!=='sqlite'||typeof d.prompt!=='string'||!d.prompt.trim()||d.prompt.length>50000)throw Error('Ricevuta non valida.');
  const config={};
  const raw=d.config||{};
  for(const key of ['seed','width','height','duration_seconds','actual_frames','actual_fps','steps','megapixels','aspect','sampler','model','workflow_sha256','reference_image','style_lora','tao_lora','shift_video','shift_audio','keep_percent']){
    const v=raw[key];
    if(typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&v.length<=250&&!/[\r\n\x00]/.test(v)&&!/(?:^[A-Za-z]:|^[/\\]|:\/\/|(?:^|[/\\])\.\.(?:[/\\]|$))/.test(v))config[key]=v;
  }
  return {prompt:d.prompt,config};
}

function getGenerationDetails(id) {
  const table = kuraTable_(kuraSheetForUser_());
  const {sheet,index,width} = table;
  const row = kuraActionRow_(table,id);
  const read = n => sheet.getRange(n,1,1,width).getDisplayValues()[0];
  const val = (r,k) => index[k] >= 0 ? String(r[index[k]] || '') : '';
  const current = read(row);
  if (val(current,'id') !== id) throw new Error('La richiesta è stata spostata. Aggiorna i lavori.');
  const result = {};
  ['id','scene','brief','srt','feedback','reference','format','duration','seed','actualSeed','version','versionId','parent','prompt','status'].forEach(k => result[k]=val(current,k));
  result.originalBrief = result.brief;
  result.originalSrt = result.srt;
  result.originNote = '';
  let previous = current;
  const seen = new Set([id]);
  for (let depth=0; depth<100 && (!result.originalBrief || !result.originalSrt); depth++) {
    const parent = val(previous,'parent'), retry = val(previous,'retryOf');
    if (!parent && !retry) break;
    const source = findKuraRow_(sheet,retry ? index.id : index.versionId,retry || parent,true);
    if (!source) break;
    previous=read(source);
    const key=val(previous,'id');
    if (!key || seen.has(key) || (retry ? key !== retry : val(previous,'versionId') !== parent)) break;
    seen.add(key);
    if (!result.originalBrief && val(previous,'brief')) {
      result.originalBrief=val(previous,'brief');
      result.originNote='Include contenuti recuperati dalle richieste precedenti; non è lo snapshot SQLite.';
    }
    if (!result.originalSrt && val(previous,'srt')) {
      result.originalSrt=val(previous,'srt');
      result.originNote='Include contenuti recuperati dalle richieste precedenti; non è lo snapshot SQLite.';
    }
  }
  result.set=null;
  result.setNote='Set non registrato per questa richiesta.';
  const selected=val(current,'selection');
  if (selected) {
    try {
      const item=JSON.parse(selected);
      if (item.revisionId) {
        const tab=kuraSetTab_(sheet);
        const {record,hash}=kuraSetRevision_(tab,kuraSetIndex_(tab),item.revisionId);
        if (hash!==item.sha256 || record.name!==item.name || record.version!==item.version || record.format!==item.format)
          throw new Error('Impronta della selezione diversa.');
        result.set={name:record.name,version:record.version,revisionId:record.revisionId,format:record.format,mode:item.mode,sha256:hash,
          creativeText:record.creativeText,styleText:record.styleText};
        result.setNote=item.mode==='provided'
          ? 'Set registrato per tracciabilità; il Relay fornito conserva il proprio stile.'
          : item.mode==='inherited'
          ? 'Set di origine registrato; prompt e stile ereditati.'
          : 'Revisione selezionata al momento dell’invio; non costituisce conferma del prompt effettivamente ricevuto dal motore.';
      }
    } catch (_) {result.set=null;result.setNote='Revisione non leggibile o impronta non corrispondente; nessuna sostituzione con il set attuale.';}
  }
  // Optional worker publication, kept separate from the queue. No raw logs or secrets.
  // Until the PC publishes a verified receipt, all effective engine fields remain unavailable.
  result.execution=null;
  result.executionNote='Prompt effettivo e configurazione del motore non ancora sincronizzati dal PC.';
  try {result.execution=kuraExecutionReceipt_(sheet,id);if(result.execution)result.executionNote='Ricevuta dichiarata SQLite; integrità del contenuto verificata.';}
  catch(_){result.execution=null;result.executionNote='Ricevuta di esecuzione non leggibile o incoerente. Nessun dato sostitutivo.';}
  return result;
}

function kuraRetryId_(id) {
  // Derive the same child ID even when the browser loses the first response.
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
    'kura:retry:v1:' + id.toLowerCase(), Utilities.Charset.UTF_8).slice(0, 16);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.map(n => (n & 255).toString(16).padStart(2, '0')).join('');
  return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20)].join('-');
}

function retryStudio(id) {
  return withKuraQueue_(table => {
    const {sheet, index, width} = table;
    const row = kuraActionRow_(table, id);
    if (index.retryOf < 0) throw new Error('Manca la colonna Riprova di nel foglio.');
    const source = sheet.getRange(row, 1, 1, width).getDisplayValues()[0];
    if (source[index.status] !== 'Errore')
      throw new Error('Puoi riprovare una richiesta in stato Errore. Aggiorna i lavori.');
    const linked = findKuraRow_(sheet, index.retryOf, id, true);
    const childId = linked ? sheet.getRange(linked, index.id + 1).getDisplayValue() : kuraRetryId_(id);
    if (linked) {
      const status = sheet.getRange(linked, index.status + 1).getDisplayValue();
      if (!childId) throw new Error('Il tentativo precedente è privo di ID. Controlla la coda.');
      if (status && status !== 'Bozza') return {id: childId, status:kuraDisplayQueueStatus_(status,childId)};
    }
    const input = {id: childId};
    KURA_INPUTS_.forEach(key => { input[key] = index[key] >= 0 ? source[index[key]] : ''; });
    return writeKuraRequest_(table, kuraRequest_(input), {id, row});
  });
}

function cancelStudio(id, reportTransition) {
  return withKuraQueue_(table => {
    const {sheet, index} = table;
    const row = kuraActionRow_(table, id);
    const cell = sheet.getRange(row, index.status + 1);
    if (!cell.canEdit()) throw new Error('Permesso di modifica mancante sulla richiesta.');
    if (cell.getDisplayValue() === 'Ritirata') return {id, status: 'Ritirata'};
    // Match and replace in the cell itself; never overwrite a status already advanced by the PC.
    const selected = index.selection >= 0 && sheet.getRange(row,index.selection+1).getDisplayValue();
    const queuedStatus = selected ? kuraQueuedWithInstructions_(id) : 'Da elaborare';
    const changed = cell.createTextFinder(queuedStatus).matchEntireCell(true).matchCase(true)
      .useRegularExpression(false).replaceAllWith('Ritirata');
    SpreadsheetApp.flush();
    if (changed !== 1 || cell.getDisplayValue() !== 'Ritirata') {
      if (reportTransition === true) return {id, withdrawn: false};
      throw new Error('La richiesta ha già lasciato la coda. Aggiorna i lavori.');
    }
    return {id, status: 'Ritirata'};
  });
}

// Run once in the Apps Script editor when setting up the new worker.
function inizializzaRegistroStop_() {
  return withKuraQueue_(({sheet}) => {
    const book = sheet.getParent();
    const log = book.getSheetByName(KURA_STOP_TAB_) || book.insertSheet(KURA_STOP_TAB_);
    if (log.getLastRow() === 0) {
      log.getRange(1, 1).setValue(KURA_STOP_HEADER_);
      SpreadsheetApp.flush();
    }
    if (log.getRange(1, 1).getDisplayValue() !== KURA_STOP_HEADER_)
      throw new Error('Registro stop esistente con intestazione diversa.');
    return log.getName();
  });
}

// Each cell is an entire immutable event. Reordering requests or events cannot retarget it.
function readKuraStopLog_(book) {
  const events = new Map();
  const log = book.getSheetByName(KURA_STOP_TAB_);
  const count = log ? log.getLastRow() : 0;
  if (!count) return {log: null, events};
  const rows = log.getRange(1, 1, count, 1).getDisplayValues();
  if (rows[0][0] !== KURA_STOP_HEADER_) return {log: null, events};
  for (let i = 1; i < rows.length; i++) {
    const pieces = rows[i][0].split('|');
    if (pieces.length !== 3 || pieces[0] !== 'v1') continue;
    const [, id, event] = pieces;
    if (!KURA_REQUEST_UUID_.test(id) || !['intento', 'offerto', 'richiesto', 'interrotto', 'chiuso', 'non_supportato'].includes(event)) continue;
    if (!events.has(id)) events.set(id, new Set());
    events.get(id).add(event);
  }
  return {log, events};
}

function kuraStopMarker_(events, status) {
  const requested = Boolean(events && (events.has('richiesto') || events.has('intento')));
  const offered = Boolean(events && events.has('offerto'));
  if ((events && events.has('chiuso')) || ['Caricamento su Drive', 'Pronto', 'Errore', 'Ritirata'].includes(status))
    return requested ? 'Non eseguito' : '';
  if (events && events.has('interrotto')) return requested && offered ? 'Confermato' : '';
  if (!['In lavorazione', 'Render in corso', 'In coda al render'].includes(status)) return '';
  if (events && events.has('non_supportato')) return 'Non supportato';
  if (requested) return 'Richiesto';
  return offered ? 'Disponibile' : 'Richiedibile';
}

function kuraStopDisplayStatus_(status, marker, events) {
  if (marker === 'Confermato') return 'Interrotta';
  if (status === 'In lavorazione' && events && events.has('offerto') &&
      (marker === 'Disponibile' || marker === 'Richiesto'))
    return 'Render in corso';
  return status;
}

function stopRenderStudio(id) {
  if (typeof id !== 'string' || !KURA_REQUEST_UUID_.test(id))
    throw new Error('ID richiesta non valido.');
  return withKuraQueue_(table => {
    const {sheet, index} = table;
    const row = kuraActionRow_(table, id);
    const firstCol = Math.min(index.id, index.status);
    const width = Math.abs(index.id - index.status) + 1;
    // Match ID and state in the same read, even if the sheet was reordered after the lookup.
    const snapshot = sheet.getRange(row, firstCol + 1, 1, width).getDisplayValues()[0];
    if (snapshot[index.id - firstCol] !== id)
      throw new Error('La posizione del lavoro è cambiata. Aggiorna i lavori.');
    const status = snapshot[index.status - firstCol];
    const {log, events} = readKuraStopLog_(sheet.getParent());
    const flags = events.get(id);
    const marker = kuraStopMarker_(flags, status);
    const forwardIntent = marker === 'Richiesto' && flags.has('offerto') && !flags.has('richiesto');
    if (!forwardIntent && (marker === 'Richiesto' || marker === 'Confermato'))
      return {id, status: kuraStopDisplayStatus_(status, marker, flags), renderStop: marker};
    if (!log || !(forwardIntent || ['Richiedibile', 'Disponibile'].includes(marker)))
      throw new Error('Lo stop per questa richiesta non è disponibile. Aggiorna i lavori.');
    const event = forwardIntent || marker === 'Disponibile' ? 'richiesto' : 'intento';
    log.appendRow(['v1|' + id + '|' + event]);
    SpreadsheetApp.flush();
    return {id, status: kuraStopDisplayStatus_(status, 'Richiesto', flags), renderStop: 'Richiesto'};
  });
}

