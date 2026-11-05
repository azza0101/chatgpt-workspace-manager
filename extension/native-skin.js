/* CWM Native Skin v0.5 — reversible skin around genuine ChatGPT. 
   Never moves React nodes or reads message contents. */
(() => {
  "use strict";
  const FLAG="data-cwm-native-chat";
  let active=false, last={shell:null,sidebar:null,main:null}, observer=null, scheduled=false;
  const app=()=>document.getElementById("cwm-app");
  const rectOf=el=>{try{return el.getBoundingClientRect()}catch{return {width:0,height:0,left:9999,top:0}}};
  function shell(){
    const own=app();
    const children=[...document.body.children].filter(x=>x!==own && !own?.contains(x));
    const ranked=children.map(node=>{
      const hasMain=!!node.querySelector?.('main,[role="main"]');
      const hasCompose=!!node.querySelector?.('#prompt-textarea,[data-testid*="composer"],textarea[placeholder]');
      return {node,score:(hasMain?10:0)+(hasCompose?6:0)+
        (node.id==="__next"||node.id==="root"?2:0)};
    }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score);
    return ranked[0]?.node||null;
  }
  function scoreNav(el){
    const own=app();
    if(!el || el===own || own?.contains(el) || el.querySelector?.('main,[role="main"]'))return -100;
    const r=rectOf(el);
    if(r.width<130||r.width>530||r.height<210||r.left>Math.max(530,innerWidth*.36))return -100;
    const name=(el.getAttribute?.("aria-label")||"")+" "+(el.id||"")+" "+(el.getAttribute?.("data-testid")||"");
    const links=el.querySelectorAll?.('a[href*="/c/"]')?.length||0;
    const projects=el.querySelectorAll?.('a[href*="g-p-"]')?.length||0;
    const nav=el.matches?.('aside,nav,[role="navigation"]')?5:0;
    const score=3 + nav + (/(?:side|history|nav)/i.test(name)?8:0) +
      Math.min(8,links*1.5)+Math.min(4,projects)+
      (r.height>innerHeight*.6?5:0)+(r.left<280?3:0) + Math.min(3,r.width/150);
    return score;
  }
  function sidebar(root){
    if(!root)return null;
    const candidates=new Set();
    for(const node of root.querySelectorAll('aside,nav,[role="navigation"],[data-testid*="sidebar"],[id*="sidebar"],[data-sidebar]'))
      candidates.add(node);
    const anchors=[...root.querySelectorAll('a,button,[role="button"]')].filter(el=>
      /^(?:new chat|nuova chat|chatgpt|projects|progetti|cerca chat|search chats)/i.test(
        (el.getAttribute("aria-label")||el.textContent||"").trim().slice(0,65)));
    for(const leaf of anchors.slice(0,30)){
      let p=leaf.parentElement;
      for(let n=0;n<7&&p&&p!==root;n++,p=p.parentElement){
        if(scoreNav(p)>0)candidates.add(p);
      }
    }
    let best=null,score=-100;
    for(const el of candidates){
      const s=scoreNav(el);
      if(s>score){best=el;score=s;}
    }
    return score>=6?best:null;
  }
  function main(root){
    if(!root)return null;
    const candidates=[...root.querySelectorAll('main,[role="main"]')]
      .filter(el=>!app()?.contains(el));
    return candidates.sort((a,b)=>rectOf(b).width-rectOf(a).width)[0]||null;
  }
  function mark(el,name,prev){
    if(prev && prev!==el)prev.removeAttribute?.(name);
    if(el && el.getAttribute?.(name)!=="true")el.setAttribute(name,"true");
  }
  function refresh(){
    if(!active)return;
    const nativeShell=shell();
    const nativeSidebar=last.sidebar?.isConnected && last.sidebar.getAttribute?.("data-cwm-native-sidebar")==="true"
      ? last.sidebar : sidebar(nativeShell);
    const nativeMain=last.main?.isConnected?last.main:main(nativeShell);
    mark(nativeShell,"data-cwm-native-shell",last.shell);
    if(nativeShell)nativeShell.setAttribute("data-cwm-shell-positioned",
      /^(?:fixed|absolute)$/.test(getComputedStyle(nativeShell).position)?"true":"false");
    mark(nativeSidebar,"data-cwm-native-sidebar",last.sidebar);
    mark(nativeMain,"data-cwm-native-main",last.main);
    last={shell:nativeShell,sidebar:nativeSidebar,main:nativeMain};
    if(nativeShell && !nativeSidebar)console.info("[CWM] Native sidebar not identified; see diagnostic panel.");
  }
  function schedule(){
    if(!active||scheduled)return;
    scheduled=true;
    setTimeout(()=>{
      scheduled=false;
      if(!active)return;
      if(!last.shell?.isConnected||!last.sidebar?.isConnected||!last.main?.isConnected)refresh();
    },250);
  }
  function enableWatch(){
    if(observer)return;
    observer=new MutationObserver(schedule);
    observer.observe(document.body,{childList:true,subtree:true});
    window.addEventListener("popstate",schedule);
  }
  function disableWatch(){
    observer?.disconnect();observer=null;
    window.removeEventListener("popstate",schedule);
  }
  function apply(enabled,view,compact=false){
    active=Boolean(enabled && view==="chat");
    document.documentElement.setAttribute(FLAG,active?"true":"false");
    document.documentElement.dataset.cwmNativeCompact=compact?"true":"false";
    if(active){refresh();enableWatch();}
    else{disableWatch();}
  }
  function diagnostic(){
    const nativeShell=last.shell&&last.shell.isConnected?last.shell:shell();
    const nav=last.sidebar&&last.sidebar.isConnected?last.sidebar:sidebar(nativeShell);
    const center=last.main&&last.main.isConnected?last.main:main(nativeShell);
    const r=nav?rectOf(nav):null;
    return {nativeSkinActive:active,shellFound:!!nativeShell,sidebarFound:!!nav,
      mainFound:!!center,viewport:[innerWidth,innerHeight],
      sidebarBounds:r?{left:Math.round(r.left),width:Math.round(r.width),height:Math.round(r.height)}:null,
      selectorsChecked:"nav,aside,role=navigation,sidebar test IDs and bounded navigation ancestor"};
  }
  window.CWMNative={apply,refresh,diagnostic};
})();