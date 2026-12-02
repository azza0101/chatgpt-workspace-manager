'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const {publishGithubStatus,collectConfirmedChannels}=require('./github-status.cjs');
test('writes a separate status commit without changing source branches',()=>{
 const calls=[];
 const git=(args,input)=>{
  calls.push({args,input});
  if(args[0]==='ls-remote') return '';
  if(args[0]==='hash-object') return 'a'.repeat(40);
  if(args[0]==='mktree') return 'b'.repeat(40);
  if(args.includes('commit-tree')) return 'c'.repeat(40);
  return '';
 };
 assert.equal(publishGithubStatus(git,{schema:1,version:20}),true);
 assert.equal(calls.find(x=>x.args[0]==='push').args[2], 'c'.repeat(40)+':refs/heads/codex/kura-live-status');
 assert(!calls.some(x=>x.args.includes('--force')));
});
test('does not create commits when the status is unchanged',()=>{
 const calls=[];const status={schema:1,version:20};
 const git=(args)=>{
  calls.push(args);
  if(args[0]==='ls-remote') return 'a'.repeat(40)+'\trefs/heads/codex/kura-live-status';
  if(args[0]==='show') return JSON.stringify(status,null,2)+'\n';
  return '';
 };
 assert.equal(publishGithubStatus(git,status),false);
 assert(!calls.some(x=>x[0]==='push'));
});
test('a stale Google read never downgrades the published status',async()=>{
 const checks=[];
 const io={deployment:async()=>({versionNumber:21}),confirmDeployment:async(t,v)=>checks.push(v),
  content:async(_,v)=>v===undefined?[{name:'head'}]:[{name:'v'+v}],
  hash:s=>'hash:'+s};
 const channels=await collectConfirmedChannels([{channel:'kiwi'}],io,{kiwi:23},
  files=>'fingerprint:'+files[0].name);
 assert.deepEqual(checks,[23]);assert.equal(channels.kiwi.version,23);
 assert.equal(channels.kiwi.files[0].name,'v23');
});
