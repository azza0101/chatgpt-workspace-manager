// Immutable instruction revisions live in the project's existing spreadsheet.
const KURA_SET_TAB_ = 'Istruzioni';
const KURA_SET_HEADER_ = ['ID revisione','ID set','Versione','SHA-256','Dati 1'];
const KURA_SET_COLUMN_ = 'Selezione istruzioni';
const KURA_SET_SOURCE_ = '31c48f20421f15a9e013f0581a5126f025a83591';

function kuraSetDigest_(bytes) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)
    .map(n => (n & 255).toString(16).padStart(2, '0')).join('');
}

function kuraSetTab_(queue) {
  const tab = queue.getParent().getSheetByName(KURA_SET_TAB_);
  if (!tab || tab.getRange(1,1,1,5).getDisplayValues()[0].join('|') !== KURA_SET_HEADER_.join('|'))
    throw new Error('Il catalogo Istruzioni richiede la configurazione iniziale del proprietario.');
  return tab;
}

function kuraSetIndex_(tab) {
  const count = tab.getLastRow() - 1;
  const index = new Map();
  if (count <= 0) return index;
  tab.getRange(2,1,count,4).getDisplayValues().forEach((row,i) => {
    const [id,setId,v,hash] = row;
    if (row.every(s => s === '')) return;
    if (!/^[a-z0-9-]+@[1-9]\d*$/.test(id) || id !== setId + '@' + v ||
        !/^[a-f0-9]{64}$/.test(hash) || index.has(id) || !Number.isSafeInteger(Number(v)))
      throw new Error('Indice delle istruzioni duplicato o danneggiato. Invio sospeso.');
    index.set(id, {row:i+2,setId,version:Number(v),hash});
  });
  return index;
}

function kuraSetRevision_(tab, index, id) {
  const entry = index.get(id);
  if (!entry) throw new Error('La revisione scelta è assente dal catalogo. Aggiorna le istruzioni.');
  const cells = tab.getRange(entry.row,1,1,tab.getLastColumn()).getDisplayValues()[0];
  if (cells[0] !== id || cells[3] !== entry.hash)
    throw new Error('Il catalogo è stato riordinato. Riprova con la stessa revisione.');
  const chunks = cells.slice(4);
  while (chunks.length && chunks[chunks.length-1] === '') chunks.pop();
  if (!chunks.length || chunks.some(chunk => chunk[0] !== '~'))
    throw new Error('La copia della revisione è incompleta.');
  const bytes = Utilities.base64Decode(chunks.map(chunk=>chunk.slice(1)).join(''));
  if (kuraSetDigest_(bytes) !== entry.hash) throw new Error('Il contenuto salvato delle istruzioni è cambiato.');
  const raw = Utilities.newBlob(bytes).getDataAsString('UTF-8');
  const record = JSON.parse(raw);
  if (record.schema !== 1 || record.revisionId !== id || record.setId !== entry.setId ||
      record.version !== entry.version || !['relay','omni'].includes(record.format) ||
      typeof record.creativeText !== 'string' || typeof record.styleText !== 'string' || !record.name)
    throw new Error('La scheda delle istruzioni è incoerente.');
  return {record,raw,hash:entry.hash};
}

function kuraSetMeta_(r) {
  return {setId:r.setId,revisionId:r.revisionId,name:r.name,version:r.version,
    format:r.format,description:r.description || '',locked:r.locked};
}

function listInstructionSets() {
  const tab = kuraSetTab_(kuraSheetForUser_());
  let index = kuraSetIndex_(tab);
  // Add the new default once under the same queue lock used for edits.
  // Existing versions and the archived original remain untouched.
  if (!Array.from(index.values()).some(entry=>entry.setId==='omni-kura-positivo')) {
    withKuraQueue_(({sheet})=>{
      const current=kuraSetTab_(sheet), entries=kuraSetIndex_(current);
      if (!Array.from(entries.values()).some(entry=>entry.setId==='omni-kura-positivo'))
        kuraAppendSet_(current,kuraBuiltinSets_().find(record=>record.setId==='omni-kura-positivo'));
    });
    index = kuraSetIndex_(tab);
  }
  const latest = new Map();
  for (const [id,entry] of index) {
    const prev = latest.get(entry.setId);
    if (!prev || entry.version > prev.version) latest.set(entry.setId,{id,version:entry.version});
  }
  return Array.from(latest.values(), entry=>kuraSetMeta_(kuraSetRevision_(tab,index,entry.id).record));
}

function getInstructionSet(revisionId) {
  const tab = kuraSetTab_(kuraSheetForUser_());
  const {record} = kuraSetRevision_(tab,kuraSetIndex_(tab),revisionId);
  return {...kuraSetMeta_(record),creativeText:record.creativeText,styleText:record.styleText};
}

// JSON is deliberately exported verbatim, including the original bundle when present.
function exportInstructionSet(revisionId) {
  const tab = kuraSetTab_(kuraSheetForUser_());
  return kuraSetRevision_(tab,kuraSetIndex_(tab),revisionId).raw;
}

function kuraAppendSet_(tab, record) {
  const bytes = Utilities.newBlob(JSON.stringify(record)).getBytes();
  const encoded = Utilities.base64Encode(bytes);
  const chunks = encoded.match(/.{1,24000}/g).map(part=>'~'+part);
  const row = [record.revisionId,record.setId,record.version,kuraSetDigest_(bytes),...chunks];
  if (row.length > tab.getMaxColumns()) tab.insertColumnsAfter(tab.getMaxColumns(),row.length-tab.getMaxColumns());
  const next = tab.getLastRow()+1;
  if (next > tab.getMaxRows()) tab.insertRowsAfter(tab.getMaxRows(),next-tab.getMaxRows());
  tab.getRange(next,1,1,row.length).setValues([row]);
  SpreadsheetApp.flush();
  return kuraSetMeta_(record);
}

function saveInstructionSet(input) {
  return withKuraQueue_(({sheet}) => {
    if (!input || typeof input !== 'object') throw new Error('Set mancante.');
    const tab = kuraSetTab_(sheet), index = kuraSetIndex_(tab);
    if (typeof input.name !== 'string' || !input.name.trim() || input.name.trim().length > 120 ||
        !['relay','omni'].includes(input.format) || typeof input.creativeText !== 'string' ||
        typeof input.styleText !== 'string' || !(input.creativeText.trim() || input.styleText.trim()) ||
        (input.description != null && typeof input.description !== 'string'))
      throw new Error('Inserisci un nome, un formato e almeno uno dei due testi.');
    if (input.setId && input.duplicateOf) throw new Error('Scegli se modificare o duplicare il set.');
    const operationId = input.operationId;
    if (typeof operationId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(operationId))
      throw new Error('Identificativo di salvataggio mancante o errato. Riapri il set.');
    let setId = operationId, version = 1, origin;
    if (input.setId) {
      const prev = kuraSetRevision_(tab,index,input.baseRevisionId).record;
      if (prev.setId !== input.setId)
        throw new Error('Esiste già una revisione più recente. Aggiorna il catalogo.');
      if (prev.locked || prev.setId === 'omni-originale') throw new Error('Duplica OMNI originale per modificarlo.');
      setId = prev.setId; version = prev.version + 1; origin = prev.origin;
    } else {
      if (input.duplicateOf) origin = kuraSetRevision_(tab,index,input.duplicateOf).record.revisionId;
    }
    const record = {schema:1,setId,revisionId:setId+'@'+version,version,operationId,
      name:input.name.trim(),description:input.description || '',format:input.format,
      creativeText:input.creativeText,styleText:input.styleText,locked:false,...(origin ? {origin} : {})};
    if (index.has(record.revisionId)) {
      const existing = kuraSetRevision_(tab,index,record.revisionId);
      if (existing.raw === JSON.stringify(record)) return kuraSetMeta_(existing.record);
      throw new Error('È già stata salvata una revisione diversa. Aggiorna il catalogo.');
    }
    if (Array.from(index.values()).some(entry=>entry.setId===setId && entry.version>=version))
      throw new Error('Esiste già una revisione più recente. Aggiorna il catalogo.');
    return kuraAppendSet_(tab,record);
  });
}

function kuraPaperPresets_(sceneRules) {
  const base=KURA_TESTED_STYLE_;
  const first=base.indexOf('\n\n');
  if(first<0||!base.startsWith('GLOBAL KURA STYLE & RULES\n')) throw new Error('Stile 05 non disponibile.');
  return [["2d-paper-flat","2D Paper Flat","Grafica più piatta, pulita e leggibile. Carta stampata e silhouette semplici.","Flat two-dimensional printed-paper illustration. Build all characters and scenery from bold hand-cut silhouettes and broad solid colour fields, aligned on a single graphic plane. Use crisp imperfect scissor edges, fine matte paper fibres and restrained flat overlapping shapes. A tiny hard contact edge distinguishes overlapping pieces. Light is even and graphic, preserving the flat colours of the reference. Keep generous negative space and a clear silhouette for each requested action."],["2d-paper-cutout","2D Paper Cutout","Ritagli di carta più evidenti, stratificazione grafica e montaggio a incastro.","Hand-cut coloured construction paper collage, assembled from large distinct cut-paper shapes. Use visible cut edges, matte paper grain, occasional small registration offsets and a few thin flat overlapping paper layers. All pieces retain graphic planar silhouettes. Use narrow crisp contact shadows at touching edges, with even printed colour fields across their faces. Scene transitions feel like individual paper shapes sliding into position on a flat tabletop."],["2d-paper-handmade","2D Paper Handmade","Carta molto materica, animazione manuale a pose scandite, sempre 2D.","Handmade two-dimensional paper puppet stop-motion, with tangible matte paper fibres, slightly irregular hand-cut outlines and gently uneven printed colours. Build the subjects as flat articulated paper pieces, with deliberate discrete hand-positioned poses and small natural registration shifts. Hold readable poses between short movements. Use even diffuse illumination and minimal hard contact edges between adjacent flat paper pieces. Preserve clean graphic silhouettes, simple composition and the exact reference palette."]].map(([setId,name,description,opening])=>{
    let style='GLOBAL KURA STYLE & RULES\n'+opening+base.slice(first);
    // Keep the tested identity, reference roles, continuity and audio rules.
    if(setId==='2d-paper-handmade')
      style=style.replace('Use deliberate hand-positioned stop-motion poses, small registration shifts and selective gentle stepped camera movements.','Use clearly held hand-positioned paper-puppet poses, short stepped movements, subtle registration shifts and simple graphic camera moves.');
    return [setId,name,description,'relay',sceneRules+" Prepara una scena Relay con GLOBAL e blocchi EVENT temporizzati. Nel GLOBAL descrivi soltanto il contesto specifico, i soggetti, le azioni, la camera e il suono. Lo stile visivo viene aggiunto separatamente dal programma. Mantieni i riferimenti spaziali, la continuità fra EVENT e le durate richieste.",style,false];
  });
}

function kuraBuiltinSets_() {
  const files = KURA_OMNI_FILES_;
  const text = file => Utilities.newBlob(Utilities.base64Decode(file.base64)).getDataAsString('UTF-8');
  const skill = files.find(f=>f.path.endsWith('/SKILL.md'));
  const references = files.filter(f=>f.path.includes('/references/'));
  const originalText = text(skill) + references.map(f=>'\n\n'+ f.path +'\n'+ text(f)).join('');
  const sceneRules = 'Descrivi soltanto personaggi, oggetti e azioni richiesti dal brief e dagli SRT. '
    + 'Usa indicazioni visive positive. Per ciascuna scritta richiesta indica le parole esatte tra virgolette e su quale elemento della scena compaiono. '
    + 'Se manca il testo esatto o il supporto, segnala il dettaglio da chiarire. '
    + 'Mantieni per ogni reference il ruolo assegnato a quella scena. Usa Giulia come identità quando è la protagonista e come riferimento di stile quando è indicata per la direzione artistica.';
  const omniStyle = `GLOBAL KURA STYLE & RULES
Rough handmade 2D layered paper-cut animation. Characters, props and scenery are built from bold irregular geometric cut-paper shapes and visibly stacked flat sheets. Coarse paper fibres, slightly torn edges, uneven scissor cuts, subtle creases and imperfect printed colours create a handcrafted illustration. Keep the composition graphic and flat, using uniform colour fields and orthographic front-facing paper shapes. Separate layers with thin, hard-edged contact shadows in one solid darker tone. Each element stays sharply defined as cut paper, with slightly desaturated colours and small printing misregistration.

Every surface is flat uniform-colour printed paper with visible grain, coarse fibres and slight crease lines. Edges have crisp scissor-cut contours with slight handmade irregularities. Background, midground and foreground are separate sharply focused sheets of printed paper. Narrative viewpoints use redrawn flat compositions. At the opening, the ground, setting, relevant props and characters slide or hinge into place as separate paper pieces, forming one coherent scene. Motion uses deliberate hand-positioned stop-motion poses, small registration shifts and clear readable gestures. The requested camera movement guides attention with simple, steady repositioning.

Place the essential action slightly above the centre and keep the lower-middle area visually calm. Preserve each character's identity, face, hair, clothes, proportions and colours throughout. The supplied picture has its assigned reference role. Preserve ownership, colours and placement of objects, along with entrances, gestures, gazes and actions in narrative order. Render the scene in the same flat illustration style as the supplied art-direction picture: the same graphic simplification, cut-paper construction, contours, paper texture, colour treatment and contact shadows.

Every character's eyes are small solid dark oval marks directly on the face-coloured paper; eyebrows and mouth shapes carry expression. When an emotional change is part of a scene, show it clearly through facial expression. The soundscape consists of environmental effects and paper-like foley; communication is expressed through visible gestures and facial expressions.`;
  const omniRules = sceneRules + ' Crea una sola scena in formato OmniRef con le sei sezioni native in ordine. '
    + 'Usa gli indizi e i tempi dell’SRT per progettare azioni visibili, normalizzando i tempi dalla scena selezionata. '
    + 'Conserva durata, personaggi, luoghi, oggetti e correzioni richieste. Indica inquadratura e azioni concrete per ogni shot. '
    + 'Quando Giulia è presente usa <Subject 1> in <Picture 1> per la sua identità e per la direzione artistica; '
    + 'quando è assente usa <Picture 1> solo per lo stile e conserva le identità dei personaggi richiesti. '
    + 'Lo stile fisso viene aggiunto dal programma una volta sola. Per uno zaino KURA richiesto, specifica il logo esatto KURA VIAGGI: '
    + 'KURA sopra VIAGGI, con la parola inferiore V-I-A-G-G-I e due G distinte, come nella reference.';
  const defs = [
    ['omni-originale','OMNI originale','Archivio del plugin Omni 2.5.7. Copia originale bloccata e duplicabile.','omni',originalText,'',true],
    ['omni-short','OMNI short','Variante breve modificabile, in formato Omni nativo.','omni',
      sceneRules + ' Prepara una scena nel formato Omni: GLOBAL KURA STYLE & RULES e le sezioni subject_definitions, summary, retention_analysis, detailed_description, overall_soundscape e non_diegetic_music.','',false],
    ['omni-kura-positivo','OMNI KURA','Formato Omni con lo stile KURA positivo delle prove approvate.','omni',omniRules,omniStyle,false],
    ['stile-fisso-kura','Stile fisso KURA','Scena Relay con lo stile 05 delle prove KURA del 1 dicembre.','relay',
      sceneRules + ' Prepara una scena Relay con GLOBAL e blocchi EVENT temporizzati. Nel GLOBAL descrivi il contesto specifico della scena; il portale applica lo stile fisso separatamente.',KURA_TESTED_STYLE_,false]
  ];
  defs.push(...kuraPaperPresets_(sceneRules));
  return defs.map(([setId,name,description,format,creativeText,styleText,locked])=>({
    schema:1,setId,revisionId:setId+'@1',version:1,name,description,format,creativeText,styleText,locked,
    ...(locked ? {origin:KURA_SET_SOURCE_,sourceFiles:files} : {})
  }));
}

// Owner setup on rollout, never runs on a page load. Idempotent after interruptions.
function inizializzaCatalogoIstruzioni_() { return inizializzaIstruzioni_(false); }

// Explicit user action: seed missing catalog revisions only; never activate the queue protocol.
function installaPresetKura() {
  inizializzaCatalogoIstruzioni_();
  return listInstructionSets();
}

function inizializzaIstruzioni_(includeQueueColumn=true) {
  return withKuraQueue_(({sheet})=>{
    const book=sheet.getParent();
    const tab=book.getSheetByName(KURA_SET_TAB_) || book.insertSheet(KURA_SET_TAB_);
    if (!tab.getLastRow()) tab.getRange(1,1,1,KURA_SET_HEADER_.length).setValues([KURA_SET_HEADER_]);
    kuraSetTab_(sheet);
    const index=kuraSetIndex_(tab);
    for (const record of kuraBuiltinSets_()) {
      if (!index.has(record.revisionId)) kuraAppendSet_(tab,record);
      else if (record.locked && kuraSetRevision_(tab,index,record.revisionId).raw !== JSON.stringify(record))
        throw new Error('L’archivio OMNI originale presente nel foglio ha contenuto diverso.');
    }
    if (!includeQueueColumn) { SpreadsheetApp.flush(); return; }
    const width=sheet.getLastColumn(), headers=sheet.getRange(1,1,1,width).getDisplayValues()[0];
    if (headers.indexOf(KURA_SET_COLUMN_) !== headers.lastIndexOf(KURA_SET_COLUMN_))
      throw new Error('Intestazione Selezione istruzioni duplicata.');
    if (!headers.includes(KURA_SET_COLUMN_)) {
      if (width === sheet.getMaxColumns()) sheet.insertColumnsAfter(width,1);
      sheet.getRange(1,width+1).setValues([[KURA_SET_COLUMN_]]);
    }
    SpreadsheetApp.flush();
  });
}


function kuraSelectionForJob_(sheet, input, parentText, hasParent) {
  if (!input || !['creative','provided','inherited'].includes(input.mode))
    throw new Error('Seleziona come applicare le istruzioni.');
  if (input.mode === 'inherited') {
    if (!hasParent) throw new Error('Seleziona la versione da cui ereditare il prompt.');
    const parent = parentText ? JSON.parse(parentText) : {schema:1,revisionId:null};
    if (input.revisionId && parent.revisionId !== input.revisionId)
      throw new Error('Per cambiare set scegli una revisione creativa.');
    return {...parent,mode:'inherited'};
  }
  const tab = kuraSetTab_(sheet);
  const {record,hash} = kuraSetRevision_(tab,kuraSetIndex_(tab),input.revisionId);
  return {schema:1,mode:input.mode,revisionId:record.revisionId,name:record.name,version:record.version,format:record.format,sha256:hash};
}

const KURA_GITHUB_SYNC_HEADERS_=['sync_stato','sync_impronta','sync_base','sync_base_sha','sync_dati','sync_commit','sync_controllo_ms','sync_nota'];
function kuraStyleSyncRead_(sheet) {
  const update=sheet.getParent().getSheetByName('Aggiornamenti');
  if(!update||update.getMaxColumns()<18) return null;
  const rows=update.getRange(1,11,2,8).getDisplayValues();
  if(rows[0].join('|')!==KURA_GITHUB_SYNC_HEADERS_.join('|')) return null;
  const [state,fingerprint,baseRevision,baseHash,payload,commit,checked,note]=rows[1];
  const ts=Number(checked), recent=Number.isSafeInteger(ts)&&ts>0&&Date.now()-ts>=-60000&&Date.now()-ts<12*60*1000;
  return {update,state,fingerprint,baseRevision,baseHash,payload,commit,recent,note};
}
function kuraStyleSyncFingerprint_(creative,style) {
  const norm=s=>s.replace(/\r\n/g,'\n').replace(/\n+$/,'');
  return kuraSetDigest_(Utilities.newBlob(JSON.stringify([norm(creative),norm(style)])).getBytes());
}
function kuraStyleSyncCurrent_(tab) {
  const index=kuraSetIndex_(tab);
  let latest=null;
  for(const [id,entry] of index)
    if(entry.setId==='omni-kura-positivo'&&(!latest||entry.version>latest.version)) latest={id,version:entry.version};
  if(!latest) throw new Error('KURA Base non è presente nel catalogo.');
  return kuraSetRevision_(tab,index,latest.id);
}
function getKuraStyleSyncStatus() {
  const sheet=kuraSheetForUser_(), data=kuraStyleSyncRead_(sheet);
  if(!data) return {state:'offline',canRequest:false};
  const tab=kuraSetTab_(sheet), current=kuraStyleSyncCurrent_(tab);
  let state=data.recent?data.state:'offline';
  if(state==='available'&&kuraStyleSyncFingerprint_(current.record.creativeText,current.record.styleText)===data.fingerprint) state='installed';
  else if(state==='available'&&(current.record.revisionId!==data.baseRevision||current.hash!==data.baseHash)) state='conflict';
  const owner=typeof KURA_UPDATE_CHANNEL_!=='undefined'&&KURA_UPDATE_CHANNEL_==='owner'&&data.update.getRange(2,11).canEdit();
  return {state,canRequest:state==='available'&&owner,fingerprint:data.fingerprint,note:String(data.note||'').slice(0,200)};
}
function applyKuraStyleSync(fingerprint) {
  if(typeof fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(fingerprint)) throw new Error('Impronta aggiornamento non valida.');
  return withKuraQueue_(({sheet})=>{
    const data=kuraStyleSyncRead_(sheet);
    if(!data||!data.recent||data.state!=='available'||fingerprint!==data.fingerprint||
       typeof KURA_UPDATE_CHANNEL_==='undefined'||KURA_UPDATE_CHANNEL_!=='owner'||!data.update.getRange(2,11).canEdit())
      throw new Error('Aggiorna lo stato: questa proposta non è disponibile.');
    if(!/^~[A-Za-z0-9+/]+={0,2}$/.test(data.payload||'')||!/^[a-f0-9]{40}$/.test(data.commit||''))
      throw new Error('Copia dell’aggiornamento incompleta.');
    const payload=JSON.parse(Utilities.newBlob(Utilities.base64Decode(data.payload.slice(1))).getDataAsString('UTF-8'));
    if(payload.schema!==1||payload.setId!=='omni-kura-positivo'||payload.baseRevisionId!==data.baseRevision||
       payload.baseHash!==data.baseHash||payload.commit!==data.commit||payload.fingerprint!==fingerprint||
       typeof payload.creativeText!=='string'||typeof payload.styleText!=='string'||!payload.creativeText.trim()||
       !/^GLOBAL KURA STYLE\s*&\s*RULES\b/i.test(payload.styleText)||
       kuraStyleSyncFingerprint_(payload.creativeText,payload.styleText)!==fingerprint)
      throw new Error('Impronta o contenuto dell’aggiornamento non valido.');
    const tab=kuraSetTab_(sheet),current=kuraStyleSyncCurrent_(tab);
    if(kuraStyleSyncFingerprint_(current.record.creativeText,current.record.styleText)===fingerprint) return kuraSetMeta_(current.record);
    if(current.record.revisionId!==data.baseRevision||current.hash!==data.baseHash)
      throw new Error('Il set è stato modificato nell’app: aggiorna il catalogo prima di continuare.');
    const prev=current.record,version=prev.version+1;
    const record={...prev,revisionId:prev.setId+'@'+version,version,operationId:Utilities.getUuid(),
      creativeText:payload.creativeText,styleText:payload.styleText};
    return kuraAppendSet_(tab,record);
  });
}