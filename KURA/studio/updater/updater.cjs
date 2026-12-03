'use strict';
// Run on the owner's Windows machine with Node >=20 and google-auth-library installed.
// No credentials, backups, logs, database or local service addresses belong in Git.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {OAuth2Client}=require('google-auth-library');
const {clean,fingerprint,plan,install,acquireLocalLock}=require('./deploy-core.cjs');
const {waitForConfirmedDeployment}=require('./deployment-confirm.cjs');
const {publishGithubStatus,collectConfirmedChannels,syncGithubInstructionCatalog}=require('./github-status.cjs');
const headers=['installata','disponibile','stato','controllo_ms','nota','richiesta','automatico','url_owner','url_kiwi','url_lab'];
const hash=s=>crypto.createHash('sha256').update(s,'utf8').digest('hex');
const check=(v,m)=>{if(!v)throw Error(m)};
const json=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const id=s=>{check(typeof s==='string'&&/^[A-Za-z0-9_-]+$/.test(s),'Invalid configured ID');return s};
const args=process.argv.slice(2);
const configPath=args[0],command=args[1]||'tick';
async function main(){
 check(configPath&&path.isAbsolute(configPath),'Pass an absolute local config path');
 const cfg=json(configPath);
 check(['lab','production'].includes(cfg.group),'Invalid group');
 const expected=cfg.group==='lab'?['lab']:['owner','kiwi'];
 check(Array.isArray(cfg.targets)&&cfg.targets.map(t=>t.channel).sort().join('|')===expected.sort().join('|'),'Invalid targets');
 for(const t of cfg.targets){id(t.scriptId);id(t.deploymentId);check(t.url==='https://script.google.com/macros/s/'+t.deploymentId+'/exec','URL/deployment mismatch')}
 id(cfg.sheetId);
 check(path.isAbsolute(cfg.repoDir)&&path.isAbsolute(cfg.stateDir)&&path.isAbsolute(cfg.oauthFile),'Paths must be absolute');
 const relative=path.relative(path.resolve(cfg.repoDir),path.resolve(cfg.stateDir));
 check(relative.startsWith('..'+path.sep)||path.isAbsolute(relative),'State must be outside repository');
 fs.mkdirSync(cfg.stateDir,{recursive:true});
 const statePath=path.join(cfg.stateDir,'state-'+cfg.group+'.json'),lock=statePath+'.lock';
 const releaseLock=acquireLocalLock(lock);
 try{
 const auth=json(cfg.oauthFile);
 const client=new OAuth2Client(auth.client_id,auth.client_secret);
 check(auth.refresh_token,'Authorize the owner installer using official Google OAuth first');
 client.setCredentials({refresh_token:auth.refresh_token});
 const req=async(method,url,data)=>{const r=await client.request({method,url,data,timeout:30000,retry:false,headers:{'Cache-Control':'no-cache'}});return r.data};
 const sheets='https://sheets.googleapis.com/v4/spreadsheets/'+cfg.sheetId;
 const script='https://script.googleapis.com/v1/projects/';
 const valueRange=name=>sheets+'/values/'+encodeURIComponent(name);
 const read=async name=>(await req('GET',valueRange(name))).values||[];
 const write=(name,values)=>req('PUT',valueRange(name)+'?valueInputOption=RAW',{range:name,majorDimension:'ROWS',values});
 const state=fs.existsSync(statePath)?json(statePath):{installed:0,blocked:0,inflight:0};
 const save=()=>{const tmp=statePath+'.tmp';fs.writeFileSync(tmp,JSON.stringify(state,null,2));fs.renameSync(tmp,statePath)};
 const git=(...a)=>execFileSync('git',['-C',cfg.repoDir,...a],{encoding:'utf8',maxBuffer:12*1024*1024,timeout:60000,windowsHide:true});
 const gitInput=(a,input)=>execFileSync('git',['-C',cfg.repoDir,...a],{input,encoding:'utf8',maxBuffer:12*1024*1024,timeout:60000,windowsHide:true});
 const remote=git('remote','get-url','origin').trim();
 check(['https://github.com/azza0101/chatgpt-workspace-manager.git','https://github.com/azza0101/chatgpt-workspace-manager','git@github.com:azza0101/chatgpt-workspace-manager.git'].includes(remote),'Unexpected git remote');
 const io={
 hash,
 content:async(t,v)=>clean((await req('GET',script+t.scriptId+'/content'+(v===undefined?'':'?versionNumber='+v))).files),
 deployment:async t=>{
  const d=await req('GET',script+t.scriptId+'/deployments/'+t.deploymentId);
  check(d.deploymentId===t.deploymentId&&d.deploymentConfig.scriptId===t.scriptId,'Wrong deployment');
  const url=d.entryPoints?.find(e=>e.entryPointType==='WEB_APP')?.webApp?.url;
  check(!url||url===t.url,'Existing URL changed');
  return d.deploymentConfig;
 },
 confirmDeployment:async(t,version)=>{
  const listVersion=async()=>{
   let pageToken;
   do {
    const data=await req('GET',script+t.scriptId+'/deployments?pageSize=50'+(pageToken?'&pageToken='+encodeURIComponent(pageToken):''));
    const item=(data.deployments||[]).find(d=>d.deploymentId===t.deploymentId);
    if(item) return item.deploymentConfig?.versionNumber;
    pageToken=data.nextPageToken;
   } while(pageToken);
   return undefined;
  };
  await waitForConfirmedDeployment(async()=>(await io.deployment(t)).versionNumber,listVersion,version);
 },
 source:async(commit,p)=>git('show',commit+':'+p),
 backup:async data=>{
  const name=path.join(cfg.stateDir,'backup-'+cfg.group+'-'+data.version+'-'+Date.now()+'.json');
  fs.writeFileSync(name,JSON.stringify(data,null,2),{flag:'wx'});
 },
 putContent:(t,files)=>req('PUT',script+t.scriptId+'/content',{files:clean(files)}),
 createVersion:async(t,v)=>(await req('POST',script+t.scriptId+'/versions',{description:'KURA approved release '+v})).versionNumber,
 publish:async(t,dep)=>req('PUT',script+t.scriptId+'/deployments/'+t.deploymentId,{deploymentConfig:{scriptId:t.scriptId,versionNumber:dep.versionNumber,manifestFileName:dep.manifestFileName||'appsscript',description:dep.description||''}})
 };
 const syncGithubStatus=async()=>{
  if(cfg.group!=='production'||cfg.auto!==true) return true;
  try {
   const channels=await collectConfirmedChannels(cfg.targets,io,state.deployments,files=>fingerprint(files,hash));
   const py=path.join(process.env.LOCALAPPDATA,'RamblaAIStudio','venv','Scripts','python.exe');
   const windows=JSON.parse(execFileSync(py,[path.join(__dirname,'windows_update.py'),configPath,'status'],
    {encoding:'utf8',timeout:30000,windowsHide:true}));
   publishGithubStatus(gitInput,{schema:1,group:'production',channels,windows});
   state.deployments=Object.fromEntries(Object.entries(channels).map(([channel,value])=>[channel,value.version]));
   save();
   return true;
  } catch(_) {return false;}
 };
 if(command==='inspect'){
  for(const t of cfg.targets){
   const dep=await io.deployment(t),head=await io.content(t),base=await io.content(t,dep.versionNumber);
   console.log(JSON.stringify({channel:t.channel,version:dep.versionNumber,headHash:fingerprint(head,hash),files:base.map(f=>({name:f.name,type:f.type,sha256:hash(f.source)}))}));
  }
  return;
 }
 if(command==='init'){
  const meta=await req('GET',sheets+'?fields=sheets(properties(sheetId,title),protectedRanges(protectedRangeId))');
  check(!meta.sheets.some(s=>s.properties.title==='Aggiornamenti'),'Aggiornamenti already exists: verify protection manually');
  check(typeof cfg.ownerEmail==='string'&&/^[^@\s]+@[^@\s]+$/.test(cfg.ownerEmail),'Configure owner email locally');
  let n;do{n=crypto.randomInt(100000000,2000000000)}while(meta.sheets.some(s=>s.properties.sheetId===n));
  const values=headers.map(stringValue=>({userEnteredValue:{stringValue}}));
  await req('POST',sheets+':batchUpdate',{requests:[
   {addSheet:{properties:{sheetId:n,title:'Aggiornamenti',gridProperties:{rowCount:5,columnCount:10,frozenRowCount:1}}}},
   {updateCells:{start:{sheetId:n,rowIndex:0,columnIndex:0},rows:[{values}],fields:'userEnteredValue'}},
   {addProtectedRange:{protectedRange:{range:{sheetId:n},description:'KURA owner updater',warningOnly:false,editors:{users:[cfg.ownerEmail],domainUsersCanEdit:false}}}}
  ]});
  save();console.log('Update registry created; verify owner-only edit access');return;
 }
 check(command==='tick','Allowed commands: inspect, init, tick');
 const tab=(await read("'Aggiornamenti'!A1:J2"));
 check(tab[0]?.join('|')===headers.join('|'),'Initialize and protect Aggiornamenti first');
 const urls=['owner','kiwi','lab'].map(ch=>cfg.targets.find(t=>t.channel===ch)?.url||'');
 const status=async(st,available,note)=>{
  // Never overwrite the owner's request cell F2.
  await write("'Aggiornamenti'!A2:E2",[[String(state.installed||0),available?String(available):'',st,String(Date.now()),note]]);
  await write("'Aggiornamenti'!G2:J2",[[cfg.auto===true?'1':'0',...urls]]);
 };
 if(state.inflight){await status('blocked',state.inflight,'Installazione precedente da verificare; backup locale conservato.');return}
 let release;
 try{
  git('fetch','--no-tags','origin','+refs/heads/codex/kura-release-channel:refs/remotes/origin/codex/kura-release-channel');
  release=JSON.parse(git('show','refs/remotes/origin/codex/kura-release-channel:KURA/studio/releases/'+cfg.group+'.json'));
 }catch(_){await status('offline',0,'Controllo GitHub non riuscito.');return}
 if(cfg.group==='production') {
  try {await syncGithubInstructionCatalog({git,read,write,state,save,now:Date.now});}
  catch(_) {
   try {
    const registry=await read("'Aggiornamenti'!K1:R1");
    if(registry[0]?.join('|')==='sync_stato|sync_impronta|sync_base|sync_base_sha|sync_dati|sync_commit|sync_controllo_ms|sync_nota')
     await write("'Aggiornamenti'!K2:R2",[['error','','','','','',String(Date.now()),'Controllo istruzioni GitHub non riuscito.']]);
   } catch(_) {}
  }
 }
 let windows={status:'disabled'};
 if(cfg.group==='production'&&cfg.auto===true) {
  try {
   const py=path.join(process.env.LOCALAPPDATA,'RamblaAIStudio','venv','Scripts','python.exe');
   windows=JSON.parse(execFileSync(py,[path.join(__dirname,'windows_update.py'),configPath,'tick'],
    {encoding:'utf8',timeout:45000,windowsHide:true}));
  } catch(e) {
   let detail='Controllo Windows non riuscito.';
   try { const result=JSON.parse(String(e.stdout||'')); if(result.message) detail=result.message; } catch(_) {}
   await status('blocked',release.version,detail);return;
  }
  if(windows.status==='waiting') {await status('available',release.version,'Aggiornamento Windows in attesa della fine del lavoro.');return}
  if(windows.status==='blocked') {await status('blocked',release.version,'Aggiornamento Windows sospeso; verifica richiesta.');return}
  if(!['disabled','idle','installed'].includes(windows.status)) {await status('blocked',release.version,'Stato aggiornamento Windows inatteso.');return}
  if(Number.isSafeInteger(release.requiresWindows) && (windows.status==='disabled'||!Number.isSafeInteger(windows.installed)||windows.installed<release.requiresWindows)) {
   await status('available',release.version,'In attesa della versione Windows richiesta.');return;
  }
 }
 if(cfg.group==='production'&&cfg.auto!==true&&Number.isSafeInteger(release.requiresWindows)) {
  const winState=path.join(cfg.stateDir,'windows-state.json');
  if(!fs.existsSync(winState)||json(winState).installed<release.requiresWindows) {
   await status('available',release.version,'In attesa della versione Windows richiesta.');return;
  }
 }
 if(release.approved!==true||release.version<=state.installed){
  const synced=await syncGithubStatus();
  await status('idle',0,!synced?'Stato GitHub non sincronizzato; nuovo tentativo al prossimo controllo.':windows.status==='installed'?'Aggiornamento Windows installato.':'Nessuna nuova release approvata.');return
 }
 if(state.blocked===release.version){await status('blocked',release.version,'Release bloccata; richiede correzione e nuovo numero di release.');return}
 // Fetch commits from existing named candidate branches, never execute repository commands.
 try{
  git('fetch','--no-tags','origin',
   'refs/heads/codex/kura-istruzioni-candidata-20261201',
   'refs/heads/codex/kura-istruzioni-consenso-20261201',
   'refs/heads/codex/kura-studio-lab-20261201');
  await plan(release,cfg,io);
 }catch(_){state.blocked=release.version;save();await status('blocked',release.version,'Base pubblicata, bozza o impronta GitHub incompatibile.');return}
 const requested=(await read("'Aggiornamenti'!F2:F2"))[0]?.[0];
 if(cfg.auto!==true&&String(requested)!==String(release.version)){await status('available',release.version,'Release approvata pronta per il proprietario.');return}
 // No worker restart. Wait for active production requests to clear before touching deployments.
 const queue=await read("'Richieste'!K2:K");
 if(queue.some(r=>/^(Da elaborare|In lavorazione|In coda al render|Render in corso|Caricamento su Drive)/i.test(String(r[0]||'')))){
  await status('available',release.version,'In attesa che la coda sia libera.');return;
 }
 state.inflight=release.version;save();
 await status('installing',release.version,'Installazione della release approvata.');
 try{
  const result=await install(release,cfg,io);
  state.installed=release.version;state.inflight=0;state.blocked=0;
  state.deployments=Object.fromEntries(result.map(item=>[item.channel,item.version]));save();
  const synced=await syncGithubStatus();
  await status('installed',release.version,'Installata: '+result.map(r=>r.channel+' v'+r.version).join(', ')+(synced?'. Ricarica il portale.':'. Sincronizzazione GitHub in attesa.'));
 }catch(_){
  // Keep the durable in-flight marker until a local operator verifies rollback.
  state.blocked=release.version;save();
  await status('blocked',release.version,'Rilascio non confermato; verifica rollback e backup sul PC.');
 }
 } finally {releaseLock();}
}
main().catch(()=>{console.error('KURA updater: operazione non completata. Verificare configurazione/stato locale; nessun token nei log.');process.exitCode=1;});
