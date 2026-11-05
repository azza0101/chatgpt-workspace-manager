/* CWM v0.4 — project directory / project-page scanner coordinator.
   Uses only normal Chrome tabs and DOM visible to a logged-in user.
   Never requests private ChatGPT endpoints. */
let activeScan=null;
const RESULT_KEY="cwm-deep-scan-result";
const nativeUrl=(value)=>{
  try{
    const u=new URL(value);
    if(!["chatgpt.com","chat.openai.com"].includes(u.hostname)||u.protocol!=="https:")return null;
    // The content script verifies the page title; do not guess a fixed route.
    // Accept same-site pages only, and reject conversation pages.
    if(/^\/c\/|\/c\/[^/]+$/.test(u.pathname))return null;
    return u.origin+u.pathname;
  }catch{return null;}
};
const pageUrl=(value)=>{
  try{
    const u=new URL(value);
    if(!["chatgpt.com","chat.openai.com"].includes(u.hostname)||u.protocol!=="https:")return null;
    if(!/^\/g\/g-p-[^/]+(?:\/project)?\/?$/.test(u.pathname)&&!/^\/(?:projects?|project)\/[^/]+\/?$/.test(u.pathname))return null;
    return u.origin+u.pathname;
  }catch{return null;}
};
function sleep(ms){return new Promise(resolve=>setTimeout(resolve,ms));}
async function report(job,details){
  job.trace ||= [];
  const redact=v=>String(v??"").replace(/g-p-[^/?#]+/g,"g-p-[id]").replace(/\/c\/[^/?#]+/g,"/c/[id]");
  job.trace.push({
    at:new Date().toISOString().slice(11,19),event:String(details.phase||"info").slice(0,40),
    current:redact(details.current).slice(0,140),path:redact(details.path).slice(0,220),
    index:details.index??null,total:details.total??null,
    projects:details.projects??null,chats:details.chats??null,
    method:details.method??null,urlFound:details.urlFound??null,
    attempts:Array.isArray(details.attempts)?details.attempts.slice(0,3):null
  });
  if(job.trace.length>200)job.trace.shift();
  if(!job.originTabId)return;
  try {await chrome.tabs.sendMessage(job.originTabId,{type:"CWM_DEEP_SCAN_PROGRESS",scanId:job.id,...details});}
  catch { /* user may have closed the origin tab */ }
}
async function waitMessage(tabId,type,payload,timeoutMs=21000){
  const started=Date.now();
  while(Date.now()-started<timeoutMs){
    const tab=await chrome.tabs.get(tabId);
    if(tab.status==="complete"){
      try{
        const response=await chrome.tabs.sendMessage(tabId,{type,...payload});
        if(response?.ok)return response.result;
        if(response?.error)throw Error(response.error);
      }catch(error){
        // During navigation the content script can be temporarily unavailable.
        if(!/Receiving end does not exist|message port closed|Could not establish connection/i.test(String(error)))
          throw error;
      }
    }
    await sleep(450);
  }
  throw Error("Pagina non disponibile o non caricata (timeout "+type+").");
}
async function navigate(tabId,url,expectedPath){
  await chrome.tabs.update(tabId,{url:url+"#cwm-scan"});
  const start=Date.now();
  while(Date.now()-start<23000){
    const tab=await chrome.tabs.get(tabId);
    if(tab.status==="complete"&&tab.url){
      const current=new URL(tab.url);
      if(current.pathname===expectedPath){await sleep(600);return;}
      if(Date.now()-start>12000 && current.pathname!==expectedPath)
        throw Error("Reindirizzamento alla pagina "+current.pathname);
    }
    await sleep(330);
  }
  throw Error("Navigazione non completata.");
}
// Fixed extension-owned function, executed in ChatGPT's MAIN JavaScript world.
// Unlike isolated content scripts, this can see React's actual onclick handler.
function clickNativeProjectInMainWorld(projectName){
  const normalize=x=>String(x||"").replace(/\s+/g," ").trim();
  if(location.pathname!=="/projects")return {clicked:false,reason:"not-on-projects-page"};
  if(typeof projectName!=="string"||!projectName.trim()||projectName.length>130)
    return {clicked:false,reason:"invalid-project-name"};
  const main=document.querySelector("main,[role='main']")||document.body;
  const leaf=[...main.querySelectorAll("span,p,strong,a,h2,h3,div")].find(el=>
    el.children.length===0&&normalize(el.textContent)===normalize(projectName)&&el.getClientRects().length>0);
  if(!leaf)return {clicked:false,reason:"project-title-not-found"};
  let target=null,depth=0;
  for(let el=leaf.parentElement;el&&el!==main&&depth<10;el=el.parentElement,depth++){
    const r=el.getBoundingClientRect();
    if(r.width<250||r.height<25||r.height>150)continue;
    if(el.getAttribute("role")==="presentation"&&typeof el.onclick==="function"){target=el;break;}
  }
  if(!target)return {clicked:false,reason:"main-world-react-handler-not-found",depth};
  Promise.resolve().then(()=>{try{target.click()}catch(e){console.warn("[CWM] Main-world click",e)}});
  return {clicked:true,via:"main-world-react-handler",handlerFound:true,
    role:target.getAttribute("role"),tag:target.tagName.toLowerCase()};
}
async function invokeNativeProjectClick(tabId,name){
  if(!chrome.scripting?.executeScript)return {clicked:false,reason:"scripting-permission-unavailable"};
  try{
    const results=await chrome.scripting.executeScript({
      target:{tabId},world:"MAIN",func:clickNativeProjectInMainWorld,args:[name]
    });
    return results?.find(r=>r.frameId===0)?.result||results?.[0]?.result||
      {clicked:false,reason:"no-main-world-result"};
  }catch(e){
    return {clicked:false,reason:"main-world-injection-error: "+String(e.message||e).slice(0,180)};
  }
}
async function resolveProjectRow(tabId,listUrl,project){
  const attempts=[];
  // Test both bubbling clicks on the title and a direct row-container click.
  // Each attempt is bounded, so unresolved projects no longer cost 13 seconds.
  for(const strategy of ["main-world","handler","leaf","ancestor"]){
    await navigate(tabId,listUrl,new URL(listUrl).pathname);
    const answer=strategy==="main-world"?
      await invokeNativeProjectClick(tabId,project.name):
      await waitMessage(tabId,"CWM_SCAN_OPEN_DIRECTORY_ENTRY",
        {name:project.name,strategy},9000);
    const entry={strategy,clicked:Boolean(answer?.clicked),via:answer?.via||null,
      tag:answer?.tag||null,role:answer?.role||null,handlerFound:Boolean(answer?.handlerFound),reason:answer?.reason||null};
    attempts.push(entry);
    if(!answer?.clicked)continue;
    for(let poll=0;poll<15;poll++){
      const tab=await chrome.tabs.get(tabId);
      if(tab.url)try{
        entry.observedPath=new URL(tab.url).pathname
          .replace(/g-p-[^/]+/g,"g-p-[id]")
          .replace(/\/c\/[^/]+/g,"/c/[id]");
      }catch{/* Malformed tab URL */}
      const found=tab.url?pageUrl(tab.url):null;
      if(found&&found!==listUrl){
        entry.opened=true;
        return {url:found,attempts};
      }
      await sleep(250);
    }
    entry.reason=entry.observedPath&&entry.observedPath!=="/projects"?
      "URL aperto ma non riconosciuto: "+entry.observedPath:
      "Il clic non ha modificato l'URL del Progetto";
  }
  return {url:null,attempts};
}
async function directoryCandidates(homeUrl){
  const host=new URL(homeUrl).hostname;
  const list=[],seen=new Set();
  const add=value=>{
    try{
      const u=new URL(value);
      if(u.hostname!==host||u.protocol!=="https:")return;
      if(/\/c\/|\/g\/g-p-/.test(u.pathname))return;
      const url=u.origin+u.pathname;
      if(!seen.has(url)){seen.add(url);list.push(url);}
    }catch{/* Ignore unrelated URLs */}
  };
  // Confirmed native route: try /projects without history permission or menu clicks.
  add(new URL("/projects",homeUrl).href);
  if(chrome.tabs?.query){
    try{
      const opened=await chrome.tabs.query({url:["https://chatgpt.com/*","https://chat.openai.com/*"]});
      for(const tab of opened.slice(0,30)){
        if(!tab.id||!tab.url||tab.url.includes("#cwm-scan"))continue;
        try{
          const result=await chrome.tabs.sendMessage(tab.id,{type:"CWM_SCAN_IS_DIRECTORY"});
          if(result?.ok&&result.result?.verified)add(tab.url);
        }catch{/* Not every tab has a running content script */}
      }
    }catch{/* Ignore browser tab enumeration errors */}
  }
  if(chrome.permissions?.contains&&chrome.history?.search){
    try{
      const hasHistory=await chrome.permissions.contains({permissions:["history"]});
      if(hasHistory){
        const records=await chrome.history.search({
          text:"chatgpt.com",startTime:Date.now()-365*86400000,maxResults:3000
        });
        for(const item of records){
          if(!item.url||!/(?:^|[\s|—-])(?:progetti|projects)(?:$|[\s|—-])/i.test(item.title||""))continue;
          add(item.url);
          if(list.length>=15)break;
        }
      }
    }catch{/* History access is optional */}
  }
  return list.slice(0,15);
}
async function deepScan(job){
  let tabId=null;
  const projects=[],chats=[],warnings=[],details=[];
  let diagnostics=null;
  const progress=async(phase,current,index,total,extra={})=>report(job,{phase,current,index,total,...extra});
  try{
    await progress("starting","Ricerca automatica della pagina Progetti",0,0);
    // Start from the genuine ChatGPT home. The current Projects route is
    // discovered by clicking its native sidebar entry; no hardcoded URL.
    const worker=await chrome.tabs.create({url:job.homeUrl+"#cwm-scan",active:false});
    tabId=worker.id;
    let directoryUrl=null;
    const candidates=await directoryCandidates(job.homeUrl);
    for(const candidate of candidates){
      if(job.cancelled)throw Error("Interrotto dall'utente.");
      const candidatePath=new URL(candidate).pathname;
      await progress("candidate","Provo indirizzo Progetti",0,0,{path:candidatePath});
      try{
        await navigate(tabId,candidate,candidatePath);
        if(new URL(candidate).pathname==="/projects"){
          directoryUrl=candidate;job.discoveryMethod="canonical-route";
          await progress("candidate-confirmed","Pagina /projects raggiunta",0,0,{path:candidatePath});
          break;
        }
        const check=await waitMessage(tabId,"CWM_SCAN_IS_DIRECTORY",{},12000);
        if(check?.verified){directoryUrl=candidate;job.discoveryMethod="visited-url";break;}
      }catch(error){
        await progress("candidate-rejected","Percorso non raggiungibile",0,0,{path:candidatePath});
      }
    }
    if(!directoryUrl)await navigate(tabId,job.homeUrl,new URL(job.homeUrl).pathname);
    let discovered=directoryUrl?{clicked:true,alreadyHere:true,url:directoryUrl}:
      await waitMessage(tabId,"CWM_SCAN_FIND_DIRECTORY",{},24000);
    for(let menuAttempt=0;discovered.openedMenu && !discovered.clicked && menuAttempt<4;menuAttempt++){
      if(job.cancelled)throw Error("Scansione interrotta.");
      await sleep(500);
      discovered=await waitMessage(tabId,"CWM_SCAN_FIND_DIRECTORY",{},12000);
    }
    if(!discovered.clicked)
      throw Error(discovered.reason||"Voce Progetti non individuata automaticamente.");
    if(!directoryUrl&&discovered.alreadyHere)directoryUrl=discovered.url;
    for(let attempt=0;!directoryUrl&&attempt<42;attempt++){
      if(job.cancelled)throw Error("Scansione interrotta.");
      await sleep(400);
      try{
        const check=await chrome.tabs.sendMessage(tabId,{type:"CWM_SCAN_IS_DIRECTORY"});
        if(check?.ok&&check.result?.verified){
          const tab=await chrome.tabs.get(tabId);
          directoryUrl=(tab.url||job.homeUrl).split("#")[0];
          break;
        }
      }catch{/* Navigation is changing the content script. */}
    }
    if(!directoryUrl)
      throw Error("La navigazione Progetti non è arrivata all'elenco. Il menu nativo potrebbe essere cambiato.");
    job.listUrl=directoryUrl;
    await progress("directory","Pagina Progetti individuata automaticamente",0,0,{path:new URL(directoryUrl).pathname});
    const directory=await waitMessage(tabId,"CWM_SCAN_DIRECTORY_PAGE",{},25000);
    if(!directory.verified||!directory.projects?.length)
      throw Error("La pagina Progetti è stata trovata, ma le righe non sono state riconosciute.");
    projects.push(...directory.projects);
    warnings.push(...(directory.warnings||[]));
    if(directory.customSelectorUsed)
      await progress("selector-override","Selettore Debug Lab attivo",0,projects.length,{
        projects:projects.length,method:"custom-selector",urlFound:directory.customSelectorMatches||0
      });
    for(let i=0;i<directory.projects.length&&i<150;i++){
      const p=directory.projects[i];
      await progress("project-found",p.name,i+1,directory.projects.length,{
        method:p.source||"unknown",urlFound:Boolean(p.url),
        path:p.url?new URL(p.url).pathname:""
      });
    }
    await progress("directory","Rilevati "+projects.length+" Progetti",0,projects.length,
      {projects:projects.length,resolved:projects.filter(p=>p.url).length});
    const limit=150;
    for(let i=0;i<projects.length&&i<limit;i++){
      if(job.cancelled)throw Error("Interrotto dall'utente.");
      const p=projects[i];
      let url=p.url?pageUrl(p.url):null,openAttempts=[];
      if(!url){
        try{
          const resolved=await resolveProjectRow(tabId,job.listUrl,p);
          url=resolved.url;openAttempts=resolved.attempts;
          await progress(url?"project-opened":"project-open-failed",p.name,i+1,projects.length,{
            method:openAttempts.map(a=>a.via||a.strategy).join(" -> "),
            urlFound:Boolean(url),attempts:openAttempts
          });
          if(url){p.url=url;p.key=url;p.confidence="resolved-navigation";}
        }catch(e){
          warnings.push(p.name+": errore navigazione ("+String(e.message||e)+")");
          await progress("project-open-error",p.name,i+1,projects.length,{method:String(e.message||e)});
        }
      }
      if(!url){
        const reason=openAttempts.length?
          openAttempts.map(a=>a.strategy+": "+(a.reason||a.via||"senza URL")).join("; "):
          "Riga trovata ma URL Progetto non ricavabile";
        details.push({name:p.name,chats:0,status:"unresolved",reason});
        await progress("project",p.name,i+1,projects.length,{chats:chats.length,unresolved:true});
        continue;
      }
      try{
        await navigate(tabId,url,new URL(url).pathname);
        const result=await waitMessage(tabId,"CWM_SCAN_PROJECT_PAGE",{project:p},25000);
        if(result.diagnostics){
          await progress("project-page-diagnostics",p.name,i+1,projects.length,{
            chats:result.diagnostics.acceptedChats,
            method:"link elementi="+result.diagnostics.chatLinkElements+
              ", tutti gli anchor="+result.diagnostics.anchorElements+
              ", possibili righe="+result.diagnostics.potentialRows,
            path:result.diagnostics.path
          });
        }
        const confirmed=Array.isArray(result.chats)?result.chats.filter(c=>c.confidence==="project-main"||c.confidence==="project-url"):[];
        for(const chat of confirmed)chats.push(chat);
        if(result.warnings?.length)warnings.push(p.name+": "+result.warnings.join(" / "));
        details.push({name:p.name,chats:confirmed.length,status:confirmed.length?"scanned":"empty-or-unavailable",reason:(result.warnings||[]).join(" / ")});
        await progress("project",p.name,i+1,projects.length,{chats:chats.length,found:confirmed.length});
      }catch(e){
        warnings.push(p.name+": "+String(e.message||e));
        details.push({name:p.name,chats:0,status:"error",reason:String(e.message||e)});
        await progress("project",p.name,i+1,projects.length,{chats:chats.length,error:true});
      }
    }
    if(projects.length>limit)warnings.push("Raggiunto limite di "+limit+" Progetti.");
    return {projects,chats,details,warnings,limited:projects.length>limit,scannedProjects:details.filter(d=>d.status==="scanned").length,diagnostics,
      startedAt:job.startedAt,finishedAt:new Date().toISOString(),directoryUrl:job.listUrl,
      discoveryMethod:job.discoveryMethod||"native",trace:(job.trace||[]).slice(-200)};
  }catch(e){
    warnings.push(String(e.message||e));
    if(tabId!==null){
      try{
        const snapshot=await chrome.tabs.sendMessage(tabId,{type:"CWM_SCAN_DIAGNOSTICS"});
        if(snapshot?.ok)diagnostics=snapshot.result;
      }catch{/* Native page may already be closed. */}
    }
    return {projects,chats,details,warnings,diagnostics,limited:true,interrupted:job.cancelled,
      scannedProjects:details.filter(d=>d.status==="scanned").length,startedAt:job.startedAt,finishedAt:new Date().toISOString(),directoryUrl:job.listUrl,
      trace:(job.trace||[]).slice(-200)};
  }finally{
    if(tabId!==null){try{await chrome.tabs.remove(tabId);}catch{/* closed by user */}}
  }
}
async function runAndPublish(job){
  let result;
  try{result=await deepScan(job);}
  catch(e){result={projects:[],chats:[],details:[],warnings:[String(e.message||e)],limited:true,scannedProjects:0};}
  const entry={id:job.id,result,at:new Date().toISOString()};
  await chrome.storage.local.set({[RESULT_KEY]:entry});
  await report(job,{phase:"complete",current:"Scansione conclusa",total:result.projects.length,
    projects:result.projects.length,chats:result.chats.length,warnings:result.warnings.length});
  try{await chrome.tabs.sendMessage(job.originTabId,{type:"CWM_DEEP_SCAN_COMPLETE",scanId:job.id});}
  catch{/* page can read persisted result on next visit */}
  if(activeScan?.id===job.id)activeScan=null;
}
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
  if(msg?.type==="CWM_OPEN_HISTORY_PERMISSION"){
    if(!sender.tab?.id||!/^https:\/\/(?:chatgpt\.com|chat\.openai\.com)\//.test(sender.url||"")){
      respond({ok:false,error:"Origine non autorizzata."});return false;
    }
    chrome.tabs.create({url:chrome.runtime.getURL("history-access.html"),active:true})
      .then(()=>respond({ok:true})).catch(e=>respond({ok:false,error:String(e.message||e)}));
    return true;
  }
  if(!["CWM_SCAN_ALL_PROJECTS","CWM_CANCEL_DEEP_SCAN"].includes(msg?.type))return false;
  const verified=sender.tab?.id&&sender.url&&/^https:\/\/(?:chatgpt\.com|chat\.openai\.com)\//.test(sender.url);
  if(!verified){respond({ok:false,error:"Origine non autorizzata."});return false;}
  if(msg.type==="CWM_CANCEL_DEEP_SCAN"){
    if(activeScan&&activeScan.originTabId===sender.tab.id){activeScan.cancelled=true;respond({ok:true});}
    else respond({ok:false,error:"Nessuna scansione da fermare."});
    return false;
  }
  const homeUrl=(()=>{
    try{
      const u=new URL(sender.url||"");
      return u.protocol==="https:"&&["chatgpt.com","chat.openai.com"].includes(u.hostname)?u.origin+"/":null;
    }catch{return null;}
  })();
  if(!homeUrl){respond({ok:false,error:"Sito ChatGPT non riconosciuto."});return false;}
  if(activeScan){respond({ok:false,error:"Una scansione Progetti è già in corso."});return false;}
  const id="scan-"+Date.now()+"-"+Math.random().toString(36).slice(2,7);
  activeScan={id,originTabId:sender.tab.id,startedAt:new Date().toISOString(),homeUrl,listUrl:null,cancelled:false};
  respond({ok:true,scanId:id});
  runAndPublish(activeScan).catch(console.error);
  return false;
});
chrome.action.onClicked.addListener(async tab=>{
  if(!tab.id)return;
  try{
    const u=new URL(tab.url||"");
    if(["chatgpt.com","chat.openai.com"].includes(u.hostname)){
      await chrome.tabs.sendMessage(tab.id,{type:"CWM_TOGGLE"});return;
    }
  }catch{}
  await chrome.tabs.create({url:"https://chatgpt.com/"});
});
function ensureScanAlarm(){chrome.alarms.create("cwm-daily-scan",{delayInMinutes:10,periodInMinutes:1440});}
chrome.runtime.onInstalled.addListener(ensureScanAlarm);
chrome.runtime.onStartup.addListener(ensureScanAlarm);
chrome.alarms.onAlarm.addListener(async alarm=>{
  if(alarm.name!=="cwm-daily-scan")return;
  try{
    const tabs=await chrome.tabs.query({url:["https://chatgpt.com/*","https://chat.openai.com/*"]});
    const tab=tabs.find(t=>t.active&&!t.url?.includes("#cwm-scan"))||tabs.find(t=>!t.url?.includes("#cwm-scan"));
    if(!tab){await chrome.storage.local.set({"cwm-scan-pending":true});return;}
    try{
      await chrome.tabs.sendMessage(tab.id,{type:"CWM_DAILY_SCAN"});
      await chrome.storage.local.set({"cwm-scan-pending":false});
    }catch{await chrome.storage.local.set({"cwm-scan-pending":true});}
  }catch(e){console.warn("[CWM] Daily scan request",e);}
});