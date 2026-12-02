'use strict';
// A separate branch contains only version numbers and hashes, never source or tokens.
function publishGithubStatus(git,status) {
 const branch='refs/heads/codex/kura-live-status', tracking='refs/remotes/origin/codex/kura-live-status';
 const listing=git(['ls-remote','--heads','origin',branch]).trim();
 const previous=listing ? listing.split(/\s+/)[0] : '';
 if(previous && !/^[a-f0-9]{40}$/.test(previous)) throw Error('Riferimento stato GitHub non valido');
 if(previous) git(['fetch','--no-tags','origin','+'+branch+':'+tracking]);
 const content=JSON.stringify(status,null,2)+'\n';
 if(previous) {
  try { if(git(['show',tracking+':production-status.json'])===content) return false; } catch(_) {}
 }
 const blob=git(['hash-object','-w','--stdin'],content).trim();
 const tree=git(['mktree'],'100644 blob '+blob+'\tproduction-status.json\n').trim();
 const args=['-c','user.name=KURA Studio','-c','user.email=kura-studio@users.noreply.github.com','commit-tree',tree];
 if(previous) args.push('-p',previous);
 args.push('-m','Update KURA production fingerprints');
 const commit=git(args).trim();
 if(!/^[a-f0-9]{40}$/.test(commit)) throw Error('Commit dello stato non valido');
 // The push must be a fast-forward; never force over somebody else's update.
 git(['push','origin',commit+':'+branch]);
 return true;
}
async function collectConfirmedChannels(targets,io,known,fingerprint) {
 const channels={};
 for(const t of targets) {
  const dep=await io.deployment(t);
  const version=Math.max(dep.versionNumber,Number(known?.[t.channel]||0));
  if(!Number.isSafeInteger(version)||version<1) throw Error('Versione pubblicata non valida');
  await io.confirmDeployment(t,version);
  const [head,base]=await Promise.all([io.content(t),io.content(t,version)]);
  channels[t.channel]={version,headHash:fingerprint(head),
   files:base.map(f=>({name:f.name,type:f.type,sha256:io.hash(f.source)}))};
 }
 return channels;
}
module.exports={publishGithubStatus,collectConfirmedChannels};
