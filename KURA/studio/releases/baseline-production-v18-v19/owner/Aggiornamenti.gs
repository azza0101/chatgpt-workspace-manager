const KURA_UPDATE_CHANNEL_ = 'owner';
// Updates are only requests to the owner-side installer. This app never fetches or executes code.
const KURA_UPDATE_HEADERS_ = ['installata','disponibile','stato','controllo_ms','nota','richiesta','automatico','url_owner','url_kiwi','url_lab'];
const KURA_UPDATE_STATES_ = ['idle','available','requested','installing','installed','blocked','offline'];
function kuraUpdateRecord_(sheet) {
  const tab=sheet.getParent().getSheetByName('Aggiornamenti');
  if(!tab) return null;
  const rows=tab.getRange(1,1,2,KURA_UPDATE_HEADERS_.length).getDisplayValues();
  if(rows[0].join('|')!==KURA_UPDATE_HEADERS_.join('|')) throw new Error('Registro aggiornamenti non configurato.');
  const [installed,available,state,checked,note,request,automatic,ownerUrl,kiwiUrl,labUrl]=rows[1];
  const version=v=>/^(?:0|[1-9]\d{0,14})$/.test(v)?v:'';
  const when=Number(checked);
  const recent=Number.isSafeInteger(when)&&when>0&&Date.now()-when>=-60000&&Date.now()-when<12*60*1000;
  const url={owner:ownerUrl,kiwi:kiwiUrl,lab:labUrl}[KURA_UPDATE_CHANNEL_];
  const requestCell=tab.getRange(2,6);
  return {requestCell,status:{installed:version(installed),available:version(available),
    state:KURA_UPDATE_STATES_.includes(state)?state:'offline',recent,
    checkedAt:recent?when:null,note:String(note||'').slice(0,200),
    requested:version(request),automatic:automatic==='1',
    reloadUrl:/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url||'')?url:'',
    canRequest:recent&&requestCell.canEdit()&&state==='available'&&Boolean(version(available))&&Number(available)>Number(installed)}};
}
function getKuraUpdateStatus() {
  const record=kuraUpdateRecord_(kuraSheetForUser_());
  return record?record.status:{state:'offline',recent:false,canRequest:false,note:'Installatore non ancora configurato.'};
}
function requestKuraUpdate(version) {
  if(typeof version!=='string'||!/^[1-9]\d{0,14}$/.test(version)) throw new Error('Versione non valida.');
  const sheet=kuraSheetForUser_(),lock=LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    const record=kuraUpdateRecord_(sheet);
    if(!record||!record.requestCell.canEdit()||!record.status.recent)throw new Error('Installatore non disponibile o permesso mancante.');
    if(record.status.requested===version&&record.status.available===version) return {requested:version};
    if(!record.status.canRequest||record.status.available!==version)throw new Error('Aggiorna lo stato: questa release non è più disponibile.');
    record.requestCell.setNumberFormat('@').setValue(version);
    SpreadsheetApp.flush();
    return {requested:version};
  } finally {lock.releaseLock();}
}
