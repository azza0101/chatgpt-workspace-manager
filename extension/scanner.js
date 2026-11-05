/* CWM v0.3 - DOM-only progressive scan of ChatGPT's native sidebar.
 * Does not use private endpoints, fetch or read message content.
 * Bounded work, cancellable, and reports uncertain associations.
 */
(() => {
  "use strict";
  // window.name persists across same-site navigations, including SPA route
  // transitions which remove the #cwm-scan marker.
  if(location.hash.includes("cwm-scan"))window.name="cwm-scanner-worker";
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

  // Directory scan (ChatGPT's separate "Progetti" page). The legacy v0.3
  // scanner only visited the sidebar and missed these entries entirely.
  function directoryMain(){
    const options=[...document.querySelectorAll('main,[role="main"]')].filter(el=>!ignore(el));
    return options.sort((a,b)=>b.querySelectorAll('a, [role="row"],tr').length-a.querySelectorAll('a, [role="row"],tr').length)[0]||document.body;
  }
  function exactProjectUrl(href){
    try{
      const u=new URL(href,location.origin);
      if(!["chatgpt.com","chat.openai.com"].includes(u.hostname))return null;
      const p=u.pathname;
      if(/^\/g\/g-p-[^/]+(?:\/project)?\/?$/.test(p)||/^\/(?:projects?|project)\/[^/?#]+\/?$/.test(p))return u.origin+p.replace(/\/$/,"");
      return null;
    }catch{return null;}
  }
  function hasDirectoryHeading(){
    // The canonical route is sufficient even while React is still hydrating.
    const knownPath=/^\/projects\/?$/i.test(location.pathname);
    if(knownPath)return true;
    const main=directoryMain();
    const headings=[...main.querySelectorAll('h1,h2,[role="heading"]')]
      .filter(el=>!ignore(el)).map(el=>clean(el.textContent));
    const title=headings.some(label=>/^(?:progetti|projects)$/i.test(label));
    const headers=[...main.querySelectorAll("th,[role=columnheader],span,div")].some(el=>
      !ignore(el) && el.children.length===0 && /^(?:nome|name)$/i.test(clean(el.textContent)));
    const rows=[...main.querySelectorAll('a[href*="g-p-"],[role="row"],tr')].filter(el=>!ignore(el));
    return (title && (knownPath||headers||rows.length>0)) || (knownPath && headers && rows.length>0);
  }
  function findDirectoryNavigation(){
    if(hasDirectoryHeading())return {alreadyHere:true,url:location.href.split("#")[0]};
    const matches=[];
    const selectors='a[href],button,[role="link"],[role="button"],[data-testid]';
    for(const el of document.querySelectorAll(selectors)){
      if(ignore(el))continue;
      if(el.closest('main') && !el.closest("nav,aside"))continue;
      const raw=clean(el.getAttribute("aria-label")||el.getAttribute("title")||
        ((el.children.length<4)?el.textContent:""));
      const tid=clean(el.getAttribute("data-testid")).toLowerCase();
      const label=/^(?:progetti|projects|tutti i progetti|all projects|visualizza progetti|view projects)(?:\s*\(?\d+\)?)?$/i.test(raw);
      const test=/(?:^|[-_])projects?[-_](?:nav|link|button|list)|(?:nav|sidebar)[-_]projects?/.test(tid);
      if(!label&&!test)continue;
      const href=el.getAttribute("href");
      let url=null;
      try{
        if(href){
          const u=new URL(href,location.origin);
          if(!["chatgpt.com","chat.openai.com"].includes(u.hostname)||u.protocol!=="https:")continue;
          if(/^\/c\/|\/g\/g-p-/.test(u.pathname))continue;
          url=u.origin+u.pathname;
        }
      }catch{continue;}
      const score=(el.matches("a[href]")?8:0)+(url?6:0)+(el.closest("nav,aside")?5:0)+(label?3:0)+(el.getClientRects().length?2:0);
      matches.push({el,url,score});
    }
    matches.sort((a,b)=>b.score-a.score);
    const best=matches[0];
    return best?{element:best.el,url:best.url}:null;
  }
  const openedMenus=new WeakSet();
  function maybeOpenNavigationMenu(){
    const choices=[...document.querySelectorAll('nav button,aside button,header button,[data-testid*="sidebar"] button,[role="toolbar"] button')]
      .filter(el=>!ignore(el)&&!openedMenus.has(el));
    let best=null,bestScore=-1;
    for(const el of choices){
      if(!el.getClientRects().length)continue;
      const r=el.getBoundingClientRect();
      if(r.left>Math.max(360,innerWidth*.25))continue;
      const label=clean(el.getAttribute("aria-label")||el.getAttribute("title")||el.textContent);
      const name=clean(el.getAttribute("data-testid")||"");
      const likely=/^(?:more|altro|more options|altre opzioni|menu|navigation menu|sidebar menu|mostra altro|organizza sidebar|…|⋯|\.{3})$/i.test(label)||
        /(?:overflow|more-menu|sidebar-menu|nav-menu|navigation-menu)/i.test(name);
      if(!likely)continue;
      const score=(el.closest("nav,aside")?5:0)+(r.top<220?3:0)+(/more|altro|menu/i.test(label)?2:0);
      if(score>bestScore){bestScore=score;best=el;}
    }
    if(!best)return null;
    openedMenus.add(best);
    setTimeout(()=>{try{best.click();}catch(e){console.warn("[CWM] Menu did not open",e);}},60);
    return {clicked:false,openedMenu:true,reason:"Menu di navigazione espanso: cerco Progetti."};
  }
  function openDirectoryFromChatGPT(){
    const match=findDirectoryNavigation();
    if(match?.alreadyHere)return {clicked:true,alreadyHere:true,url:match.url};
    if(!match?.element)return maybeOpenNavigationMenu()||
      {clicked:false,reason:"Voce Progetti non individuata neanche nei menu di navigazione."};
    const el=match.element;
    setTimeout(()=>{try{el.click();}catch(e){console.warn("[CWM] Unable to click Projects",e);}},60);
    return {clicked:true,url:match.url||null};
  }
  function directoryUrl(){
    if(hasDirectoryHeading())return location.origin+location.pathname;
    return findDirectoryNavigation()?.url||null;
  }
  function labelProject(el){
    const title=el.querySelector?.('h2,h3,[role="cell"]:first-child,td:first-child,[data-testid*="name"]');
    let value=clean(title?.textContent||el.getAttribute?.("aria-label")||el.textContent);
    value=value.replace(/^(?:📁|📂|🔒|🗂️)\s*/gu,"");
    value=value.replace(/\s+(?:\d+\s*(?:g|s|m|h)|\d+\s*(?:days?|mins?|hours?))\s*(?:⋯|…)?$/i,"");
    return value.slice(0,125);
  }
  function isTimeLabel(value){
    return /^(?:\d+\s*(?:g|s|m|h|d|giorni?|settimane?|months?|days?|mins?|minutes?|hours?|weeks?|mesi?))$/i.test(clean(value));
  }
  function validProjectName(value){
    const name=clean(value);
    return name.length>=2&&name.length<=125&&!isTimeLabel(name)&&
      !/^(?:progetti|projects|nome|name|aggiornato|updated|chat bloccate|locked chats|cerca progetti|search projects|crea|create|nuovo progetto|new project|altro|more|pinned|fissati|preferiti|sort|ordina|\.{3}|…|⋯)$/i.test(name);
  }
  function projectLeaf(main,name){
    const leaves=[...main.querySelectorAll("span,p,h2,h3,div,a,strong")];
    for(const leaf of leaves){
      if(ignore(leaf)||leaf.children?.length||clean(leaf.textContent)!==name)continue;
      if(leaf.closest?.('[role="menu"],header'))continue;
      if(!leaf.getClientRects?.().length)continue;
      return leaf;
    }
    return null;
  }
  function projectRowAncestor(leaf,main){
    let chosen=null, p=leaf?.parentElement;
    const leafRect=leaf?.getBoundingClientRect?.();
    for(let i=0;p&&p!==main&&i<8;i++,p=p.parentElement){
      const r=p.getBoundingClientRect?.();
      if(!r||r.width<260||r.height<31||r.height>112)continue;
      const folderIcon=Boolean(p.querySelector?.("svg,[data-icon*='folder'],[data-testid*='folder-icon']"));
      if(!folderIcon)continue;
      // The updated-at values are on the right side of the same row.
      // Only the left 70% can contain a project title.
      if(leafRect && leafRect.left>r.left+r.width*.70)continue;
      chosen=p;
      if(p.matches?.('a[href],[role="row"],[role="link"],[tabindex="0"],tr')||
          getComputedStyle(p).cursor==="pointer"||Boolean(p.onclick))break;
    }
    return chosen;
  }
  function directoryVisualRows(main){
    const items=[],seen=new Set();
    for(const leaf of main.querySelectorAll("span,p,div,a,strong,h2,h3")){
      if(ignore(leaf)||leaf.children?.length||leaf.closest?.('[role="menu"],header'))continue;
      const name=clean(leaf.textContent);
      if(!validProjectName(name)||seen.has(name.toLocaleLowerCase("it")))continue;
      const rect=leaf.getBoundingClientRect?.();
      if(!rect?.width||!rect?.height||rect.height>52)continue;
      const row=projectRowAncestor(leaf,main);
      if(!row)continue;
      const a=row.querySelector?.("a[href]"),url=a?exactProjectUrl(a.href):null;
      items.push({name,key:url||"unresolved:"+name.toLocaleLowerCase("it"),
        url,source:"visual-row",confidence:url?"project-link":"directory-row"});
      seen.add(name.toLocaleLowerCase("it"));
    }
    return items;
  }
  function directoryEntries(container){
    const found=new Map();
    const main=container||directoryMain();
    const add=(name,url,source)=>{
      name=clean(name);
      if(!validProjectName(name))return;
      const key=url||"unresolved:"+name.toLocaleLowerCase("it");
      const existing=found.get(key);
      if(!existing||(!existing.url&&url))found.set(key,{name,key,url:url||null,source,confidence:url?"project-link":"directory-row"});
    };
    for(const a of main.querySelectorAll("a[href]")){
      if(ignore(a))continue;
      const url=exactProjectUrl(a.href);
      if(!url)continue;
      const n=labelProject(a);
      if(n)add(n,url,"link");
    }
    for(const row of main.querySelectorAll('tr,[role="row"],[data-testid*="project-row"],[data-testid*="project-item"]')){
      if(ignore(row))continue;
      const anchor=row.querySelector("a[href]");
      const url=anchor?exactProjectUrl(anchor.href):null;
      const n=labelProject(row);
      if(n)add(n,url,"row");
    }
    // A newer ChatGPT layout renders project items as nested clickable divs.
    // Only count these when a project directory heading is present.
    const nativeHeading=[...main.querySelectorAll('h1,h2,[role="heading"]')]
      .some(el=>!ignore(el)&&/^(?:progetti|projects)$/i.test(clean(el.textContent)));
    if(nativeHeading){
      for(const el of main.querySelectorAll('button,[role="button"]')){
        if(ignore(el)||el.closest("tr,[role=row]"))continue;
        if(el.querySelector('input,[role=searchbox]'))continue;
        const text=labelProject(el);
        const href=el.getAttribute("href")||el.querySelector("a[href]")?.href;
        const url=href?exactProjectUrl(href):null;
        const isItem=Boolean(url)||/project-(?:row|item)|project-card/i.test(el.getAttribute("data-testid")||"");
        if(isItem)add(text,url,"button");
      }
    }
    for(const row of directoryVisualRows(main))add(row.name,row.url,row.source);
    // Dedup by project name: a row and its child anchor represent one item.
    const byName=new Map();
    for(const item of found.values()){
      const id=item.name.toLocaleLowerCase("it");
      const prior=byName.get(id);
      if(!prior||(!prior.url&&item.url))byName.set(id,item);
    }
    return [...byName.values()];
  }
  function customProjectEntries(main,selector){
    if(!selector||typeof selector!=="string"||selector.length>500)return [];
    let matches;
    try{matches=[...main.querySelectorAll(selector)].slice(0,500);}
    catch{return [];}
    const result=[];
    for(const el of matches){
      if(ignore(el))continue;
      const name=labelProject(el);
      if(!validProjectName(name))continue;
      const a=el.matches?.("a[href]")?el:el.querySelector?.("a[href]");
      const url=a?exactProjectUrl(a.href):null;
      result.push({name,key:url||"unresolved:"+name.toLocaleLowerCase("it"),
        url,source:"custom-selector",confidence:url?"project-link":"directory-row"});
    }
    return result;
  }
  async function scanProjectDirectory({signal,onProgress}={}){
    let main=directoryMain();
    const listPage=hasDirectoryHeading();
    if(!listPage) return {projects:[],warnings:["Questa pagina non contiene l'elenco Progetti: "+location.pathname],verified:false};
    let customSelector="";
    try{
      const stored=await chrome.storage.local.get("cwm-project-row-selector");
      if(typeof stored["cwm-project-row-selector"]==="string")customSelector=stored["cwm-project-row-selector"].slice(0,500);
    }catch{/* Optional feature */}
    // Wait for the native app to populate rows, not just for document.readyState.
    for(let attempt=0;attempt<28;attempt++){
      isAborted(signal);
      main=directoryMain();
      if(directoryEntries(main).length||customProjectEntries(main,customSelector).length)break;
      await pause(320,signal);
    }
    const found=new Map(),scrolls=[main,...main.querySelectorAll("*")].filter(el=>{
      if(el.scrollHeight<el.clientHeight+100||el.clientHeight<180)return false;
      const style=getComputedStyle(el);
      return /auto|scroll/.test(style.overflowY);
    }).sort((a,b)=>b.scrollHeight-a.scrollHeight).slice(0,3);
    const scroller=scrolls[0]||document.scrollingElement||main,original=scroller.scrollTop;
    let stable=0,steps=0,old=-1,limited=false;
    try{
      scroller.scrollTop=0;await pause(250,signal);
      while(steps<160){
        isAborted(signal);
        for(const x of [...directoryEntries(directoryMain()),...customProjectEntries(directoryMain(),customSelector)]){
          const prior=found.get(x.name.toLocaleLowerCase("it"));
          if(!prior||(!prior.url&&x.url))found.set(x.name.toLocaleLowerCase("it"),x);
        }
        onProgress?.({current:"Elenco Progetti",projects:found.size,steps,phase:"directory"});
        const n=found.size;
        scroller.scrollTop+=Math.max(180,Math.round(scroller.clientHeight*.7));
        await pause(140,signal);steps++;
        if(n===old&&scroller.scrollTop+scroller.clientHeight>=scroller.scrollHeight-3)stable++;
        else stable=0;
        if(stable>=4)break;
        old=n;
      }
      limited=steps>=160;
    }finally{if(scroller.isConnected)scroller.scrollTop=original;}
    const projects=[...found.values()];
    const withoutUrls=projects.filter(x=>!x.url).length;
    const warnings=[];
    if(withoutUrls)warnings.push(withoutUrls+" Progetti identificati senza URL apribile: servirà un controllo manuale.");
    if(limited)warnings.push("Limite di scorrimento elenco raggiunto.");
    if(!projects.length)warnings.push("Nessun Progetto riconosciuto nell'elenco (layout forse cambiato).");
    return {projects,warnings,limited,verified:true,
      customSelectorUsed:Boolean(customSelector),
      customSelectorMatches:customProjectEntries(directoryMain(),customSelector).length};
  }
  async function scanProjectPage({signal,project,onProgress}={}){
    if(!project||!project.name)throw Error("Progetto mancante");
    const expected=project.url?exactProjectUrl(project.url):null;
    const here=exactProjectUrl(location.href);
    const warnings=[];
    if(expected && here!==expected)warnings.push("La pagina ha reindirizzato altrove; associazione non confermata.");
    const main=directoryMain(),found=new Map();
    // Never assign random sidebar recents to a project. Only its main-content
    // chat list, or links whose URL explicitly contains the same project ID.
    const projectId=(expected||here||"").match(/g-p-[A-Za-z0-9_-]+/)?.[0]||null;
    const addMain=()=>{
      for(const a of main.querySelectorAll('a[href*="/c/"]')){
        if(ignore(a))continue;
        const url=chatUrl(a.href);
        if(!url)continue;
        const title=clean(a.getAttribute("aria-label")||a.textContent||a.title);
        if(!title||title.length>350)continue;
        found.set(url,{url,title,projectName:project.name,projectKey:project.key,confidence:"project-main"});
      }
      if(projectId)for(const a of document.querySelectorAll('a[href*="/c/"]')){
        if(ignore(a))continue;
        const url=chatUrl(a.href);
        if(!url||!url.includes("/"+projectId+"/"))continue;
        const title=clean(a.getAttribute("aria-label")||a.textContent);
        if(title&&title.length<=350)found.set(url,{url,title,projectName:project.name,projectKey:project.key,confidence:"project-url"});
      }
    };
    if(expected&&here!==expected)return {chats:[],warnings,limited:false};
    const scrolls=[main,...main.querySelectorAll("*")].filter(el=>{
      if(el.scrollHeight<el.clientHeight+100||el.clientHeight<160)return false;
      return /auto|scroll/.test(getComputedStyle(el).overflowY);
    }).sort((a,b)=>b.scrollHeight-a.scrollHeight);
    const scroll=scrolls[0]||document.scrollingElement||main,start=scroll.scrollTop;
    let steps=0,stable=0,last=0,limited=false;
    try{
      scroll.scrollTop=0;await pause(180,signal);
      while(steps<110){
        isAborted(signal);addMain();
        for(const b of moreButtons(main).slice(0,3)){
          if(b.getClientRects().length&&!b.disabled){b.click();await pause(180,signal);addMain();}
        }
        onProgress?.({phase:"project",current:project.name,chats:found.size,steps});
        const prev=scroll.scrollTop,was=found.size;
        scroll.scrollTop+=Math.max(160,Math.round(scroll.clientHeight*.7));
        await pause(160,signal);steps++;
        if(scroll.scrollTop===prev&&was===last)stable++;else stable=0;
        if(stable>=4)break;
        last=was;
      }
      limited=steps>=110;
      addMain();
    }finally{if(scroll.isConnected)scroll.scrollTop=start;}
    if(limited)warnings.push("Limite di scorrimento del Progetto raggiunto.");
    if(!found.size)warnings.push("Nessuna chat verificabile nella pagina Progetto; possibili chat caricate solo nella sidebar.");
    const diagnostics={
      path:location.pathname.replace(/g-p-[^/]+/g,"g-p-[id]"),
      chatLinkElements:main.querySelectorAll('a[href*="/c/"]').length,
      anchorElements:main.querySelectorAll("a[href]").length,
      potentialRows:main.querySelectorAll('[role="presentation"],[data-testid*="chat"]').length,
      acceptedChats:found.size
    };
    return {chats:[...found.values()],warnings,limited,diagnostics};
  }

  // Some 2026 project directory layouts use clickable rows without an <a href>.
  // Resolve those one at a time by using their own native click handlers.
  function projectClickHandler(leaf,main){
    let node=leaf?.parentElement,fallback=null;
    for(let depth=0;node&&node!==main&&depth<10;depth++,node=node.parentElement){
      const r=node.getBoundingClientRect?.();
      if(!r||r.width<250||r.height<25||r.height>140)continue;
      if(typeof node.onclick==="function"){
        if(node.getAttribute?.("role")==="presentation")return node;
        fallback||=node;
      }
    }
    return fallback;
  }
  function openDirectoryEntry(name,strategy="handler"){
    if(typeof name!=="string"||!validProjectName(name))
      return {clicked:false,reason:"Nome Progetto non valido"};
    const main=directoryMain();
    let leaf=projectLeaf(main,name);
    let row=projectRowAncestor(leaf,main);
    if(!row){
      const candidates=[...main.querySelectorAll('tr,[role="row"],[role="link"],[data-testid*="project-row"],[data-testid*="project-item"],a[href]')];
      row=candidates.find(el=>validProjectName(labelProject(el))&&labelProject(el)===name)||null;
    }
    if(!leaf&&row){
      // Project names can also appear in a table cell instead of a span.
      leaf=row.querySelector?.('td:first-child,[role="cell"]:first-child,a[href],h2,h3')||row;
    }
    if(!leaf&&!row)return {clicked:false,reason:"Riga del Progetto non individuata"};
    // ChatGPT /projects attaches the actual onClick to a role=presentation
    // DIV several ancestors above the title SPAN (confirmed by DOM inspection).
    const handler=projectClickHandler(leaf,main);
    const clickable=strategy==="handler"?handler:
      strategy==="ancestor"?(row||handler||leaf):(leaf||handler||row);
    if(!clickable||typeof clickable.click!=="function")
      return {clicked:false,reason:strategy==="handler"?"Nessun onclick nella gerarchia":"Nessun elemento cliccabile",handlerFound:Boolean(handler)};
    // Microtasks are not delayed by background-tab setTimeout throttling.
    Promise.resolve().then(()=>{try{clickable.click();}catch(error){console.warn("[CWM] Native row click",error);}});
    return {clicked:true,via:strategy==="handler"?"react-row-handler":strategy==="ancestor"?"row-container":"project-title",
      tag:String(clickable.tagName||"").toLowerCase(),role:clickable.getAttribute?.("role")||null,
      handlerFound:Boolean(handler),rowFound:Boolean(row),
      hasHref:Boolean(clickable.getAttribute?.("href")||row?.querySelector?.("a[href]"))};
  }

  function inspectNavigation(){
    const mask=v=>String(v||"").replace(/g-p-[^/?#]+/g,"g-p-[id]").replace(/\/c\/[^/?#]+/g,"/c/[id]");
    const headings=[...document.querySelectorAll("h1,h2,[role=heading]")].filter(el=>!ignore(el)).slice(0,10)
      .map(el=>clean(el.textContent)).filter(x=>/^(?:progetti|projects|chatgpt)$/i.test(x));
    const menuButtons=[...document.querySelectorAll("nav button,aside button,header button,[role=toolbar] button")]
      .filter(el=>!ignore(el)).slice(0,100)
      .map(el=>({label:clean(el.getAttribute("aria-label")||el.getAttribute("title")||""),
        testid:clean(el.getAttribute("data-testid")||"")}))
      .filter(x=>/(?:more|altro|menu|sidebar|nav|project|progett)/i.test(x.label+" "+x.testid)).slice(0,25);
    const projectLinks=[...document.querySelectorAll("a[href]")].filter(el=>!ignore(el)).slice(0,500)
      .map(el=>{
        const t=clean(el.getAttribute("aria-label")||el.textContent);
        const h=mask(el.getAttribute("href"));
        return {label:/^(?:progetti|projects|tutti i progetti|all projects)$/i.test(t)?t:"",
          href:h};
      }).filter(x=>x.label||/\/projects?(?:\/|$)|\/g\/g-p-/.test(x.href)).slice(0,20);
    return {path:mask(location.pathname),headings,
      menuButtons,projectLinks,directoryConfirmed:hasDirectoryHeading()};
  }
  // Called from the extension's temporary scan tab. No private endpoint calls.
  chrome.runtime.onMessage.addListener((message,_sender,sendResponse)=>{
    if(message?.type==="CWM_SCAN_DIAGNOSTICS"){
      try{sendResponse({ok:true,result:inspectNavigation()});}
      catch(e){sendResponse({ok:false,error:String(e.message||e)});}
      return false;
    }
    if(message?.type==="CWM_SCAN_IS_DIRECTORY"){
      sendResponse({ok:true,result:{verified:hasDirectoryHeading(),pathname:location.pathname}});
      return false;
    }
    if(message?.type==="CWM_SCAN_FIND_DIRECTORY"){
      try{sendResponse({ok:true,result:openDirectoryFromChatGPT()});}
      catch(e){sendResponse({ok:false,error:String(e.message||e)});}
      return false;
    }
    if(message?.type==="CWM_SCAN_OPEN_DIRECTORY_ENTRY"){
      try{sendResponse({ok:true,result:openDirectoryEntry(message.name,message.strategy||"leaf")});}
      catch(e){sendResponse({ok:false,error:String(e.message||e)});}
      return false;
    }
    if(message?.type!=="CWM_SCAN_DIRECTORY_PAGE"&&message?.type!=="CWM_SCAN_PROJECT_PAGE")return false;
    (async()=>{
      const result=message.type==="CWM_SCAN_DIRECTORY_PAGE"?
        await scanProjectDirectory({}):
        await scanProjectPage({project:message.project});
      sendResponse({ok:true,result});
    })().catch(err=>sendResponse({ok:false,error:String(err.message||err)}));
    return true;
  });

  window.CWMScanner={scan,scanProjectDirectory,scanProjectPage,directoryUrl,openDirectoryEntry,openDirectoryFromChatGPT,hasDirectoryHeading,inspectNavigation};
})();