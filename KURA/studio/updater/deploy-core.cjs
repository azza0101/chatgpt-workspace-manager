'use strict';
// A deployment transaction with injected I/O. No model calls, no local code updates.
const fs=require('node:fs'),os=require('node:os'),crypto=require('node:crypto');
function acquireLocalLock(file,opts={}) {
 const pid=opts.pid??process.pid,nonce=crypto.randomUUID();
 const alive=opts.isAlive??(id=>{try{process.kill(id,0);return true}catch(e){return e.code!=='ESRCH'}});
 const boot=opts.bootMs??(Date.now()-os.uptime()*1000);
 function create(){
  const fd=fs.openSync(file,'wx');
  try{fs.writeFileSync(fd,JSON.stringify({pid,nonce}));}
  catch(e){fs.closeSync(fd);try{fs.unlinkSync(file)}catch(_){}throw e}
  let closed=false;
  return ()=>{
   if(closed)return;closed=true;
   let ours=false;try{ours=JSON.parse(fs.readFileSync(file,'utf8')).nonce===nonce}catch(_){}
   fs.closeSync(fd);
   if(ours)fs.unlinkSync(file);
  };
 }
 try{return create()}catch(e){if(e.code!=='EEXIST')throw e}
 const guard=file+'.reclaim';let fd;
 try{fd=fs.openSync(guard,'wx')}catch(_){throw Error('Installer locked; another recovery is active')}
 try{
  let stat,content;
  try{stat=fs.statSync(file);content=fs.readFileSync(file,'utf8')}
  catch(e){if(e.code==='ENOENT')return create();throw e}
  let previous=null;try{previous=JSON.parse(content)}catch(_){}
  const dead=previous&&Number.isSafeInteger(previous.pid)&&previous.pid>0&&!alive(previous.pid);
  const beforeBoot=!content.trim()&&stat.mtimeMs+60000<boot;
  if(!dead&&!beforeBoot)throw Error('Installer locked; owner still active or unknown');
  fs.unlinkSync(file);
  try{return create()}catch(e){if(e.code==='EEXIST')throw Error('Installer locked; another installer started');throw e}
 } finally {fs.closeSync(fd);fs.unlinkSync(guard)}
}
function invariant(ok, msg) { if (!ok) throw new Error(msg); }
const allowed = new Map([
 ['Code','SERVER_JS'],['Studio','HTML'],['Istruzioni','SERVER_JS'],
 ['IstruzioniOriginali','SERVER_JS'],['Aggiornamenti','SERVER_JS']
]);
function clean(files) {
 const result=files.map(({name,type,source})=>({name,type,source}));
 invariant(new Set(result.map(f=>f.name)).size===result.length,'Duplicate script files');
 invariant(result.some(f=>f.name==='appsscript'&&f.type==='JSON'),'Manifest missing');
 return result.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
}
function fingerprint(files,hash) { return hash(JSON.stringify(clean(files))); }
async function confirm(io,target,version) {
 if(io.confirmDeployment) return io.confirmDeployment(target,version);
 invariant((await io.deployment(target)).versionNumber===version,'Deployment not verified');
}
function validate(release,cfg) {
 invariant(release.schema===1&&release.approved===true&&Number.isSafeInteger(release.version)&&release.version>0,'Release not approved');
 invariant(release.group===cfg.group,'Wrong channel');
 invariant(Array.isArray(release.targets)&&release.targets.length===cfg.targets.length,'Incomplete target list');
 invariant(new Set(release.targets.map(t=>t.channel)).size===release.targets.length,'Duplicate target');
 for(const t of release.targets) {
  invariant(cfg.targets.some(c=>c.channel===t.channel),'Unknown target');
  invariant(Number.isSafeInteger(t.baseVersion)&&t.baseVersion>0,'Invalid base version');
  invariant(/^[a-f0-9]{64}$/.test(t.headHash),'Invalid HEAD fingerprint');
  invariant(/^[a-f0-9]{40}$/.test(t.commit),'Unpinned commit');
  invariant(Array.isArray(t.files)&&t.files.length>0&&new Set(t.files.map(f=>f.name)).size===t.files.length,'Invalid patch');
  for(const f of t.files) {
   invariant(allowed.get(f.name)===f.type,'File not permitted');
   invariant((f.before===null||/^[a-f0-9]{64}$/.test(f.before))&&/^[a-f0-9]{64}$/.test(f.after),'Invalid checksum');
   invariant(f.path==='KURA/studio/apps-script/'+f.name+(f.type==='HTML'?'.html':'.gs'),'Unexpected source path');
  }
 }
}
async function plan(release,cfg,io) {
 validate(release,cfg);
 const planned=[];
 for(const t of release.targets) {
  const c=cfg.targets.find(c=>c.channel===t.channel);
  const dep=await io.deployment(c);
  invariant(dep.versionNumber===t.baseVersion,'Published version changed: '+t.channel);
  const head=clean(await io.content(c));
  invariant(fingerprint(head,io.hash)===t.headHash,'Unpublished editor changes: '+t.channel);
  const base=clean(await io.content(c,t.baseVersion));
  const map=new Map(base.map(f=>[f.name,f]));
  for(const f of t.files) {
   const previous=map.get(f.name);
   invariant(f.before===null?!previous:previous&&previous.type===f.type&&io.hash(previous.source)===f.before,'Base file changed: '+f.name);
   const source=await io.source(t.commit,f.path);
   invariant(io.hash(source)===f.after,'GitHub checksum mismatch: '+f.name);
   map.set(f.name,{name:f.name,type:f.type,source});
  }
  const next=clean([...map.values()]);
  invariant(JSON.stringify(base.find(f=>f.name==='appsscript'))===JSON.stringify(next.find(f=>f.name==='appsscript')),'Manifest changed');
  planned.push({c,dep,head,base,next,headHash:t.headHash});
 }
 return planned;
}
async function install(release,cfg,io) {
 const jobs=await plan(release,cfg,io);
 // Persist the original deployment configurations and editor contents before any mutation.
 await io.backup({version:release.version,jobs});
 const staged=[],changed=[];
 try {
  for(const j of jobs) {
   invariant(fingerprint(await io.content(j.c),io.hash)===j.headHash,'Editor changed after preflight');
   invariant((await io.deployment(j.c)).versionNumber===j.dep.versionNumber,'Deployment changed after preflight');
   try {
    await io.putContent(j.c,j.next);
    invariant(fingerprint(await io.content(j.c),io.hash)===fingerprint(j.next,io.hash),'Editor write not verified');
    const version=await io.createVersion(j.c,release.version);
    invariant(fingerprint(await io.content(j.c,version),io.hash)===fingerprint(j.next,io.hash),'Created version not verified');
    staged.push({...j,version});
   } finally {
    const current=fingerprint(await io.content(j.c),io.hash);
    // Never overwrite concurrent third-party edits.
    if(current===fingerprint(j.next,io.hash)&&current!==j.headHash) {
     await io.putContent(j.c,j.head);
     invariant(fingerprint(await io.content(j.c),io.hash)===j.headHash,'Editor restore not verified');
    } else invariant(current===j.headHash,'Concurrent editor change; restore manually from backup');
   }
  }
  for(const j of staged) {
   invariant((await io.deployment(j.c)).versionNumber===j.dep.versionNumber,'Deployment changed before publish');
   // Record before the network call so ambiguous timeouts can be checked.
   changed.push(j);
   await io.publish(j.c,{...j.dep,versionNumber:j.version});
   await confirm(io,j.c,j.version);
  }
  return staged.map(j=>({channel:j.c.channel,version:j.version}));
 } catch(e) {
  const failed=[];
  for(const j of changed.reverse()) {
   try {
    // A timed-out PUT can still apply later. Only restore after the new version is
    // actually confirmed; otherwise retain the in-flight marker for inspection.
    await confirm(io,j.c,j.version);
    await io.publish(j.c,j.dep);
    await confirm(io,j.c,j.dep.versionNumber);
   }catch(_){failed.push(j.c.channel);}
  }
  if(failed.length)throw Error('Rollback not verified: '+failed.join(',')+'. Use local backup.');
  throw e;
 }
}
module.exports={clean,fingerprint,validate,plan,install,acquireLocalLock};
