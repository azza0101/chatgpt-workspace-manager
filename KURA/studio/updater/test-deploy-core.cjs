'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {fingerprint,install}=require('./deploy-core.cjs');
const {acquireLocalLock}=require('./deploy-core.cjs');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const hash=s=>crypto.createHash('sha256').update(s,'utf8').digest('hex');
function fixture() {
 const original=[{name:'appsscript',type:'JSON',source:'{}'},{name:'Code',type:'SERVER_JS',source:'old'}];
 const cfg={group:'production',targets:[{channel:'owner'}]};
 const release={schema:1,group:'production',approved:true,version:2,targets:[{
  channel:'owner',baseVersion:1,headHash:fingerprint(original,hash),commit:'a'.repeat(40),
  files:[{name:'Code',type:'SERVER_JS',path:'KURA/studio/apps-script/Code.gs',before:hash('old'),after:hash('new')}]
 }]};
 let head=original, version=1, staged; const publishes=[];
 const io={hash,content:async(_,v)=>v===undefined?head:(v===1?original:staged),
  deployment:async()=>({versionNumber:version}),source:async()=> 'new',backup:async()=>{},
  putContent:async(_,files)=>{head=files},createVersion:async()=>{staged=head;return 2},
  publish:async(_,d)=>{version=d.versionNumber;publishes.push(version)},
  confirmDeployment:async(_,v)=>assert.equal(version,v)};
 return {cfg,release,io,publishes,getVersion:()=>version};
}
test('confirmed deployment succeeds without rewriting the editor',async()=>{
 const f=fixture();
 assert.deepEqual(await install(f.release,f.cfg,f.io),[{channel:'owner',version:2}]);
 assert.deepEqual(f.publishes,[2]);
});
test('failed confirmation blocks instead of assuming an old read proves rollback',async()=>{
 const f=fixture();
 f.io.confirmDeployment=async()=>{throw Error('not confirmed')};
 await assert.rejects(install(f.release,f.cfg,f.io),/Rollback not verified/);
 assert.deepEqual(f.publishes,[2]);
});
test('confirmed new deployment rolls back if publication reports an error',async()=>{
 const f=fixture();
 const publish=f.io.publish;
 f.io.publish=async(t,d)=>{await publish(t,d);if(d.versionNumber===2) throw Error('timeout after write')};
 await assert.rejects(install(f.release,f.cfg,f.io),/timeout after write/);
 assert.deepEqual(f.publishes,[2,1]); assert.equal(f.getVersion(),1);
});
test('updater recovers a dead owner without admitting a second installer',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kura-lock-test-')), file=path.join(dir,'update.lock');
 try{
  fs.writeFileSync(file,JSON.stringify({pid:99999,nonce:'old'}));
  const release=acquireLocalLock(file,{isAlive:()=>false,pid:101});
  assert.throws(()=>acquireLocalLock(file,{isAlive:()=>true,pid:102}),/locked/i);
  assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).pid,101);
  release(); assert.equal(fs.existsSync(file),false);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
test('updater recovers an empty lock only when it predates the last boot',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kura-lock-test-')), file=path.join(dir,'update.lock');
 try{
  const boot=Date.now()-3*3600000,old=new Date(Date.now()-6*3600000);
  fs.writeFileSync(file,'');fs.utimesSync(file,old,old);
  const release=acquireLocalLock(file,{bootMs:boot,pid:101});release();
  fs.writeFileSync(file,'');
  assert.throws(()=>acquireLocalLock(file,{bootMs:boot,pid:101}),/locked/i);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
test('updater never takes an active or concurrently reclaimed lock',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kura-lock-test-')), file=path.join(dir,'update.lock');
 try{
  fs.writeFileSync(file,JSON.stringify({pid:222,nonce:'live'}));
  assert.throws(()=>acquireLocalLock(file,{isAlive:()=>true,pid:101}),/locked/i);
  fs.writeFileSync(file+'.reclaim','busy');
  assert.throws(()=>acquireLocalLock(file,{isAlive:()=>false,pid:101}),/locked/i);
  assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).pid,222);
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
