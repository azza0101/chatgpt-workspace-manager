/* CWM v0.3 - DOM-only progressive scan of ChatGPT's native sidebar.
 * Does not use private endpoints, fetch or read message content.
 * Bounded work, cancellable, and reports uncertain associations.
 */
(() => {
  "use strict";
  const isAborted = signal => { if (signal?.aborted) throw new DOMException("Scansione interrotta", "AbortError"); };
  const pause = (ms,signal) => new Promise((resolve,reject)=>{
    if(signal?.aborted)return reject(new DOMException("Interrotto","AbortError"));
    const timer=setTimeout(()=>{signal?.removeEventListener("abort",stop);resolve();},ms);
    function stop(){clearTimeout(timer);reject(new DOMException("Interrotto","AbortError"));}
    signal?.addEventListener("abort",stop,{once:true});
  });
  const ignore = el => !el || el.closest?.("#cwm-app");
  const clean = value => String(value||"").replace(/\s+/g," ").trim();
  const isProjectPath = path => /\/g\/g-p-[^/]+|\/(?:project|projects)\/[^/]+/i.test(path);
  const chatUrl = href => {
    try {
      const u=new URL(href,location.origin);
      if(!["chatgpt.com","chat.openai.com"].includes(u.hostname))return null;
      if(!/^\/c\/[^/?#]+/.test(u.pathname) && !/^\/g\/g-p-[^/]+\/c\/[^/?#]+/.test(u.pathname))return null;
      return u.origin+u.pathname;
    }catch{return null;}
  };
  const projectUrl = href => {
    try{
      const u=new URL(href,location.origin);
      if(!["chatgpt.com","chat.openai.com"].includes(u.hostname)||!isProjectPath(u.pathname))return null;
      return u.origin+u.pathname.replace(/\/c\/.*$/,"");
    }catch{return null;}
  };
  const getNativeScopes = () => [...document.querySelectorAll('nav,aside,[data-testid*="sidebar"],[id*="sidebar"]')]
    .filter(el=>!ignore(el) && el.getClientRects().length && el.querySelector('a[href*="/c/"],a[href*="g-p-"],button[aria-expanded]'))
    .sort((a,b)=>a.querySelectorAll('a[href*="/c/"]').length-b.querySelectorAll('a[href*="/c/"]').length);
  function sidebar(){
    const scopes=getNativeScopes();
    return scopes[scopes.length-1] || document.querySelector('nav:not(#cwm-app nav)') || document.body;
  }
  function scrollingElement(el){
    let node=el;
    while(node && node!==document.body){
      const style=getComputedStyle(node);
      if(/auto|scroll/.test(style.overflowY) && node.scrollHeight > node.clientHeight+25)return node;
      node=node.parentElement;
    }
    return el;
  }
  function collectLinks(scope,found,context=null){
    for(const a of scope.querySelectorAll('a[href*="/c/"]')){
      if(ignore(a))continue;
      const url=chatUrl(a.href);if(!url)continue;
      const label=clean(a.getAttribute("aria-label")||a.textContent||a.title);
      if(!label||label.length>400)continue;
      const prev=found.get(url);
      const project=context?.name ? {projectName:context.name,projectKey:context.key,confidence:"scanned-project"} : inferProject(a);
      if(!prev){
        found.set(url,{url,title:label.slice(0,350),projectName:project?.projectName||null,projectKey:project?.projectKey||null,confidence:project?.confidence||"unsorted"});
      }else if(!prev.projectName && project?.projectName) {
        prev.projectName=project.projectName;prev.projectKey=project.projectKey;prev.confidence=project.confidence;
      }
    }
  }
  function inferProject(a){
    // Only assign when explicit project metadata exists in the chat link's container.
    const container=a.closest('[data-project-id],[data-testid*="project-chat"],[data-project-name]');
    if(container && !ignore(container)){
      const key=container.getAttribute("data-project-id");
      const name=clean(container.getAttribute("data-project-name")||container.getAttribute("aria-label"));
      if(name && name.length<120)return {projectName:name,projectKey:key||name,confidence:"metadata"};
    }
    return null;
  }
  function projectControls(scope){
    const options=[],keys=new Set();
    // Project links and expandable controls often differ across ChatGPT UI versions.
    const projectHeadings=[...scope.querySelectorAll('button, [role="button"], a[href]')].filter(el=>{
      if(ignore(el))return false;
      const tid=(el.getAttribute("data-testid")||"").toLowerCase();
      const aria=(el.getAttribute("aria-label")||"").toLowerCase();
      const href=el.getAttribute("href")||"";
      const explicit=tid.includes("project")||isProjectPath(href);
      if(explicit)return true;
      // Expandable sections inside the Projects region, not generic menus.
      if(el.getAttribute("aria-expanded")===null)return false;
      let p=el.parentElement;
      for(let i=0;i<4&&p;i++,p=p.parentElement){
        if(/(?:^|\b)(projects|progetti)(?:\b|$)/i.test((p.getAttribute("aria-label")||"")+" "+(p.getAttribute("data-testid")||"")))
          return true;
      }
      return false;
    });
    for(const el of projectHeadings){
      if(el.querySelector('a[href*="/c/"]'))continue;
      const name=clean(el.getAttribute("aria-label")||el.getAttribute("title")||el.textContent).replace(/^(?:open|apri|expand|espandi)\s+/i,"");
      if(!name||name.length>90||/^(projects|progetti|more|altro|nuovo progetto|new project)$/i.test(name))continue;
      const href=el.getAttribute("href")||"";
      const key=projectUrl(href)||el.getAttribute("data-project-id")||name.toLowerCase();
      if(keys.has(key))continue;keys.add(key);
      options.push({element:el,name,key,url:projectUrl(href)});
    }
    return options.slice(0,150);
  }
  function moreButtons(scope){
    return [...scope.querySelectorAll('button,[role="button"]')].filter(el=>{
      if(ignore(el))return false;
      const label=clean(el.getAttribute("aria-label")||el.textContent);
      return /^(?:show|load|view)\s+more\b|^(?:mostra|carica|vedi)\s+(?:altro|altri|altre)\b/i.test(label);
    });
  }
  async function walkScroller(scroller,scope,found,{signal,onProgress,context,maxSteps=65}){
    const start=scroller.scrollTop||0;let stable=0,lastHeight=-1,lastTop=-1,steps=0;
    try{
      scroller.scrollTop=0;
      await pause(170,signal);
      while(steps<maxSteps){
        isAborted(signal);
        collectLinks(scope,found,context);
        const before=found.size;
        for(const more of moreButtons(scope).slice(0,4)){
          if(more.getClientRects().length && !more.disabled){
            more.click();
            await pause(250,signal);
            collectLinks(scope,found,context);
          }
        }
        const height=scroller.scrollHeight, top=scroller.scrollTop;
        if(height===lastHeight&&top===lastTop&&before===found.size)stable++;
        else stable=0;
        if(stable>=4)break;
        lastHeight=height;lastTop=top;steps++;
        onProgress?.({phase:context?"project":"sidebar",current:context?.name||"Cronologia",chats:found.size,steps});
        scroller.scrollTop=top+Math.max(140,Math.round(scroller.clientHeight*.73));
        await pause(180,signal);
        if(scroller.scrollTop===top && steps>3)stable+=2;
      }
      collectLinks(scope,found,context);
      return steps>=maxSteps;
    }finally{if(scroller?.isConnected)scroller.scrollTop=start;}
  }
  async function scan({signal,onProgress}={}){
    const found=new Map(), projects=new Map(), warnings=[];
    const scope=sidebar();
    if(scope===document.body)warnings.push("Sidebar nativa non individuata: aprila prima di avviare la scansione.");
    const scroll=scrollingElement(scope);
    let limited=false,iterations=0;
    collectLinks(scope,found);
    const candidates=projectControls(scope);
    // First scroll discovers lazily-loaded sidebar project labels.
    limited=await walkScroller(scroll,scope,found,{signal,onProgress,maxSteps:75})||limited;
    const controls=[...candidates,...projectControls(scope)].filter((v,i,a)=>a.findIndex(x=>x.key===v.key)===i).slice(0,100);
    for(const c of controls)projects.set(c.key,{key:c.key,name:c.name,url:c.url||null});
    onProgress?.({phase:"projects-found",current:"Progetti rilevati: "+controls.length,chats:found.size,projects:controls.length});
    for(let index=0;index<controls.length;index++){
      isAborted(signal);
      const c=controls[index];
      // Re-find stale native control after rerender.
      const el=c.element.isConnected ? c.element : projectControls(scope).find(p=>p.key===c.key)?.element;
      if(!el)continue;
      const wasExpanded=el.getAttribute("aria-expanded")==="true";
      try {
        // If there is an accordion, collapse before expanding to measure new links.
        if(wasExpanded && el.getAttribute("aria-expanded")!==null){
          el.click();await pause(160,signal);
        }
        const before=new Set([...found.keys()]);
        const beforeDom=new Set([...scope.querySelectorAll('a[href*="/c/"]')].map(a=>chatUrl(a.href)).filter(Boolean));
        if(el.getAttribute("aria-expanded")!==null){
          el.click();await pause(200,signal);
        }else if(el.tagName==="A" && projectUrl(el.href)) {
          // Do not navigate: project navigation may reload and break the scanner.
          // The fallback (official export) covers projects that cannot be expanded.
          warnings.push("Il progetto «"+c.name+"» è un link di navigazione e non è espandibile in sicurezza.");
          continue;
        }else continue;
        const projectScope=el.closest('[data-testid*="project"],[data-project-id]')||el.parentElement?.parentElement||scope;
        const countBefore=found.size;
        // Only claim newly revealed links or links explicitly contained in the project element's subtree.
        const projectFound=new Map();
        const scanScope=projectScope.querySelector('a[href*="/c/"]')?projectScope:scope;
        limited=await walkScroller(scroll,scanScope,projectFound,{
          signal,onProgress:p=>onProgress?.({...p,current:c.name,projectsDone:index+1,projects:controls.length}),context:{name:c.name,key:c.key},maxSteps:55
        })||limited;
        for(const [url,entry] of projectFound) {
          if(scanScope===scope && beforeDom.has(url))continue;
          const existing=found.get(url);
          if(!existing||!existing.projectName) found.set(url,entry);
        }
        collectLinks(scope,found);
        if(projectFound.size||found.size>countBefore)projects.set(c.key,{key:c.key,name:c.name});
        iterations++;
        onProgress?.({phase:"project-done",current:c.name,chats:found.size,projectsDone:index+1,projects:controls.length});
        if(!wasExpanded && el.isConnected && el.getAttribute("aria-expanded")==="true") {
          el.click();await pause(90,signal);
        }
        if(wasExpanded && el.isConnected && el.getAttribute("aria-expanded")==="false"){
          el.click();await pause(90,signal);
        }
      }catch(e){if(e.name==="AbortError")throw e;warnings.push("Impossibile scorrere completamente: "+c.name);}
    }
    for(const chat of found.values()){
      if(chat.projectName&&!projects.has(chat.projectKey)){
        projects.set(chat.projectKey,{key:chat.projectKey,name:chat.projectName});
      }
    }
    if(![...found.values()].some(c=>c.projectName))warnings.push("Associazione progetto-chat non verificata per tutte le chat. Quelle senza associazione saranno importate in Inbox.");
    if(limited)warnings.push("Almeno una sezione ha raggiunto il limite di scorrimento: l'elenco potrebbe essere incompleto.");
    return {chats:[...found.values()],projects:[...projects.values()],warnings,limited,scannedProjects:iterations};
  }
  window.CWMScanner={scan};
})();