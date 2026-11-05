/* Workspace Manager v0.6 - live DOM probes and isolated JS sandbox.
   User JS receives a structural snapshot, never the live page or Chrome APIs. */
(() => {
 "use strict";
 if(window.CWMDebugLab)return;
 const KEY="cwm-debug-lab-v1";
 const MAX_LOGS=150;
 const defaults=()=>({
   selector:'main a[href], main [role="row"], main [data-testid*="project"]',
   code:"const matches = snapshot.nodes.filter(n => /project|progett|g-p-/i.test([n.testid,n.label,n.href].join(' ')));\nlog('Nodi con indicatori Progetti:', matches.length);\nreturn {pagina:snapshot.path, totale:snapshot.nodes.length, progetti:matches.slice(0,30)};",
   css:'/* Test temporaneo: incolla qui il CSS da provare. */',
   logs:[],output:"Pronto per una prova. Nessun codice viene eseguito automaticamente."
 });
 let data=defaults(), saveTimer=null, cssNode=null, active=false, activeFrame=null;
 const $=selector=>document.querySelector(selector);
 const make=(tag,cls,text)=>{
   const el=document.createElement(tag);
   if(cls)el.className=cls;
   if(text!==undefined)el.textContent=String(text);
   return el;
 };
 function sanitizeText(v,n=180){
   return String(v??"").replace(/\s+/g," ").trim().slice(0,n);
 }
 function mask(v){
   return String(v??"")
    .replace(/g-p-[A-Za-z0-9_-]+/g,"g-p-[project]")
    .replace(/\/c\/[A-Za-z0-9_-]+/g,"/c/[chat]")
    .replace(/\b(?:sk-|ghp_|gho_)[A-Za-z0-9_-]{10,}\b/g,"[secret]");
 }
 const projectsPage=()=>/^\/projects\/?$|^\/g\/g-p-[^/]+/.test(location.pathname);
 function summary(el){
   const href=el.getAttribute?.("href")||"";
   const label=el.getAttribute?.("aria-label")||"";
   const raw=projectsPage()?sanitizeText(el.textContent,95):"";
   const r=el.getBoundingClientRect?.();
   return {
     tag:el.tagName?.toLowerCase()||"",
     testid:sanitizeText(el.getAttribute?.("data-testid"),65),
     role:sanitizeText(el.getAttribute?.("role"),35),
     label:projectsPage()?sanitizeText(label,95):(/^(?:progetti|projects|altro|more|menu)$/i.test(label)?label:""),
     href:mask(href).slice(0,200),text:raw,
     visible:Boolean(r?.width&&r?.height),
     x:Math.round(r?.x||0),y:Math.round(r?.y||0),
     w:Math.round(r?.width||0),h:Math.round(r?.height||0)
   };
 }
 function snapshot(){
   // Never read the chat message DOM. Only headings, link and navigation metadata.
   const selectors=[
     "main a[href]","main [role='row']","main [data-testid*='project']",
     "main h1","main h2","nav a[href]","aside a[href]",
     "nav button","aside button","main button"
   ];
   const seen=new Set(), nodes=[];
   for(const sel of selectors){
     let elements=[];
     try{elements=document.querySelectorAll(sel);}catch{continue;}
     for(const el of elements){
       if(el.closest("#cwm-app")||seen.has(el))continue;
       seen.add(el);nodes.push(summary(el));
       if(nodes.length>=600)break;
     }
     if(nodes.length>=600)break;
   }
   return {path:mask(location.pathname),kind:projectsPage()?"projects-or-project":"other",
      createdAt:new Date().toISOString(),nodeCount:nodes.length,nodes};
 }
 function persist(){
   clearTimeout(saveTimer);
   saveTimer=setTimeout(()=>{
     chrome.storage.local.set({[KEY]:{
       selector:data.selector.slice(0,1000),code:data.code.slice(0,16000),
       css:data.css.slice(0,10000),logs:data.logs.slice(-MAX_LOGS),
       output:data.output.slice(0,80000)
     }}).catch(console.warn);
   },180);
 }
 const loaded=chrome.storage.local.get(KEY).then(r=>{
   const saved=r[KEY];
   if(saved&&typeof saved==="object"){
     for(const k of ["selector","code","css","output"])
       if(typeof saved[k]==="string")data[k]=saved[k];
     if(Array.isArray(saved.logs))data.logs=saved.logs.slice(-MAX_LOGS);
   }
 }).catch(console.warn);
 function log(kind,details){
   const item={at:new Date().toISOString().slice(11,19),kind:String(kind).slice(0,50),
     details:mask(typeof details==="string"?details:JSON.stringify(details??{})).slice(0,2000)};
   data.logs.push(item);
   if(data.logs.length>MAX_LOGS)data.logs.shift();
   persist();
   const output=document.querySelector("#cwm-lab-log");
   if(output)output.textContent=logText();
 }
 function logText(){
   return data.logs.map(x=>"["+x.at+"] "+x.kind+" "+x.details).join("\n")||
     "Nessun evento registrato. Avvia la scansione Progetti o una prova qui.";
 }
 function setResult(title,value){
   data.output=title+"\n"+(typeof value==="string"?value:JSON.stringify(value,null,2));
   const pre=$("#cwm-lab-output");if(pre)pre.textContent=data.output;
   log("test",title);
 }
 function selectorProbe(selector){
   if(!selector||selector.length>1000)throw Error("Selettore vuoto o troppo lungo");
   const all=[...document.querySelectorAll(selector)].filter(el=>!el.closest("#cwm-app"));
   return {selector,total:all.length,mostrati:Math.min(40,all.length),
     matches:all.slice(0,40).map(summary)};
 }
 function restoreCSS(){
   cssNode?.remove();cssNode=null;
   const el=document.getElementById("cwm-lab-live-css");
   el?.remove();log("CSS","Stile di prova disattivato");
 }
 function applyCSS(source){
   if(source.length>10000)throw Error("CSS troppo lungo");
   restoreCSS();
   cssNode=document.createElement("style");
   cssNode.id="cwm-lab-live-css";cssNode.textContent=source;
   document.head.append(cssNode);
   log("CSS","Stile di prova applicato. Per annullare: Ripristina CSS o ricarica la pagina.");
 }
 function isolatedRun(code){
   if(active)return Promise.reject(Error("È già in esecuzione una prova"));
   if(!code.trim()||code.length>16000)return Promise.reject(Error("Codice vuoto o troppo lungo"));
   active=true;
   const id=crypto.randomUUID(),nonce=crypto.randomUUID();
   const frame=document.createElement("iframe");
   frame.setAttribute("sandbox","allow-scripts");
   frame.setAttribute("aria-hidden","true");
   frame.style.display="none";
   frame.src=chrome.runtime.getURL("sandbox.html");
   document.body.append(frame);activeFrame=frame;
   return new Promise((resolve,reject)=>{
     let ended=false;
     const stop=(err,result)=>{
       if(ended)return;
       ended=true;window.removeEventListener("message",receive);
       clearTimeout(timer);frame.remove();if(activeFrame===frame)activeFrame=null;
       active=false;
       if(err)reject(err);else resolve(result);
     };
     const timer=setTimeout(()=>stop(Error("Timeout sandbox (4 secondi). Prova un codice più breve.")),4000);
     function receive(event){
       const m=event.data;
       if(event.source!==frame.contentWindow||!m||m.type!=="CWM_LAB_RESULT"||
          m.id!==id||m.nonce!==nonce)return;
       if(!m.ok)stop(Error(m.error||"Errore JavaScript"));
       else stop(null,{result:m.result,logs:m.logs||[]});
     }
     window.addEventListener("message",receive);
     frame.addEventListener("load",()=>{
       if(ended)return;
       frame.contentWindow.postMessage({type:"CWM_LAB_RUN",id,nonce,code,snapshot:snapshot()},"*");
     },{once:true});
     frame.addEventListener("error",()=>stop(Error("Impossibile aprire il runner isolato.")),{once:true});
   });
 }
 async function copy(text,description){
   try{await navigator.clipboard.writeText(text);log("copy",description);}
   catch{
     const field=make("textarea");
     field.value=text;document.body.append(field);field.select();
     try{document.execCommand("copy");log("copy",description);}
     finally{field.remove();}
   }
 }
 function button(label,fn,primary=false){
   const b=make("button",primary?"cwm-primary":"cwm-outline",label);b.type="button";b.addEventListener("click",fn);
   return b;
 }
 function field(labelText,defaultText,multiline=false){
   const wrap=make("label","cwm-lab-field");
   wrap.append(make("span","",labelText));
   const el=make(multiline?"textarea":"input","cwm-lab-editor");
   if(!multiline)el.type="text";
   el.value=defaultText;el.spellcheck=false;
   wrap.append(el);return {wrap,el};
 }
 async function render(stage){
   await loaded;
   if(!stage?.isConnected)return;
   stage.replaceChildren();
   stage.append(make("div","cwm-kicker","STRUMENTI DI SVILUPPO"));
   stage.append(make("h1","","Debug Lab"));
   stage.append(make("p","cwm-subtitle",
     "Prova selettori sul DOM reale. Gli script JS lavorano su uno snapshot isolato; non modificano ChatGPT o i suoi messaggi. Salva il codice una volta e riutilizzalo senza aggiornare l'estensione."));
   const status=make("div","cwm-warning",
     "Modalità debug locale. I risultati possono contenere nomi dei Progetti; controllali prima di condividerli. Lo script JavaScript non accede alla pagina reale.");
   stage.append(status);
   const selectorBox=make("section","cwm-lab-panel");
   selectorBox.append(make("h2","","1. Selettori live (DOM reale)"));
   selectorBox.append(make("p","cwm-help-tip",
     "Dopo una prova puoi salvare il selettore nello scanner. Non modifica il codice dell'estensione: vale dalla prossima scansione."));
   const sel=field("Selettore CSS da provare",data.selector,false);
   const actions=make("div","cwm-toolbar");
   actions.append(button("⌕ Esegui selettore",()=>{
     data.selector=sel.el.value;persist();
     try{setResult("SELETTORE LIVE",selectorProbe(data.selector));}
     catch(e){setResult("ERRORE SELETTORE",String(e.message||e));}
   },true));
   actions.append(button("Copia selettore",()=>copy(sel.el.value,"Selettore CSS")));
   actions.append(button("Usa nello scanner",async ()=>{
     const selected=sel.el.value.trim();
     if(!selected||selected.length>500){setResult("SELETTORE SCANNER","Il selettore deve contenere da 1 a 500 caratteri.");return;}
     try{
       // CSS validity is checked against the live DOM, but matching rows can be loaded later.
       document.querySelectorAll(selected);
       await chrome.storage.local.set({"cwm-project-row-selector":selected});
       data.selector=selected;persist();log("scanner-selector",{selector:selected,status:"enabled"});
       setResult("SELETTORE SCANNER","Salvato. Il prossimo Scansiona progetti userà questo selettore, senza aggiornare l'estensione.");
     }catch(e){setResult("ERRORE SELETTORE",String(e.message||e));}
   }));
   actions.append(button("Disattiva override",async ()=>{
     await chrome.storage.local.remove("cwm-project-row-selector");
     log("scanner-selector",{status:"disabled"});
     setResult("SELETTORE SCANNER","Override disattivato. Lo scanner userà nuovamente i selettori integrati.");
   }));
   selectorBox.append(sel.wrap,actions);stage.append(selectorBox);
   const codeBox=make("section","cwm-lab-panel");
   codeBox.append(make("h2","","2. Script JavaScript su snapshot isolato"));
   const js=field("Codice (usa snapshot.nodes, snapshot.path e log())",data.code,true);
   js.el.rows=10;
   js.el.addEventListener("input",()=>{data.code=js.el.value;persist()});
   const jbtns=make("div","cwm-toolbar");
   jbtns.append(button("▶ Esegui JavaScript",async ()=>{
     data.code=js.el.value;persist();
     try{
       setResult("SCRIPT JS",await isolatedRun(data.code));
     }catch(e){setResult("ERRORE SCRIPT",String(e.message||e));}
   },true));
   jbtns.append(button("Copia codice",()=>copy(js.el.value,"Codice JavaScript")));
   codeBox.append(js.wrap,jbtns);stage.append(codeBox);
   const cssBox=make("section","cwm-lab-panel");
   cssBox.append(make("h2","","3. CSS temporaneo sulla pagina"));
   cssBox.append(make("p","cwm-help-tip","Modifica l'aspetto in tempo reale. Non viene salvato come stile definitivo: ripristina con il pulsante o ricarica ChatGPT."));
   const css=field("CSS da provare",data.css,true);css.el.rows=4;
   css.el.addEventListener("input",()=>{data.css=css.el.value;persist()});
   const cssButtons=make("div","cwm-toolbar");
   cssButtons.append(button("Applica CSS",()=>{
     data.css=css.el.value;persist();
     try{applyCSS(data.css);setResult("CSS APPLICATO","Ricarica ChatGPT o usa Ripristina CSS per annullare.");}
     catch(e){setResult("ERRORE CSS",String(e.message||e));}
   }));
   cssButtons.append(button("Ripristina CSS",()=>{restoreCSS();setResult("CSS RIPRISTINATO","Nessuno stile di prova attivo.");}));
   cssBox.append(css.wrap,cssButtons);stage.append(cssBox);
   const resultBox=make("section","cwm-lab-panel");
   resultBox.append(make("h2","","Risultato dell'ultima prova"));
   const pre=make("pre","cwm-lab-result",data.output);pre.id="cwm-lab-output";
   resultBox.append(pre,button("Copia risultato",()=>copy(pre.textContent,"Risultato debug")));
   stage.append(resultBox);
   const logs=make("section","cwm-lab-panel");
   logs.append(make("h2","","Registro delle scansioni e delle prove"));
   const logPre=make("pre","cwm-lab-result",logText());logPre.id="cwm-lab-log";
   const logActions=make("div","cwm-toolbar");
   logActions.append(button("Copia debug completo",()=>copy(logText(),"Registro debug")));
   logActions.append(button("Pulisci registro",()=>{data.logs=[];persist();logPre.textContent=logText();}));
   logs.append(logPre,logActions);stage.append(logs);
 }
 window.CWMDebugLab={render,log,snapshot,selectorProbe,logText,restoreCSS,isolatedRun};
})();