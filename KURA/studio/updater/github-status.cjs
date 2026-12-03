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
const catalogCrypto = require('node:crypto');
const KURA_GITHUB_SET = 'omni-kura-positivo';
function normalizedInstruction(text) {
 if(typeof text!=='string') throw Error('Testo istruzioni non valido.');
 return text.replace(/\r\n/g,'\n').replace(/\n+$/,'');
}
function instructionFingerprint(creative,style) {
 return catalogCrypto.createHash('sha256').update(JSON.stringify([normalizedInstruction(creative),normalizedInstruction(style)]),'utf8').digest('hex');
}
function latestInstruction(rows) {
 if(!Array.isArray(rows) || rows[0]?.slice(0,5).join('|')!=='ID revisione|ID set|Versione|SHA-256|Dati 1')
  throw Error('Catalogo istruzioni non configurato.');
 const found=new Map();
 for(const row of rows.slice(1)) {
  if(row[1]!==KURA_GITHUB_SET) continue;
  const [id,setId,version,hash,...chunks]=row;
  const number=Number(version);
  if(!Number.isSafeInteger(number)||number<1||id!==setId+'@'+version||!/^[a-f0-9]{64}$/.test(hash||'')||found.has(number))
   throw Error('Indice delle istruzioni non valido.');
  const parts=chunks.filter(x=>x!=='');
  if(!parts.length||parts.some(x=>typeof x!=='string'||!x.startsWith('~'))) throw Error('Copia delle istruzioni incompleta.');
  const b64=parts.map(x=>x.slice(1)).join('');
  if(!/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) throw Error('Copia delle istruzioni non valida.');
  const raw=Buffer.from(b64,'base64');
  if(raw.toString('base64')!==b64||catalogCrypto.createHash('sha256').update(raw).digest('hex')!==hash)
   throw Error('Impronta delle istruzioni non valida.');
  const value=JSON.parse(raw.toString('utf8'));
  if(value.schema!==1||value.setId!==setId||value.revisionId!==id||value.version!==number||value.format!=='omni'||
     typeof value.creativeText!=='string'||typeof value.styleText!=='string'||!value.name||value.locked)
   throw Error('Set KURA Base non valido.');
  found.set(number,{revisionId:id,hash,creativeText:value.creativeText,styleText:value.styleText});
 }
 if(!found.size) throw Error('KURA Base non presente nel catalogo.');
 return found.get(Math.max(...found.keys()));
}
function evaluateInstructionSync({rows,candidate,baseline,pendingHash}) {
 const current=latestInstruction(rows);
 const creativeText=normalizedInstruction(candidate?.creativeText),styleText=normalizedInstruction(candidate?.styleText);
 if(!creativeText.trim()||!/^GLOBAL KURA STYLE\s*&\s*RULES\b/i.test(styleText)||Buffer.byteLength(creativeText+styleText,'utf8')>30000)
  throw Error('Istruzioni o stile GitHub non validi.');
 if(!/^[a-f0-9]{40}$/.test(candidate?.commit||'')) throw Error('Commit istruzioni non valido.');
 const currentHash=instructionFingerprint(current.creativeText,current.styleText);
 const candidateHash=instructionFingerprint(creativeText,styleText);
 let anchor=baseline;
 if(pendingHash&&currentHash===pendingHash) anchor={revisionId:current.revisionId,hash:currentHash};
 if(currentHash===candidateHash) return {state:'idle',baseline:{revisionId:current.revisionId,hash:currentHash},payload:null,candidateHash};
 if(anchor&&candidateHash===anchor.hash) return {state:'idle',baseline:anchor,payload:null,candidateHash};
 if(!anchor||!/^omni-kura-positivo@[1-9]\d*$/.test(anchor.revisionId||'')||!/^[a-f0-9]{64}$/.test(anchor.hash||'')||anchor.hash!==currentHash)
  return {state:'conflict',baseline:anchor||null,payload:null,candidateHash};
 const payload={schema:1,setId:KURA_GITHUB_SET,baseRevisionId:current.revisionId,baseHash:current.hash,
  creativeText,styleText,fingerprint:candidateHash,commit:candidate.commit};
 return {state:'available',baseline:anchor,payload,candidateHash};
}
async function syncGithubInstructionCatalog({git,read,write,state,save,now}) {
 const registry=await read("'Aggiornamenti'!K1:R2");
 if(registry[0]?.join('|')!=='sync_stato|sync_impronta|sync_base|sync_base_sha|sync_dati|sync_commit|sync_controllo_ms|sync_nota')
  throw Error('Registro istruzioni non configurato.');
 const ref='refs/remotes/origin/codex/kura-release-channel';
 const commit=git('rev-parse',ref).trim();
 const prefix='KURA/studio/istruzioni/kura-base-v2/';
 const candidate={commit,creativeText:git('show',commit+':'+prefix+'istruzioni-creative.txt'),
  styleText:git('show',commit+':'+prefix+'GLOBAL-stile.txt')};
 const previous=state.instructionSync||{};
 const result=evaluateInstructionSync({rows:await read("'Istruzioni'!A1:Z"),candidate,
  baseline:previous.baseline,pendingHash:previous.pendingHash});
 state.instructionSync={baseline:result.baseline,pendingHash:result.state==='available'?result.candidateHash:null};
 save();
 const payload=result.payload?'~'+Buffer.from(JSON.stringify(result.payload),'utf8').toString('base64'):'';
 const note=result.state==='available'?'Aggiornamento delle istruzioni da GitHub disponibile.':
  result.state==='conflict'?'Il set è stato modificato anche nell’app. Confronta le versioni prima di aggiornare.':'Istruzioni aggiornate.';
 await write("'Aggiornamenti'!K2:R2",[[result.state,result.candidateHash,
  result.payload?.baseRevisionId||'',result.payload?.baseHash||'',payload,candidate.commit,String(now()),note]]);
 return result;
}
module.exports={publishGithubStatus,collectConfirmedChannels,evaluateInstructionSync,instructionFingerprint,syncGithubInstructionCatalog};
