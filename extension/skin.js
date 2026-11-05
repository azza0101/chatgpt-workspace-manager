/* ChatGPT Workspace Manager — immersive skin v0.2.
   No API scraping, no remote calls, no access to message content. */
(() => {
  "use strict";
  if (location.hash.includes("cwm-scan")||window.name==="cwm-scanner-worker") return;
  if (document.getElementById("cwm-app")) return;
  const KEY = "workspace-v2", OLD_KEY = "workspace-v1";
  const allowedHosts = new Set(["chatgpt.com", "chat.openai.com"]);
  const initial = () => ({
    folders: [
      {id:"inbox",name:"Inbox",emoji:"📥",parentId:null,color:"#8bd9ad"},
      {id:"work",name:"Lavoro",emoji:"💼",parentId:null,color:"#91bfe8"},
      {id:"personal",name:"Personale",emoji:"🌿",parentId:null,color:"#c5a3e9"}
    ],
    chats: [],
    tasks: [],
    settings: {enabled:true, theme:"dark",autoScan:true},
    sync: {lastScanAt:null,lastScanSummary:null}
  });
  let store = initial(), view = sessionStorage.getItem("cwm-view") || "home";
  let folderFilter = null, search = "", toastTimer, renderTimer, scanController = null, scanProgress = null;
  const uid = () => crypto.randomUUID();
  const root = document.createElement("div");
  root.id = "cwm-app";
  root.innerHTML = [
    '<aside class="cwm-sidebar" aria-label="Workspace Manager">',
      '<div class="cwm-brand"><div class="cwm-logo">W</div><div><small>YOUR CHATGPT, REIMAGINED</small><b>Workspace Manager</b></div><span class="cwm-plan" id="cwm-version" title="Versione installata"></span></div>',
      '<div class="cwm-side-content">',
        '<button class="cwm-primary cwm-new" data-act="save">✦ &nbsp; Salva chat corrente</button>',
        '<div class="cwm-search-wrap"><span>⌕</span><input id="cwm-search" type="search" placeholder="Cerca nel workspace..." aria-label="Cerca chat e attività"><span class="cwm-keys">/</span></div>',
        '<div class="cwm-section-heading">Workspace</div>',
        '<nav aria-label="Sezioni Workspace">',
          '<button class="cwm-nav-item" data-act="view" data-view="home"><span class="cwm-ico">▦</span>Dashboard</button>',
          '<button class="cwm-nav-item" data-act="view" data-view="chat"><span class="cwm-ico">◈</span>Chat personalizzata</button>',
          '<button class="cwm-nav-item" data-act="view" data-view="chats"><span class="cwm-ico">▤</span>Le mie chat<span class="cwm-count" id="cwm-total-chats">0</span></button>',
          '<button class="cwm-nav-item" data-act="view" data-view="favorites"><span class="cwm-ico">☆</span>Preferiti</button>',
          '<button class="cwm-nav-item" data-act="view" data-view="board"><span class="cwm-ico">☷</span>Task & Kanban<span class="cwm-count" id="cwm-total-tasks">0</span></button>',
          '<button class="cwm-nav-item cwm-highlight-scan" data-act="view" data-view="sync"><span class="cwm-ico">↻</span><b>Scansiona progetti</b></button>',
          '<button class="cwm-nav-item" data-act="view" data-view="lab"><span class="cwm-ico">⌘</span>Debug Lab</button>',
          '<button class="cwm-nav-item" data-act="view" data-view="graph"><span class="cwm-ico">⑂</span>Mappe a nodi</button>',
          '<button class="cwm-nav-item" data-act="view" data-view="discover"><span class="cwm-ico">⌕</span>Chat da importare</button>',
        '</nav>',
        '<div class="cwm-section-heading"><span>Le tue cartelle</span><button class="cwm-icon-btn" data-act="new-folder" title="Nuova cartella">＋</button></div>',
        '<div id="cwm-folders"></div>',
        '<div class="cwm-section-heading">Strumenti</div>',
        '<button class="cwm-nav-item" data-act="view" data-view="settings"><span class="cwm-ico">⚙</span>Impostazioni e backup</button>',
      '</div>',
      '<div class="cwm-sidebar-bottom"><div class="cwm-user"><div class="cwm-avatar">W</div><div><b>Workspace locale</b><small>Le tue chat restano in ChatGPT</small></div><span class="cwm-dot"></span></div></div>',
    '</aside>',
    '<header class="cwm-topbar"><div class="cwm-crumb"><button class="cwm-icon-btn cwm-toggle" data-act="collapse" title="Riduci sidebar">☰</button><span id="cwm-page-title">Dashboard</span><span class="cwm-crumb-tag">Workspace</span></div>',
      '<div class="cwm-top-actions"><button class="cwm-outline cwm-hide-sm" data-act="native">↗ &nbsp; Apri chat</button><button class="cwm-outline cwm-hide-sm" data-act="new-task">＋ &nbsp; Task</button><button class="cwm-outline cwm-hide-sm" data-act="run-scan">↻ &nbsp; Scansiona progetti</button><button class="cwm-primary cwm-mini" data-act="save">✦ &nbsp; Salva chat</button><button class="cwm-icon-btn" data-act="disable" title="Disattiva skin e torna alla pagina originale">✕</button></div>',
    '</header>',
    '<div class="cwm-stage" id="cwm-stage" aria-live="polite"></div>',
    '<div class="cwm-form-overlay" id="cwm-modal" hidden></div>',
    '<div class="cwm-toast" role="status" id="cwm-toast" hidden></div>',
    '<input type="file" id="cwm-import-input" accept=".json,application/json" hidden>',
    '<input type="file" id="cwm-conversations-input" accept=".json,application/json" hidden>'
  ].join("");
  // Read the current extension version dynamically; no manual version strings.
  root.querySelector("#cwm-version").textContent = "v" + chrome.runtime.getManifest().version;
  document.body.appendChild(root);
  const $ = q => root.querySelector(q);
  const E = (tag, cls, txt) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (txt !== undefined && txt !== null) node.textContent = String(txt);
    return node;
  };
  function actionButton(txt, act, cls = "cwm-outline", extra = {}) {
    const node = E("button",cls,txt);
    node.type = "button";
    node.dataset.act = act;
    Object.assign(node.dataset,extra);
    return node;
  }
  function safeUrl(input) {
    try {
      const u = new URL(input, location.origin);
      return u.protocol === "https:" && allowedHosts.has(u.hostname) ? u.origin + u.pathname : null;
    } catch { return null; }
  }
  function isChatUrl(url) {
    try { return /\/c\/[^/]+/.test(new URL(url).pathname); } catch { return false; }
  }
  function sanitize(raw) {
    if (!raw || typeof raw !== "object") throw Error("Dati non validi");
    if (!Array.isArray(raw.folders) || !Array.isArray(raw.chats) || !Array.isArray(raw.tasks)) throw Error("Il file non contiene dati Workspace validi");
    if (raw.folders.length > 1000 || raw.chats.length > 50000 || raw.tasks.length > 50000) throw Error("Backup troppo grande");
    const folders = raw.folders.filter(f => f && typeof f.id === "string" && typeof f.name === "string")
      .map(f => ({id:f.id.slice(0,90),name:f.name.slice(0,120),emoji:String(f.emoji || "📁").slice(0,4),
        parentId:typeof f.parentId === "string" ? f.parentId.slice(0,90) : null,
        color:/^#[0-9a-f]{6}$/i.test(f.color||"")?f.color:"#8bd9ad",
        nativeProjectKey:typeof f.nativeProjectKey==="string"?f.nativeProjectKey.slice(0,300):null,
        nativeProjectUrl:typeof f.nativeProjectUrl==="string"?safeUrl(f.nativeProjectUrl):null,
        source:f.source==="chatgpt"?"chatgpt":"local"}));
    if (!folders.some(f => f.id === "inbox")) folders.unshift({id:"inbox",name:"Inbox",emoji:"📥",parentId:null,color:"#8bd9ad"});
    const ids = new Set(folders.map(f => f.id));
    for (const f of folders) if (f.parentId === f.id || !ids.has(f.parentId)) f.parentId = null;
    const chats = raw.chats.filter(c => c && typeof c.id === "string" && typeof c.title === "string" && safeUrl(c.url) && isChatUrl(safeUrl(c.url)))
      .map(c => ({
        id:c.id.slice(0,90),title:c.title.slice(0,350),url:safeUrl(c.url),
        folderId:ids.has(c.folderId) ? c.folderId : "inbox",
        favorite:Boolean(c.favorite),tags:Array.isArray(c.tags) ? c.tags.filter(t=>typeof t==="string").slice(0,15).map(t=>t.slice(0,40)) : [],
        note:typeof c.note === "string" ? c.note.slice(0,1500) : "",
        createdAt:typeof c.createdAt === "string" ? c.createdAt : new Date().toISOString(),
        nativeProjectKey:typeof c.nativeProjectKey==="string"?c.nativeProjectKey.slice(0,300):null
      }));
    const validStatuses = ["todo","doing","done"], validPriorities = ["low","medium","high"];
    const tasks = raw.tasks.filter(t => t && typeof t.id === "string" && typeof t.title === "string")
      .map(t => ({
        id:t.id.slice(0,90),title:t.title.slice(0,250),description:String(t.description || "").slice(0,1500),
        status:validStatuses.includes(t.status) ? t.status : "todo",
        priority:validPriorities.includes(t.priority) ? t.priority : "medium",
        due:typeof t.due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t.due) ? t.due : "",
        folderId:ids.has(t.folderId) ? t.folderId : "inbox",
        dependsOn:typeof t.dependsOn==="string"&&t.dependsOn!==t.id?t.dependsOn.slice(0,90):""
      }));
    const settings = {enabled:raw.settings?.enabled !== false,theme:raw.settings?.theme === "light" ? "light" : "dark",autoScan:raw.settings?.autoScan!==false};
    const sync = {lastScanAt:typeof raw.sync?.lastScanAt==="string"?raw.sync.lastScanAt:null,
      lastAppliedScanId:typeof raw.sync?.lastAppliedScanId==="string"?raw.sync.lastAppliedScanId:null,
      lastScanSummary:raw.sync?.lastScanSummary&&typeof raw.sync.lastScanSummary==="object"?raw.sync.lastScanSummary:null};
    return {folders,chats,tasks,settings,sync};
  }
  function migrateOld(old) {
    const base = initial();
    if (!old || !Array.isArray(old.folders) || !Array.isArray(old.links)) return base;
    for (const f of old.folders) if (f && typeof f.id === "string" && f.id !== "inbox") {
      base.folders.push({id:f.id,name:String(f.name || "Cartella"),emoji:"📁",parentId:null,color:"#91bfe8"});
    }
    for (const l of old.links) if (l && safeUrl(l.url) && isChatUrl(safeUrl(l.url))) {
      base.chats.push({id:uid(),title:String(l.title || "Conversazione"),url:safeUrl(l.url),folderId:base.folders.some(f=>f.id===l.folderId)?l.folderId:"inbox",favorite:false,tags:[],note:"",createdAt:l.createdAt || new Date().toISOString(),nativeProjectKey:null});
    }
    return base;
  }
  async function persist() {
    await chrome.storage.local.set({[KEY]:store});
    render();
  }
  function notify(msg) {
    const node = $("#cwm-toast");
    node.textContent = msg;
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { node.hidden = true; }, 3300);
  }
  function applyEnabled() {
    const enabled = store.settings.enabled;
    root.hidden = !enabled;
    document.documentElement.dataset.cwmEnabled = enabled ? "true" : "false";
    root.classList.toggle("cwm-light",store.settings.theme === "light");
    window.CWMNative?.apply(enabled,view,root.classList.contains("cwm-minimized"));
  }
  function titleFromPage() {
    return document.title.replace(/\s*[-–|]\s*ChatGPT\s*$/i, "").trim() || "Conversazione ChatGPT";
  }
  function currentChat() {
    const url = safeUrl(location.href);
    return url && isChatUrl(url) ? {url,title:titleFromPage()} : null;
  }
  function nativeChats() {
    const seen = new Set(), found = [];
    for (const a of document.querySelectorAll('a[href*="/c/"]')) {
      if (root.contains(a)) continue;
      const url = safeUrl(a.href);
      if (!url || !isChatUrl(url) || seen.has(url)) continue;
      const title = (a.textContent || a.getAttribute("aria-label") || "").trim().slice(0,350);
      if (!title || title.length > 250) continue;
      seen.add(url);
      found.push({url,title});
      if (found.length >= 500) break;
    }
    return found;
  }
  function folderName(id) {return store.folders.find(f => f.id === id)?.name || "Inbox";}
  function folderIds(id, visited = new Set()) {
    if (visited.has(id)) return visited;
    visited.add(id);
    for (const f of store.folders) if (f.parentId === id) folderIds(f.id,visited);
    return visited;
  }
  function folderContains(candidate, target) {return folderIds(candidate).has(target);}
  function selectedChats() {
    const q = search.trim().toLocaleLowerCase("it");
    let list = [...store.chats];
    if (view === "favorites") list = list.filter(c => c.favorite);
    if (view === "folder" && folderFilter) {
      const ids = folderIds(folderFilter);
      list = list.filter(c => ids.has(c.folderId));
    }
    if (q) list = list.filter(c => [c.title,c.note,folderName(c.folderId),...(c.tags||[])].join(" ").toLocaleLowerCase("it").includes(q));
    return list.sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }
  function setView(next, fid = null) {
    view = next;
    folderFilter = fid;
    if (next === "chat") sessionStorage.setItem("cwm-view","chat");
    else sessionStorage.setItem("cwm-view",next === "home" ? "home" : next);
    render();
  }
  function openChat(url) {
    const target = safeUrl(url);
    if (!target) return notify("URL ChatGPT non valido");
    sessionStorage.setItem("cwm-view","chat");
    if (target === safeUrl(location.href)) setView("chat");
    else location.assign(target);
  }
  function saveChat(url = null,title = null) {
    const current = url && title ? {url:safeUrl(url),title} : currentChat();
    if (!current?.url || !isChatUrl(current.url)) {
      notify("Apri prima una conversazione esistente, oppure usa 'Chat da importare'.");
      return false;
    }
    if (store.chats.some(c=>c.url===current.url)) { notify("Conversazione già salvata."); return false; }
    store.chats.unshift({id:uid(),url:current.url,title:String(current.title).slice(0,350),folderId:"inbox",favorite:false,tags:[],note:"",createdAt:new Date().toISOString()});
    persist();notify("Conversazione aggiunta a Inbox ✦");return true;
  }
  function importVisible() {
    const found = nativeChats();
    let added = 0;
    for (const chat of found) {
      if (store.chats.some(c=>c.url===chat.url)) continue;
      store.chats.push({id:uid(),url:chat.url,title:chat.title,folderId:"inbox",favorite:false,tags:[],note:"",createdAt:new Date().toISOString()});
      added++;
    }
    if (added) persist();
    notify(added ? "Importate "+added+" chat visibili nella pagina." : "Nessuna nuova chat visibile: prova ad aprire la sidebar nativa prima di importare.");
  }
  function renderFolders() {
    const dest = $("#cwm-folders");
    dest.replaceChildren();
    const seen = new Set();
    function append(id, level) {
      const f = store.folders.find(f=>f.id===id);
      if (!f || seen.has(id)) return;
      seen.add(id);
      const row = E("div","cwm-folder-row");
      row.dataset.folderId = f.id;
      row.style.setProperty("--cwm-folder-color",f.color||"#8bd9ad");
      row.style.paddingLeft = Math.min(level,5)*12+"px";
      const btn = actionButton("","folder","cwm-nav-item"+(view==="folder"&&folderFilter===f.id?" active":""));
      btn.dataset.id = f.id;
      btn.draggable = f.id !== "inbox";
      const folderIco=E("span","cwm-ico",f.emoji||"📁");folderIco.style.backgroundColor=(f.color||"#8bd9ad")+"24";
      folderIco.style.borderColor=f.color||"#8bd9ad";
      btn.append(folderIco,E("span","cwm-folder-name",f.name));
      const count = store.chats.filter(c=>c.folderId===f.id).length;
      if (count) btn.append(E("span","cwm-count",count));
      const edit = actionButton("⋯","edit-folder","cwm-icon-btn",{id:f.id});
      edit.title="Modifica cartella";
      row.append(btn,edit);
      dest.append(row);
      for (const child of store.folders.filter(x=>x.parentId===f.id)) append(child.id,level+1);
    }
    for (const f of store.folders.filter(f=>!f.parentId || !store.folders.some(x=>x.id===f.parentId))) append(f.id,0);
    for (const f of store.folders) append(f.id,0);
    $("#cwm-total-chats").textContent = store.chats.length;
    $("#cwm-total-tasks").textContent = store.tasks.filter(t=>t.status!=="done").length;
    for (const btn of root.querySelectorAll(".cwm-nav-item[data-view]")) btn.classList.toggle("active",btn.dataset.view===view);
  }
  function sectionTitle(title, extra = null) {
    const row=E("div","cwm-section-title");
    row.append(E("h2","",title));
    if (extra) row.append(extra);
    return row;
  }
  function heading(title,subtitle,extraBtn=null) {
    const row=E("div","cwm-heading-row"),left=E("div","");
    left.append(E("div","cwm-kicker","YOUR PERSONAL WORKSPACE"),E("h1","",title));
    if (subtitle) left.append(E("p","",subtitle));
    row.append(left);
    if (extraBtn) row.append(extraBtn);
    return row;
  }
  function empty(title,desc,btn=null) {
    const node=E("div","cwm-empty");
    node.append(E("b","",title),E("p","",desc));
    if (btn) { btn.style.margin="15px auto 0";node.append(btn); }
    return node;
  }
  function stats() {
    const result=E("div","cwm-stats");
    const statData=[
      ["◉","Chat salvate",store.chats.length,"con link all'originale"],
      ["▣","Cartelle",store.folders.length,"organizzazione personale"],
      ["☷","Task aperti",store.tasks.filter(t=>t.status!=="done").length,"nel tuo Kanban"],
      ["☆","Preferiti",store.chats.filter(c=>c.favorite).length,"a portata di clic"]
    ];
    for (const x of statData) {
      const card=E("div","cwm-stat");
      card.append(E("div","cwm-stat-label",x[0]+"  "+x[1]),E("div","cwm-stat-number",x[2]),E("div","cwm-stat-foot",x[3]));
      result.append(card);
    }
    return result;
  }
  function chatRows(chats, allowDrag = true) {
    const list=E("div","cwm-row-list");
    for (const chat of chats) {
      const item=E("div","cwm-chat-row");
      item.draggable=allowDrag;
      item.dataset.dragType="chat";
      item.dataset.id=chat.id;
      item.append(E("div","cwm-chat-icon","◈"));
      const info=E("div","cwm-chat-info");
      const open=actionButton(chat.title,"open-chat","cwm-chat-link",{url:chat.url});
      const meta=E("div","cwm-chat-meta");
      meta.append(E("span","",folderName(chat.folderId)));
      for (const tag of chat.tags || []) meta.append(E("span","cwm-chip",tag));
      info.append(open,meta);
      item.append(info);
      const fav=actionButton(chat.favorite?"★":"☆","fav","cwm-action"+(chat.favorite?" is-fav":""),{id:chat.id});
      fav.title=chat.favorite?"Rimuovi preferito":"Aggiungi ai preferiti";
      const edit=actionButton("⋯","edit-chat","cwm-action",{id:chat.id});
      edit.title="Modifica chat, tag e cartella";
      item.append(fav,edit);
      list.append(item);
    }
    return list;
  }
  function renderHome(stage) {
    const hero=E("section","cwm-hero"),left=E("div","");
    left.append(E("div","cwm-kicker","TUTTO IN UN UNICO POSTO"));
    const h=E("h1","","Il tuo ChatGPT,");
    const b=E("strong","","finalmente organizzato.");
    h.append(E("br"),b);
    left.append(h,E("p","","Le tue chat restano originali. Qui trovi cartelle, preferiti, progetti e attività in un'interfaccia costruita intorno al tuo modo di lavorare."));
    const heroActions=E("div","cwm-toolbar");heroActions.append(
      actionButton("↻ Scansiona i miei Progetti","run-scan","cwm-primary"),
      actionButton("↗ Apri la chat","native","cwm-outline")
    );left.append(heroActions);
    hero.append(left);
    stage.append(hero,stats());
    stage.append(sectionTitle("Le tue cartelle",actionButton("＋ Nuova cartella","new-folder","cwm-outline")));
    const grid=E("div","cwm-grid");
    for (const f of store.folders.filter(x=>x.id!=="inbox").slice(0,9)) {
      const card=E("div","cwm-card");
      const icon=E("div","cwm-project-icon",f.emoji);icon.style.borderColor=f.color||"#8bd9ad";icon.style.backgroundColor=(f.color||"#8bd9ad")+"28";
      card.append(icon,E("h3","",f.name),E("p","cwm-project-meta",store.chats.filter(c=>c.folderId===f.id).length+" chat · "+store.tasks.filter(t=>t.folderId===f.id).length+" attività"));
      const foot=E("div","cwm-card-footer");
      foot.append(E("span","","Apri cartella"),E("span","","↗"));
      card.append(foot,actionButton("","folder","cwm-card-open",{id:f.id}));
      grid.append(card);
    }
    const plus=E("div","cwm-card");
    plus.append(E("div","cwm-project-icon","＋"),E("h3","","Nuovo progetto"),E("p","cwm-project-meta","Crea uno spazio per le tue conversazioni."),actionButton("Crea cartella","new-folder","cwm-outline"));
    grid.append(plus);
    stage.append(grid);
    stage.append(sectionTitle("Conversazioni recenti",actionButton("Vedi tutte →","view","cwm-outline",{view:"chats"})));
    const recent=selectedChats().slice(0,5);
    stage.append(recent.length?chatRows(recent):empty("Ancora nessuna chat salvata","Apri una chat originale e premi «Salva chat», oppure importa quelle visibili nella sidebar.",actionButton("Scopri chat da importare","view","cwm-primary",{view:"discover"})));
    stage.append(sectionTitle("In programma",actionButton("Apri Kanban →","view","cwm-outline",{view:"board"})));
    const todo=store.tasks.filter(t=>t.status!=="done").slice(0,4);
    if (!todo.length) stage.append(empty("Nessuna attività aperta","Aggiungi un task per iniziare a pianificare.",actionButton("＋ Nuova attività","new-task","cwm-primary")));
    else for (const task of todo) {
      const item=E("div","cwm-chat-row");
      item.append(E("div","cwm-chat-icon","☑"));
      const info=E("div","cwm-chat-info");
      info.append(E("b","",task.title),E("div","cwm-chat-meta",task.status==="doing"?"In corso":"Da fare"));
      item.append(info,actionButton("Modifica","edit-task","cwm-outline cwm-mini",{id:task.id}));
      stage.append(item);
    }
  }
  function renderChats(stage,kind) {
    const isFav=kind==="favorites";
    const folder=kind==="folder" ? store.folders.find(f=>f.id===folderFilter) : null;
    const title=isFav?"I tuoi preferiti":folder ? (folder.emoji+" "+folder.name) : "Tutte le conversazioni";
    const subtitle=folder ? "Trascina qui le chat per assegnarle alla cartella; usa ⋯ per modificare i dettagli." : "Link alle conversazioni originali, organizzati e modificabili senza cambiare ChatGPT.";
    const tools=E("div","cwm-toolbar");
    tools.append(actionButton("✦ Salva chat","save","cwm-primary"),actionButton("Importa dalla pagina","view","cwm-outline",{view:"discover"}));
    if(folder)tools.append(actionButton("⑂ Vista nodi","view","cwm-outline",{view:"graph"}));
    stage.append(heading(title,subtitle,tools));
    const chats=selectedChats();
    stage.append(sectionTitle(chats.length+" conversazioni"));
    stage.append(chats.length?chatRows(chats):empty(isFav?"Nessun preferito":"Nessuna conversazione","Premi «Salva chat» quando sei in una conversazione ChatGPT. I link possono essere trascinati tra le cartelle."));
  }
  function renderDiscover(stage) {
    const found=nativeChats();
    stage.append(heading("Chat trovate nella pagina","L'estensione legge soltanto i titoli e gli URL dei link già presenti nel menu di ChatGPT. Non legge i messaggi.",actionButton("↓ Importa le visibili","import-visible","cwm-primary")));
    const warning=E("div","cwm-warning","La sidebar originale di ChatGPT può caricare solo parte della cronologia. Questa ricerca non garantisce di trovare tutte le chat.");
    stage.append(warning,sectionTitle(found.length+" chat visibili"));
    const list=E("div","cwm-row-list");
    const unsaved=found.filter(c=>!store.chats.some(s=>s.url===c.url));
    for (const c of unsaved) {
      const row=E("div","cwm-chat-row");
      row.append(E("div","cwm-chat-icon","◈"));
      const info=E("div","cwm-chat-info");
      info.append(E("b","",c.title),E("div","cwm-chat-meta","Disponibile nella pagina originale"));
      row.append(info,actionButton("Aggiungi","import-one","cwm-outline cwm-mini",{url:c.url}));
      list.append(row);
    }
    stage.append(unsaved.length?list:empty("Nessuna nuova chat visibile","Puoi salvare direttamente la chat aperta dal pulsante in alto."));
  }
  function renderGraph(stage){
    const actions=E("div","cwm-toolbar");
    actions.append(actionButton("＋ Nuova cartella","new-folder","cwm-outline"),actionButton("＋ Nuovo task","new-task","cwm-outline"));
    stage.append(heading("Mappa a nodi","Gerarchia delle cartelle e workflow delle attività. Clicca un nodo per aprire i dettagli.",actions));
    stage.append(sectionTitle("Albero dei progetti e delle sottocartelle"));
    if(window.CWMGraph)stage.append(window.CWMGraph.folderGraph(store.folders,store.chats,store.tasks,id=>setView("folder",id)));
    else stage.append(empty("Vista non disponibile","Aggiorna l'estensione dalla pagina chrome://extensions."));
    stage.append(sectionTitle("Workflow delle attività"));
    const dependencyNote=E("p","cwm-help-tip","Le linee tratteggiate collegano attività con dipendenze impostate esplicitamente; le colonne mostrano lo stato Kanban.");
    stage.append(dependencyNote);
    if(store.tasks.length&&window.CWMGraph)stage.append(window.CWMGraph.workflowGraph(store.tasks,store.folders,id=>taskForm(id)));
    else stage.append(empty("Nessun task da visualizzare","Aggiungi attività con eventuali dipendenze per creare una mappa del lavoro.",actionButton("＋ Nuova attività","new-task","cwm-primary")));
  }
  function renderSync(stage){
    const actions=E("div","cwm-toolbar");
    actions.append(actionButton(scanController?"■ Interrompi":"↻ Scansiona tutti i Progetti",scanController?"cancel-scan":"run-scan",scanController?"cwm-outline":"cwm-primary"));
    actions.append(actionButton("↓ Importa cronologia ufficiale","import-exported","cwm-outline"));
    actions.append(actionButton("◷ Rileva tramite cronologia browser","history-permission","cwm-outline"));
    actions.append(actionButton("▤ Copia diagnostica","copy-diagnostics","cwm-outline"));
    actions.append(actionButton("⌘ Apri Debug Lab","view","cwm-outline",{view:"lab"}));
    actions.append(actionButton("↗ Crea Progetto in ChatGPT","native-new-project","cwm-outline"));
    stage.append(heading("Importa e sincronizza","Importa Progetti ChatGPT, le loro chat e i collegamenti visibili. Nessuna API privata e nessuna modifica automatica alle conversazioni originali.",actions));
    const status=E("div","cwm-sync-status");
    status.id="cwm-sync-status";
    stage.append(status);
    const last=store.sync?.lastScanAt?new Date(store.sync.lastScanAt).toLocaleString("it-IT"):"Mai eseguita";
    const scan=store.sync?.lastScanSummary;
    const statsRow=E("div","cwm-stats");
    for(const [label,value,foot] of [
      ["Ultima scansione",last,scan?.incomplete?"Parziale":"Locale"],
      ["Progetti verificati",store.folders.filter(f=>f.nativeProjectKey&&f.nativeProjectUrl).length,"Identificati tramite la pagina Progetti"],
      ["Chat salvate",store.chats.length,"Nessun messaggio letto"],
      ["Scansione automatica",store.settings.autoScan?"24 ore":"Disattivata","Quando ChatGPT è aperto"]
    ]){
      const box=E("div","cwm-stat");
      box.append(E("div","cwm-stat-label",label),E("div","cwm-stat-number cwm-stat-small",value),E("div","cwm-stat-foot",foot));statsRow.append(box);
    }
    stage.append(statsRow);
    if(scanProgress){
      status.append(E("b","",scanProgress.text));
      status.append(E("p","",scanProgress.info||""));
    }else{
      status.append(E("b","",scan?.incomplete?"Ultimo rilevamento parziale":"Scansione pronta"));
      status.append(E("p","",scan?"Ultimo risultato: "+scan.addedChats+" chat nuove, "+scan.addedProjects+" progetti nuovi, "+scan.totalFound+" chat rilevate.":"Premi Scansiona adesso. Per un risultato migliore, espandi i Progetti nella sidebar originale di ChatGPT."));
    }
    if(scan?.warnings?.length){
      const info=E("div","cwm-warning");
      info.append(E("b","","Avvertenze: "));
      info.append(E("span","",scan.warnings.join(" · ").slice(0,1500)));
      stage.append(info);
    }
    stage.append(sectionTitle("Progetti ChatGPT collegati"));
    const mapped=store.folders.filter(f=>f.nativeProjectKey&&f.nativeProjectUrl);
    const rows=E("div","cwm-row-list");
    for(const f of mapped){
      const row=E("div","cwm-chat-row");
      const ico=E("div","cwm-chat-icon",f.emoji||"📁");ico.style.color=f.color||"#8bd9ad";
      const info=E("div","cwm-chat-info");
      info.append(E("b","",f.name),E("div","cwm-chat-meta",(f.source==="chatgpt"?"Importata":"Collegata")+" · "+store.chats.filter(c=>c.folderId===f.id).length+" chat"));
      row.append(ico,info,actionButton("Apri cartella","folder","cwm-outline cwm-mini",{id:f.id}));
      rows.append(row);
    }
    stage.append(mapped.length?rows:empty("Non ci sono ancora Progetti verificati","Premi Scansiona tutti i Progetti: l'estensione naviga autonomamente nella pagina Progetti e visita le relative chat."));
    if(scan?.trace?.length){
      const debugCard=E("div","cwm-lab-panel");
      debugCard.append(E("h2","","Traccia della scansione"));
      const lines=scan.trace.map(x=>"["+x.at+"] "+x.event+" · "+x.current+
        (x.path?" ("+x.path+")":"")+(x.method?" · metodo: "+x.method:"")+
        (x.urlFound!==null&&x.urlFound!==undefined?" · URL/riscontri: "+x.urlFound:"")+
        (x.attempts?.length?" · tentativi: "+x.attempts.map(a=>a.strategy+" "+(a.clicked?"clic":"no clic")+
          (a.reason?" ["+a.reason+"]":"")).join(" / "):"")+
        (x.chats!==undefined&&x.chats!==null?" · "+x.chats+" chat":""));
      const output=E("pre","cwm-lab-result",lines.join("\n"));
      debugCard.append(output,actionButton("⌘ Apri Debug Lab","view","cwm-outline",{view:"lab"}));
      stage.append(debugCard);
    }
    const legacy=store.folders.filter(f=>f.nativeProjectKey&&!f.nativeProjectUrl);
    if(legacy.length)stage.append(E("div","cwm-warning",
      legacy.length+" cartelle attribuite da vecchie scansioni non verificate: non sono conteggiate come Progetti reali. Restano conservate per evitare perdita di dati."));
    stage.append(sectionTitle("Come funziona la sincronizzazione"));
    const expl=E("div","cwm-card");
    expl.append(E("p","cwm-help-tip","ChatGPT → Workspace: i Progetti trovati vengono collegati a cartelle colorate e le chat rilevate vengono importate, senza duplicati. Le cartelle locali possono essere annidate e collegate manualmente a un Progetto ChatGPT dalle impostazioni della cartella."));
    expl.append(E("p","cwm-help-tip","Workspace → ChatGPT: al momento la creazione di Progetti e lo spostamento delle chat avvengono nell'interfaccia originale, per non cambiare istruzioni o memoria di un Progetto senza conferma. Le sottocartelle, i colori e i workflow restano specifici di Workspace."));
    expl.append(E("p","cwm-help-tip","La scansione quotidiana funziona soltanto quando Chrome e una scheda ChatGPT sono aperti, oppure al successivo accesso. Alcune chat vecchie o Progetti non espandibili potrebbero non comparire."));
    stage.append(expl);
    const breakdown=scan?.details||[];
    if(breakdown.length){
      stage.append(sectionTitle("Verifica Progetto per Progetto"));
      const audit=E("div","cwm-audit-list");
      for(const p of breakdown){
        const row=E("div","cwm-audit-row");
        const ok=p.status==="scanned";
        row.append(E("span",ok?"cwm-ok":"cwm-unverified",ok?"✓":"!"));
        const info=E("div","cwm-chat-info");
        info.append(E("b","",p.name),E("div","cwm-chat-meta",ok?p.chats+" chat associate con certezza":p.status==="unresolved"?"Progetto trovato, ma senza link apribile":p.status==="error"?"Errore nell'apertura":p.reason||"Appartenenza delle chat non verificata"));
        row.append(info,E("span","cwm-chip",p.chats||0));audit.append(row);
      }
      stage.append(audit);
    }
    stage.append(E("p","cwm-help-tip","Per importare la cronologia completa: ChatGPT → Impostazioni → Controlli dati → Esporta dati. Dallo ZIP ricevuto estrai conversations.json. Il file viene elaborato localmente: importiamo soltanto titoli e identificativi, mai il testo dei messaggi."));
  }
  async function importOfficialHistory(file){
    if(!file)return;
    if(file.size>120_000_000)throw Error("File superiore a 120 MB: usa i file conversations numerati, se disponibili.");
    const json=JSON.parse(await file.text());
    const rows=Array.isArray(json)?json:Array.isArray(json.conversations)?json.conversations:null;
    if(!rows)throw Error("Formato non riconosciuto. Seleziona conversations.json dall'esportazione ufficiale.");
    const seen=new Set(store.chats.map(c=>c.url));
    let added=0,skipped=0;
    for(const row of rows){
      if(!row||typeof row!=="object")continue;
      const id=row.id||row.conversation_id;
      const title=typeof row.title==="string"?row.title.trim():"";
      if(typeof id!=="string"||!/^[-a-zA-Z0-9_]{8,150}$/.test(id)||!title){skipped++;continue;}
      const url="https://chatgpt.com/c/"+encodeURIComponent(id);
      if(seen.has(url))continue;
      const timestamp=typeof row.create_time==="number"?row.create_time*1000:NaN;
      const iso=Number.isFinite(timestamp)&&Math.abs(timestamp)<8.64e15?new Date(timestamp).toISOString():new Date().toISOString();
      store.chats.push({id:uid(),title:title.slice(0,350),url,folderId:"inbox",favorite:false,tags:[],note:"",createdAt:iso,nativeProjectKey:null});
      seen.add(url);added++;
    }
    await persist();
    notify("Cronologia importata: "+added+" chat nuove"+(skipped?" · "+skipped+" senza ID utilizzabile":"")+".");
  }
  async function copyDiagnostics(){
    const summary=store.sync?.lastScanSummary;
    const report={
      version:"0.6.0",pagePath:location.pathname.replace(/\/c\/[^/]+/g,"/c/[id]"),lastScanAt:store.sync?.lastScanAt||null,
      debugLog:window.CWMDebugLab?.logText?.()||"",
      scanTrace:(summary?.trace||[]).slice(-200),
      nativeLayout:window.CWMNative?.diagnostic?.()||null,
      navigation:summary?.diagnostics||null,
      projectCount:summary?.projectCount||0,
      projects:(summary?.details||[]).map(d=>({name:d.name,status:d.status,chats:d.chats,reason:d.reason})),
      warnings:(summary?.warnings||[]).slice(0,50)
    };
    const text=JSON.stringify(report,null,2);
    try{await navigator.clipboard.writeText(text);notify("Diagnostica copiata: puoi incollarla qui in chat.");}
    catch{
      const file=new Blob([text],{type:"application/json"});
      const url=URL.createObjectURL(file),a=E("a","");
      a.href=url;a.download="cwm-diagnostica.json";root.append(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),2000);
      notify("Diagnostica scaricata come JSON.");
    }
  }
  function autoScanDue(){
    if(!store.settings.autoScan||scanController||!store.settings.enabled)return false;
    const last=Date.parse(store.sync?.lastScanAt||"");
    const failed=!store.sync?.lastScanSummary?.projectCount;
    const interval=failed?90*60*1000:24*60*60*1000;
    return !Number.isFinite(last)||Date.now()-last>=interval;
  }
  async function mergeDeepScan(entry){
    if(!entry?.id||!entry.result||store.sync?.lastAppliedScanId===entry.id)return;
    const result=entry.result;
    const projects=Array.isArray(result.projects)?result.projects:[];
    const chats=Array.isArray(result.chats)?result.chats:[];
    let addedProjects=0,addedChats=0,relinked=0;
    const colors=["#8bd9ad","#bfa4ee","#f1bc83","#91bfe8","#e7a4b5","#c2d68b"];
    for(const p of projects){
      if(typeof p.key!=="string"||typeof p.name!=="string"||!p.name.trim())continue;
      let f=store.folders.find(f=>f.nativeProjectKey===p.key);
      if(!f){
        const matches=store.folders.filter(f=>f.name.toLocaleLowerCase("it")===p.name.toLocaleLowerCase("it") &&
          (!f.nativeProjectKey||f.nativeProjectKey.startsWith("unresolved:")));
        if(matches.length===1)f=matches[0];
      }
      if(!f){
        f={id:uid(),name:p.name.slice(0,120),emoji:"📂",parentId:null,
          color:colors[addedProjects%colors.length],source:"chatgpt",nativeProjectKey:p.key,
          nativeProjectUrl:p.url||null};
        store.folders.push(f);addedProjects++;
      }else{
        if(f.source==="chatgpt")f.name=p.name.slice(0,120);
        f.nativeProjectKey=p.key;
        if(p.url)f.nativeProjectUrl=p.url;
      }
    }
    const existingByUrl=new Map(store.chats.map(c=>[c.url,c]));
    for(const item of chats){
      const url=safeUrl(item.url);
      if(!url||!isChatUrl(url)||!item.projectKey||!["project-main","project-url"].includes(item.confidence))continue;
      const folder=store.folders.find(f=>f.nativeProjectKey===item.projectKey);
      if(!folder)continue;
      const existing=existingByUrl.get(url);
      if(existing){
        const previousFolder=store.folders.find(f=>f.id===existing.folderId);
        if((existing.folderId==="inbox"||previousFolder?.source==="chatgpt")&&existing.folderId!==folder.id){
          existing.folderId=folder.id;relinked++;
        }
        existing.nativeProjectKey=item.projectKey;
      }else{
        const c={id:uid(),url,title:String(item.title||"Conversazione").slice(0,350),folderId:folder.id,
          favorite:false,tags:[],note:"",nativeProjectKey:item.projectKey,createdAt:new Date().toISOString()};
        store.chats.push(c);existingByUrl.set(url,c);addedChats++;
      }
    }
    const details=Array.isArray(result.details)?result.details:[];
    const incomplete=Boolean(result.limited||result.interrupted||result.warnings?.length||
      details.some(d=>d.status!=="scanned"));
    store.sync={lastScanAt:new Date().toISOString(),lastAppliedScanId:entry.id,
      lastScanSummary:{
        addedProjects,addedChats,relinked,totalFound:chats.length,projectCount:projects.length,
        scannedProjects:details.filter(d=>d.status==="scanned").length,
        incomplete,details:details.slice(0,200),
        diagnostics:result.diagnostics||null,
        trace:(result.trace||[]).slice(-200),
        warnings:(result.warnings||[]).slice(0,50)
      }};
    window.CWMDebugLab?.log("scan-complete",{
      projects:projects.length,foundChats:chats.length,addedChats,addedProjects,relinked,
      warnings:(result.warnings||[]).slice(0,12),traceLength:result.trace?.length||0
    });
    await persist();
    if(!result.interrupted)notify(
      "Scansione: "+projects.length+" Progetti rilevati, "+addedChats+" chat nuove, "+relinked+
      " ricollegate."+(incomplete?" Controlla i risultati parziali.":""));
    else notify("Scansione interrotta. I risultati parziali restano disponibili.");
  }
  async function runScanner(automatic=false){
    if(scanController)return;
    if(automatic&&!autoScanDue())return;
    // No guessed /projects URL: the worker discovers it through ChatGPT's own navigation.
    const listUrl=window.CWMScanner?.directoryUrl?.()||null;
    const controller={abort:()=>chrome.runtime.sendMessage({type:"CWM_CANCEL_DEEP_SCAN"}).catch(console.warn)};
    scanController=controller;
    window.CWMDebugLab?.log("scan-start",{automatic,route:"/projects"});
    scanProgress={text:"Ricerca automatica dei Progetti…",info:"L'estensione aprirà una scheda temporanea e userà la navigazione originale di ChatGPT: non devi aprire nulla."};
    if(!automatic)setView("sync");else if(view==="sync")render();
    try{
      const response=await chrome.runtime.sendMessage({type:"CWM_SCAN_ALL_PROJECTS",listUrl});
      if(!response?.ok)throw Error(response?.error||"Impossibile avviare lo scanner.");
      scanProgress={text:"Scansione iniziata",info:"Rilevo autonomamente la pagina Progetti e poi visito ogni Progetto."};
      if(view==="sync")render();
    }catch(error){
      notify("Scansione non avviata: "+String(error.message||error));
      scanController=null;scanProgress=null;
      if(view==="sync")render();
    }
  }
  const boardColumns=[["todo","Da fare","○"],["doing","In corso","◐"],["done","Completato","✓"]];
  function renderBoard(stage) {
    stage.append(heading("Task & Kanban","Gestisci attività collegate alle tue cartelle. Trascina una card per cambiarne lo stato.",actionButton("＋ Nuova attività","new-task","cwm-primary")));
    stage.append(stats());
    const boards=E("div","cwm-task-boards");
    for (const [id,label,symbol] of boardColumns) {
      const board=E("section","cwm-board");
      board.dataset.status=id;
      const tasks=store.tasks.filter(t=>t.status===id && (!search || [t.title,t.description].join(" ").toLowerCase().includes(search.toLowerCase())));
      const head=E("div","cwm-board-top");
      head.append(E("span","",symbol+" "+label),E("span","cwm-board-count",tasks.length));
      board.append(head);
      for (const t of tasks) {
        const card=E("div","cwm-task-card");
        card.draggable=true;
        card.dataset.dragType="task";
        card.dataset.id=t.id;
        const priority=E("span","cwm-priority "+(t.priority==="high"?"high":t.priority==="low"?"low":""),t.priority==="high"?"Alta priorità":t.priority==="low"?"Bassa priorità":"Media priorità");
        card.append(priority,E("h3","",t.title));
        if (t.description) card.append(E("p","",t.description.slice(0,100)));
        const bottom=E("div","cwm-task-bottom");
        bottom.append(E("span","",folderName(t.folderId)+(t.due?" · "+t.due:"")),actionButton("Modifica","edit-task","cwm-outline cwm-mini",{id:t.id}));
        card.append(bottom);
        board.append(card);
      }
      if (!tasks.length) board.append(E("div","cwm-empty","Trascina un'attività qui"));
      boards.append(board);
    }
    stage.append(boards);
  }
  function renderSettings(stage) {
    stage.append(heading("Impostazioni","Le preferenze e i dati sono salvati localmente in questo browser."));
    const grid=E("div","cwm-settings");
    function card(title,desc,...buttons) {
      const c=E("div","cwm-card");
      c.append(E("h3","",title),E("p","",desc));
      const toolbar=E("div","cwm-toolbar");
      for(const b of buttons) toolbar.append(b);
      c.append(toolbar);
      return c;
    }
    grid.append(
      card("Scansione giornaliera","Controlla le chat e i progetti nativi quando ChatGPT è aperto. Non può scansionare con Chrome chiuso.",
        actionButton(store.settings.autoScan?"● Scansione attiva":"○ Scansione disattiva","auto-scan","cwm-outline"),
        actionButton("Scansiona adesso","run-scan","cwm-primary")),
      card("Esporta backup","Scarica tutte le cartelle, chat, note e attività in un file JSON. Contiene titoli e URL personali.",actionButton("↓ Esporta JSON","export","cwm-primary")),
      card("Importa backup","Ripristina un backup. I dati locali attuali saranno sostituiti dopo conferma.",actionButton("↑ Importa JSON","import","cwm-outline")),
      card("Aspetto della dashboard","Scegli l'aspetto dei pannelli Workspace; ChatGPT originale usa il proprio tema.",actionButton(store.settings.theme==="dark"?"☀ Tema chiaro":"☾ Tema scuro","theme","cwm-outline")),
      card("Torna alla pagina originale","Disattiva temporaneamente la skin. Potrai riattivarla facendo clic sull'icona dell'estensione.",actionButton("Disattiva skin","disable","cwm-outline"))
    );
    stage.append(grid);
    stage.append(E("p","cwm-help-tip","Scorciatoie: / per la ricerca, Ctrl+Shift+K per attivare/disattivare, Esc per chiudere le finestre. Le chat non vengono cancellate da ChatGPT quando le rimuovi da Workspace."));
  }
  function render() {
    applyEnabled();
    if (!store.settings.enabled) return;
    $("#cwm-stage").hidden = view==="chat";
    $("#cwm-page-title").textContent = ({home:"Dashboard",chat:"Chat personalizzata",chats:"Conversazioni",favorites:"Preferiti",board:"Task & Kanban",settings:"Impostazioni",discover:"Importa chat",graph:"Mappe a nodi",sync:"Sincronizzazione",lab:"Debug Lab",folder:folderName(folderFilter)})[view] || "Dashboard";
    renderFolders();
    if (view==="chat") return;
    const stage=$("#cwm-stage");
    stage.replaceChildren();
    const inner=E("div","cwm-stage-inner");
    stage.append(inner);
    if (view==="home") renderHome(inner);
    else if(view==="graph")renderGraph(inner);
    else if(view==="sync")renderSync(inner);
    else if(view==="lab")window.CWMDebugLab?.render(inner);
    else if (view==="chats" || view==="favorites" || view==="folder") renderChats(inner,view);
    else if (view==="discover") renderDiscover(inner);
    else if (view==="board") renderBoard(inner);
    else if (view==="settings") renderSettings(inner);
    else { view="home";renderHome(inner); }
  }
  function showForm(title,description,fields,onSubmit,extraAction=null) {
    const modal=$("#cwm-modal");
    modal.hidden=false;modal.replaceChildren();
    const dialog=E("section","cwm-dialog");
    dialog.setAttribute("role","dialog");dialog.setAttribute("aria-modal","true");dialog.setAttribute("aria-label",title);
    dialog.append(E("h2","",title),E("p","",description));
    const form=E("form","");
    const controls={};
    for(const f of fields) {
      const wrapper=E("label","cwm-field",f.label);
      let input;
      if(f.type==="select") {
        input=E("select","");
        for(const [value,label] of f.options) {
          const opt=E("option","",label);opt.value=value;input.append(opt);
        }
        input.value=String(f.value ?? "");
      } else if(f.type==="textarea") {input=E("textarea","");input.value=String(f.value??"");}
      else {input=E("input","");input.type=f.type||"text";input.value=String(f.value??"");if(f.maxlength)input.maxLength=f.maxlength;}
      input.name=f.name;
      if(f.required) input.required=true;
      controls[f.name]=input;
      wrapper.append(input);form.append(wrapper);
    }
    const acts=E("div","cwm-dialog-actions");
    if(extraAction) acts.append(actionButton(extraAction.label,"modal-extra","cwm-outline"));
    acts.append(actionButton("Annulla","modal-close","cwm-outline"));
    const save=E("button","cwm-primary","Salva");
    save.type="submit";acts.append(save);
    form.append(acts);
    form.addEventListener("submit",async e=>{
      e.preventDefault();
      const values={};
      for(const [name,ctrl] of Object.entries(controls))values[name]=ctrl.value.trim();
      try {const outcome=await onSubmit(values);if(outcome===false)return;closeForm();}catch(err){notify(err.message || "Impossibile salvare");}
    });
    dialog.append(form);modal.append(dialog);
    modal.onclick=e=>{if(e.target===modal)closeForm();};
    modal._extra = extraAction?.callback || null;
    setTimeout(()=>{(form.querySelector("input:not([type=hidden]),textarea,select")||save).focus();},0);
  }
  function closeForm(){const modal=$("#cwm-modal");modal.hidden=true;modal.replaceChildren();modal._extra=null;}
  function folderOptions(exceptId=null) {
    return [["","Nessuna (principale)"],...store.folders.filter(f=>f.id!==exceptId && (!exceptId || !folderContains(exceptId,f.id))).map(f=>[f.id,f.emoji+" "+f.name])];
  }
  function folderSelection() {return store.folders.map(f=>[f.id,f.emoji+" "+f.name]);}
  function nativeOptions(){return [["","Solo organizzazione locale"],...store.folders.filter(f=>f.nativeProjectKey).map(f=>[f.nativeProjectKey,f.name+" (Progetto GPT)"])]}
  function newFolder() {
    showForm("Nuova cartella","Organizza le chat per argomento, cliente o progetto.",[
      {name:"name",label:"Nome della cartella",required:true,maxlength:120},
      {name:"emoji",label:"Icona o emoji",value:"📁",maxlength:4},
      {name:"color",label:"Colore cartella",type:"color",value:"#8bd9ad"},
      {name:"parent",label:"Dentro la cartella",type:"select",options:folderOptions()},
      {name:"native",label:"Collega a un Progetto ChatGPT (facoltativo)",type:"select",options:nativeOptions()},
      {name:"createNative",label:"Creazione sul sito originale",type:"select",options:[["local","Solo cartella Workspace"],["native","Apri la creazione Progetto ChatGPT"]]}
    ], async v=>{
      if(!v.name)return false;
      store.folders.push({id:uid(),name:v.name,emoji:v.emoji||"📁",color:v.color||"#8bd9ad",parentId:v.parent||null,
        nativeProjectKey:v.native||null,source:"local"});
      await persist();notify("Cartella creata.");
      if(v.createNative==="native")setTimeout(()=>openNativeProjectCreator(v.name),180);
    });
  }
  function openNativeProjectCreator(name){
    setView("chat");
    const buttons=[...document.querySelectorAll('button,[role="button"]')].filter(el=>!root.contains(el));
    const match=buttons.find(el=>/^(?:new project|create project|nuovo progetto|crea progetto)$/i.test(
      (el.getAttribute("aria-label")||el.getAttribute("title")||el.textContent||"").trim()));
    if(!match){notify("Apri Progetti → Nuovo progetto nella sidebar originale, chiamalo «"+name+"», poi avvia la scansione.");return;}
    match.click();
    setTimeout(()=>{
      const dialog=[...document.querySelectorAll('[role="dialog"]')].find(el=>!root.contains(el));
      const input=dialog?.querySelector('input[type="text"],input:not([type])');
      if(input&&name){
        const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")?.set;
        if(setter){setter.call(input,name);input.dispatchEvent(new Event("input",{bubbles:true}));}
      }
      notify("Conferma il nuovo Progetto nel dialogo di ChatGPT, poi premi Scansiona adesso. Nessuna creazione automatica senza conferma.");
    },250);
  }
  function editFolder(id) {
    const f=store.folders.find(x=>x.id===id);if(!f)return;
    showForm("Modifica cartella","Puoi annidare cartelle e cambiare nome o icona.",[
      {name:"name",label:"Nome",value:f.name,required:true,maxlength:120},
      {name:"emoji",label:"Icona",value:f.emoji,maxlength:4},
      {name:"color",label:"Colore cartella",type:"color",value:f.color||"#8bd9ad"},
      {name:"parent",label:"Cartella principale",type:"select",value:f.parentId||"",options:folderOptions(f.id)},
      {name:"native",label:"Progetto ChatGPT collegato",type:"select",value:f.nativeProjectKey||"",options:nativeOptions()}
    ],async v=>{f.name=v.name;f.emoji=v.emoji||"📁";f.color=v.color||"#8bd9ad";f.parentId=v.parent||null;f.nativeProjectKey=v.native||null;await persist();},
    f.id==="inbox"?null:{label:"Elimina",callback:async()=>{
      if(!confirm("Eliminare questa cartella? Le chat e le attività verranno spostate in Inbox."))return;
      for (const c of store.chats) if(c.folderId===f.id)c.folderId="inbox";
      for (const t of store.tasks) if(t.folderId===f.id)t.folderId="inbox";
      for (const child of store.folders) if(child.parentId===f.id)child.parentId=f.parentId||null;
      store.folders=store.folders.filter(x=>x.id!==f.id);
      if(folderFilter===f.id){view="home";folderFilter=null;}
      await persist();closeForm();notify("Cartella eliminata (chat conservate).");
    }});
  }
  function editChat(id) {
    const c=store.chats.find(x=>x.id===id);if(!c)return;
    showForm("Organizza conversazione","Il contenuto della chat non viene modificato.",[
      {name:"title",label:"Titolo nella dashboard",value:c.title,required:true,maxlength:350},
      {name:"folder",label:"Cartella",type:"select",options:folderSelection(),value:c.folderId},
      {name:"tags",label:"Tag, separati da virgola",value:(c.tags||[]).join(", "),maxlength:450},
      {name:"note",label:"Nota personale",type:"textarea",value:c.note||""},
      {name:"moveNative",label:"Spostamento in ChatGPT",type:"select",options:[["local","Organizza solo nel Workspace"],["native","Apri la chat per spostarla anche nel Progetto"]]}
    ],async v=>{
      c.title=v.title;c.folderId=v.folder;c.tags=v.tags.split(",").map(s=>s.trim()).filter(Boolean).slice(0,15);c.note=v.note.slice(0,1500);
      const native=store.folders.find(f=>f.id===v.folder)?.nativeProjectKey;
      await persist();
      if(v.moveNative==="native"&&native){
        notify("Apri il menu della chat originale → Sposta nel progetto → scegli il Progetto collegato.");
        setTimeout(()=>openChat(c.url),500);
      }else if(v.moveNative==="native")notify("Questa cartella non è collegata a un Progetto ChatGPT.");
      else notify("Conversazione aggiornata nella dashboard.");
    },{label:"Rimuovi link",callback:async()=>{
      if(!confirm("Rimuovere il collegamento da Workspace? La chat originale resterà intatta."))return;
      store.chats=store.chats.filter(x=>x.id!==id);
      await persist();closeForm();notify("Collegamento rimosso.");
    }});
  }
  function wouldCreateTaskCycle(taskId,dependencyId){const seen=new Set();let id=dependencyId;while(id){if(id===taskId)return true;if(seen.has(id))return true;seen.add(id);id=store.tasks.find(x=>x.id===id)?.dependsOn||"";}return false;}
  function taskForm(id=null) {
    const t=store.tasks.find(x=>x.id===id) || {title:"",description:"",status:"todo",priority:"medium",due:"",folderId:"inbox"};
    showForm(id?"Modifica attività":"Nuova attività","Crea task collegati ai tuoi progetti.",[
      {name:"title",label:"Titolo",value:t.title,required:true,maxlength:250},
      {name:"description",label:"Descrizione",value:t.description,type:"textarea"},
      {name:"status",label:"Stato",type:"select",value:t.status,options:[["todo","Da fare"],["doing","In corso"],["done","Completato"]]},
      {name:"priority",label:"Priorità",type:"select",value:t.priority,options:[["low","Bassa"],["medium","Media"],["high","Alta"]]},
      {name:"due",label:"Scadenza (facoltativa)",type:"date",value:t.due},
      {name:"folderId",label:"Cartella",type:"select",value:t.folderId,options:folderSelection()},
      {name:"dependsOn",label:"Dipende dall'attività",type:"select",value:t.dependsOn||"",options:[["","Nessuna dipendenza"],...store.tasks.filter(x=>x.id!==id).map(x=>[x.id,x.title])]}
    ],async v=>{
      if(!v.title)return false;
      if(id){if(v.dependsOn&&wouldCreateTaskCycle(id,v.dependsOn))throw Error("La dipendenza creerebbe un ciclo.");Object.assign(t,v);}
      else store.tasks.unshift({id:uid(),...v});
      await persist();notify(id?"Attività aggiornata.":"Attività creata.");
    },!id?null:{label:"Elimina task",callback:async()=>{
      if(!confirm("Eliminare questa attività?"))return;
      store.tasks=store.tasks.filter(x=>x.id!==id);
      await persist();closeForm();notify("Attività eliminata.");
    }});
  }
  function downloadBackup() {
    const blob=new Blob([JSON.stringify({format:"cwm-v2",exportedAt:new Date().toISOString(),...store},null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob),anchor=E("a","");
    anchor.href=url;anchor.download="chatgpt-workspace-"+new Date().toISOString().slice(0,10)+".json";
    root.append(anchor);anchor.click();anchor.remove();
    setTimeout(()=>URL.revokeObjectURL(url),3000);
    notify("Backup esportato.");
  }
  async function importFile(file) {
    if(!file)return;
    if(file.size>8_000_000)throw Error("Il backup supera 8 MB.");
    const raw=JSON.parse(await file.text());
    const incoming=sanitize(raw);
    if(!confirm("Importare il backup? Sostituirà tutte le cartelle, i link e le attività locali."))return;
    store=incoming;await persist();notify("Backup importato.");
  }
  function toggle() {
    store.settings.enabled=!store.settings.enabled;
    chrome.storage.local.set({[KEY]:store});
    applyEnabled();if(store.settings.enabled)render();
  }
  root.addEventListener("click",async event=>{
    const target=event.target.closest("[data-act]");
    if(!target || !root.contains(target))return;
    const act=target.dataset.act,id=target.dataset.id;
    switch(act) {
      case "view":setView(target.dataset.view);if(target.dataset.view==="home"&&autoScanDue())setTimeout(()=>runScanner(true),9000);break;
      case "native":setView("chat");break;
      case "folder":setView("folder",id);break;
      case "new-folder":newFolder();break;
      case "edit-folder":editFolder(id);break;
      case "save":saveChat();break;
      case "open-chat":openChat(target.dataset.url);break;
      case "fav":{const c=store.chats.find(c=>c.id===id);if(c){c.favorite=!c.favorite;await persist();}break;}
      case "edit-chat":editChat(id);break;
      case "new-task":taskForm();break;
      case "edit-task":taskForm(id);break;
      case "import-visible":importVisible();break;
      case "run-scan":runScanner(false);break;
      case "import-exported":$("#cwm-conversations-input").click();break;
      case "history-permission":chrome.runtime.sendMessage({type:"CWM_OPEN_HISTORY_PERMISSION"}).then(r=>{if(!r?.ok)notify(r?.error||"Impossibile aprire l'autorizzazione");});break;
      case "copy-diagnostics":copyDiagnostics();break;
      case "cancel-scan":scanController?.abort();break;
      case "auto-scan":store.settings.autoScan=!store.settings.autoScan;await persist();notify(store.settings.autoScan?"Scansione giornaliera attiva.":"Scansione giornaliera disattivata.");break;
      case "native-new-project":openNativeProjectCreator("");break;
      case "import-one":{const found=nativeChats().find(c=>c.url===target.dataset.url);if(found)saveChat(found.url,found.title);break;}
      case "export":downloadBackup();break;
      case "import":$("#cwm-import-input").click();break;
      case "theme":store.settings.theme=store.settings.theme==="dark"?"light":"dark";await persist();break;
      case "disable":toggle();break;
      case "collapse":root.classList.toggle("cwm-minimized");target.title=root.classList.contains("cwm-minimized")?"Espandi sidebar":"Riduci sidebar";window.CWMNative?.apply(store.settings.enabled,view,root.classList.contains("cwm-minimized"));break;
      case "modal-close":closeForm();break;
      case "modal-extra":if($("#cwm-modal")._extra) await $("#cwm-modal")._extra();break;
    }
  });
  root.addEventListener("input",event=>{
    if(event.target.id!=="cwm-search")return;
    search=event.target.value;renderFolders();
    clearTimeout(renderTimer);
    renderTimer=setTimeout(()=>{if(view==="home"||view==="chat")setView("chats");else render();$("#cwm-search").focus();},110);
  });
  $("#cwm-import-input").addEventListener("change",async event=>{
    try {await importFile(event.target.files?.[0]);}catch(e){notify("Importazione fallita: "+e.message);}
    event.target.value="";
  });
  $("#cwm-conversations-input").addEventListener("change",async e=>{
    try{await importOfficialHistory(e.target.files?.[0]);}
    catch(err){notify("Importazione cronologia: "+err.message);}
    e.target.value="";
  });
  let dragging=null;
  root.addEventListener("dragstart",e=>{
    const card=e.target.closest("[data-drag-type]");
    if(card){dragging={type:card.dataset.dragType,id:card.dataset.id};e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain","cwm");return;}
    const folder=e.target.closest(".cwm-folder-row .cwm-nav-item[draggable]");
    if(folder){dragging={type:"folder",id:folder.dataset.id};e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain","cwm");}
  });
  root.addEventListener("dragover",e=>{
    if(!dragging)return;
    const row=e.target.closest(".cwm-folder-row"),board=e.target.closest(".cwm-board");
    if((row && ["chat","folder"].includes(dragging.type))||(board && dragging.type==="task")){e.preventDefault();e.dataTransfer.dropEffect="move";(row||board).classList.add("cwm-dragover");}
  });
  root.addEventListener("dragleave",e=>{
    const hover=e.target.closest(".cwm-dragover");
    if(hover&&!hover.contains(e.relatedTarget))hover.classList.remove("cwm-dragover");
  });
  root.addEventListener("drop",async e=>{
    if(!dragging)return;
    const row=e.target.closest(".cwm-folder-row"),board=e.target.closest(".cwm-board");
    if((row||board))e.preventDefault();
    if(row && dragging.type==="chat"){
      const c=store.chats.find(c=>c.id===dragging.id);
      if(c){c.folderId=row.dataset.folderId;await persist();notify("Chat spostata in "+folderName(c.folderId));}
    } else if(row && dragging.type==="folder"){
      const f=store.folders.find(f=>f.id===dragging.id),targetId=row.dataset.folderId;
      if(f&&f.id!=="inbox"&&f.id!==targetId&&!folderContains(f.id,targetId)){f.parentId=targetId;await persist();notify("Cartella spostata.");}
    } else if(board && dragging.type==="task"){
      const t=store.tasks.find(t=>t.id===dragging.id);
      if(t){t.status=board.dataset.status;await persist();notify("Stato attività aggiornato.");}
    }
    dragging=null;root.querySelectorAll(".cwm-dragover").forEach(n=>n.classList.remove("cwm-dragover"));
  });
  root.addEventListener("dragend",()=>{dragging=null;root.querySelectorAll(".cwm-dragover").forEach(n=>n.classList.remove("cwm-dragover"));});
  window.addEventListener("keydown",event=>{
    if(event.ctrlKey&&event.shiftKey&&event.key.toLowerCase()==="k"){event.preventDefault();toggle();return;}
    if(!store.settings.enabled)return;
    if(event.key==="Escape"&&!$("#cwm-modal").hidden){closeForm();return;}
    if(event.key==="/"&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&!["INPUT","TEXTAREA"].includes(document.activeElement?.tagName)&&!document.activeElement?.isContentEditable){
      event.preventDefault();$("#cwm-search").focus();
    }
  });
  chrome.runtime.onMessage.addListener(message=>{
    if(message?.type==="CWM_TOGGLE"){toggle();return;}
    if(message?.type==="CWM_DAILY_SCAN"){if(autoScanDue())setTimeout(()=>runScanner(true),1400);return;}
    if(message?.type==="CWM_RETRY_HISTORY_SCAN"){runScanner(false);return;}
    if(message?.type==="CWM_DEEP_SCAN_PROGRESS"){
      window.CWMDebugLab?.log("scan-progress",{
        phase:message.phase,step:message.current,index:message.index,total:message.total,
        projects:message.projects,chats:message.chats,path:message.path,
        method:message.method,urlFound:message.urlFound,attempts:message.attempts
      });
      scanProgress={text:message.phase==="starting"?"Cerco Progetti dal menu originale…":message.phase==="directory"?"Lettura della pagina Progetti…":
        message.phase==="complete"?"Scansione terminata":"Scansiono: "+(message.current||"Progetto"),
        info:(message.index||0)+"/"+(message.total||"?")+" progetti visitati · "+(message.chats||0)+" chat verificabili"};
      if(view==="sync"){
        const status=$("#cwm-sync-status");
        if(status)status.replaceChildren(E("b","",scanProgress.text),E("p","",scanProgress.info));
      }
      return;
    }
    if(message?.type==="CWM_DEEP_SCAN_COMPLETE"){
      chrome.storage.local.get("cwm-deep-scan-result").then(({["cwm-deep-scan-result"]:entry})=>mergeDeepScan(entry)).catch(console.warn)
        .finally(()=>{scanController=null;scanProgress=null;if(view==="sync")render();});
      return;
    }
  });
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==="local" && changes[KEY] && changes[KEY].newValue){
      try{store=sanitize(changes[KEY].newValue);render();}catch{/* ignore invalid external state */}
    }
  });
  (async function init(){
    try{
      const values=await chrome.storage.local.get([KEY,OLD_KEY]);
      store=values[KEY]?sanitize(values[KEY]):migrateOld(values[OLD_KEY]);
      if(!values[KEY])await chrome.storage.local.set({[KEY]:store});
    }catch(err){console.warn("[CWM] Local data could not be loaded",err);store=initial();}
    if(!["home","chat","chats","favorites","board","settings","discover","folder","graph","sync","lab"].includes(view))view="home";
    if(view==="folder"&&!folderFilter)view="home";
    render();
    try{
      const backlog=(await chrome.storage.local.get("cwm-deep-scan-result"))["cwm-deep-scan-result"];
      if(backlog && store.sync?.lastAppliedScanId!==backlog.id) await mergeDeepScan(backlog);
    }catch(error){console.warn("[CWM] Could not resume project import",error);}
    if(autoScanDue())setTimeout(()=>{if(autoScanDue())runScanner(true);},18000);
  })();
})();