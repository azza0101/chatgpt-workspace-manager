/* CWM v0.3: Graph visualizations without external dependencies */
(() => {
"use strict";
const NS="http://www.w3.org/2000/svg";
const make=(tag,attrs={},label=null)=>{const el=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));if(label!==null)el.textContent=String(label);return el;};
const color=c=>/^#[0-9a-f]{6}$/i.test(c||"")?c:"#8bd9ad";
const cut=(v,n=25)=>{const x=String(v||"");return x.length>n?x.slice(0,n-1)+"…":x;};
function base(w,h){const outer=document.createElement("div");outer.className="cwm-graph-scroller";const svg=make("svg",{viewBox:"0 0 "+w+" "+h,width:w,height:h,role:"img","aria-label":"Vista a nodi"});svg.classList.add("cwm-graph-svg");outer.append(svg);return {outer,svg};}
function edge(svg,x1,y1,x2,y2,c="#425950",dashed=false){const mid=(x1+x2)/2;svg.append(make("path",{d:"M"+x1+","+y1+" C"+mid+","+y1+" "+mid+","+y2+" "+x2+","+y2,fill:"none",stroke:c,"stroke-width":2,"stroke-dasharray":dashed?"5 5":"none"}));}
function node(svg,p,label,subtitle,c,icon,open){
const g=make("g",{class:"cwm-graph-node",tabindex:0,role:"button","aria-label":label+" "+subtitle});
g.append(make("rect",{x:p.x,y:p.y,width:p.width||212,height:p.height||72,rx:13,fill:"#1b2b2b",stroke:"#466154"}));
g.append(make("rect",{x:p.x+10,y:p.y+12,width:5,height:(p.height||72)-24,rx:3,fill:color(c)}));
g.append(make("text",{x:p.x+27,y:p.y+28,fill:"#edf8ef","font-size":13,"font-weight":700,"font-family":"Inter,system-ui"},cut((icon||"")+" "+label)));
g.append(make("text",{x:p.x+27,y:p.y+48,fill:"#95b2a5","font-size":11,"font-family":"Inter,system-ui"},cut(subtitle,31)));
g.addEventListener("click",open);g.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();open();}});
svg.append(g);
}
function folderGraph(folders,chats,tasks,onOpen){
const ids=new Set(folders.map(f=>f.id)),children=new Map(),positions=new Map(),visiting=new Set(),counts=new Map();let maxDepth=0;
folders.forEach(f=>children.set(f.id,[]));folders.forEach(f=>{if(f.parentId&&ids.has(f.parentId)&&f.parentId!==f.id)children.get(f.parentId).push(f);});
function walk(f,d){if(visiting.has(f.id))return;visiting.add(f.id);const i=counts.get(d)||0;counts.set(d,i+1);positions.set(f.id,{x:37+d*275,y:37+i*110,width:212});maxDepth=Math.max(d,maxDepth);(children.get(f.id)||[]).forEach(c=>walk(c,d+1));}
folders.filter(f=>!f.parentId||!ids.has(f.parentId)||f.parentId===f.id).forEach(f=>walk(f,0));folders.forEach(f=>{if(!positions.has(f.id))walk(f,0);});
const rows=Math.max(1,...counts.values()),{outer,svg}=base(Math.max(690,330+(maxDepth+1)*275),Math.max(270,55+rows*110));
folders.forEach(f=>{const p=positions.get(f.id),q=positions.get(f.parentId);if(p&&q)edge(svg,q.x+212,q.y+36,p.x,p.y+36,color(f.color));});
folders.forEach(f=>{const p=positions.get(f.id);if(!p)return;const c=chats.filter(x=>x.folderId===f.id).length,t=tasks.filter(x=>x.folderId===f.id).length;node(svg,p,f.name,c+" chat · "+t+" attività"+(f.source==="chatgpt"?" · GPT":""),f.color,f.emoji||"📁",()=>onOpen(f.id));});
return outer;
}
function workflowGraph(tasks,folders,onOpen){
const columns=[["todo","Da fare"],["doing","In corso"],["done","Completati"]],rows=Math.max(1,...columns.map(c=>tasks.filter(t=>t.status===c[0]).length));
const h=128+rows*110,{outer,svg}=base(995,h),positions=new Map();
columns.forEach(([id,label],column)=>{const x=24+column*325;svg.append(make("rect",{x,y:18,width:300,height:h-37,rx:15,fill:"#142322",stroke:"#30453f"}));svg.append(make("text",{x:x+17,y:49,fill:"#a8cbbb","font-size":15,"font-weight":700},label));
tasks.filter(t=>t.status===id).forEach((t,i)=>positions.set(t.id,{x:x+17,y:74+i*110,width:266,height:72}));});
tasks.forEach(t=>{const from=positions.get(t.dependsOn),to=positions.get(t.id);if(from&&to)edge(svg,from.x+266,from.y+35,to.x,to.y+35,"#d8b07d",true);});
tasks.forEach(t=>{const p=positions.get(t.id);if(!p)return;const f=folders.find(f=>f.id===t.folderId);node(svg,p,t.title,f?.name||"Inbox",t.status==="done"?"#8bd9ad":t.status==="doing"?"#c5a3e9":"#f2bd83","☑",()=>onOpen(t.id));});
return outer;
}
window.CWMGraph={folderGraph,workflowGraph};
})();