import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const scanner=readFileSync(new URL("../extension/scanner.js",import.meta.url),"utf8");
const background=readFileSync(new URL("../extension/background.js",import.meta.url),"utf8");
class FakeURL{
 constructor(v,base="https://chatgpt.com"){
  const s=String(v).startsWith("http")?String(v):String(base).replace(/\/$/,"")+String(v);
  const m=/^(https?):\/\/([^/?#]+)(\/[^?#]*)?/.exec(s);
  if(!m)throw Error("Invalid fake URL");
  this.protocol=m[1]+":";this.hostname=m[2];this.origin=m[1]+"://"+m[2];
  this.pathname=m[3]||"/";this.href=this.origin+this.pathname;
 }
}
const loc={origin:"https://chatgpt.com",pathname:"/projects",href:"https://chatgpt.com/projects",hash:""};
const rect=(left,width,height)=>({left,width,height,top:120,bottom:120+height});
function row(title,time,url){
 const go=()=>{loc.pathname=url;loc.href=loc.origin+url;};
 const parent={tagName:"DIV",onclick:go,matches(){return false},parentElement:null,
  getAttribute(){return null},getBoundingClientRect(){return rect(155,1000,53)},
  querySelector(q){return q.startsWith("svg")?{}:null},click:go};
 const leaf=(txt,x,click)=>({tagName:"SPAN",textContent:txt,children:[],parentElement:parent,
  getAttribute(){return null},closest(){return null},
  getBoundingClientRect(){return rect(x,120,18)},getClientRects(){return [{}]},click});
 return {title:leaf(title,190,go),time:leaf(time,1008,()=>{throw Error("Timestamp clicked")})};
}
const rows=[row("APP REEL","1 m","/g/g-p-APP"),row("KURA VIAGGI","3 s","/g/g-p-KURA")];
const main={getClientRects(){return [{}]},querySelector(){return null},querySelectorAll(q){
 if(q==="span,p,div,a,strong,h2,h3"||q==="span,p,h2,h3,div,a,strong")return rows.flatMap(r=>[r.title,r.time]);
 if(q==='h1,h2,[role="heading"]')return [{textContent:"Progetti",closest(){return null}}];
 if(q.includes("th,[role=columnheader]"))return [{textContent:"Nome",children:[],closest(){return null}}];
 return [];
}};
const doc={body:main,querySelectorAll(q){return q==='main,[role="main"]'?[main]:[]},
 scrollingElement:{scrollTop:0,scrollHeight:455,clientHeight:410,isConnected:true}};
const win={name:""};
new Function("window","document","location","chrome","setTimeout","clearTimeout",
 "getComputedStyle","DOMException","URL",scanner)(
 win,doc,loc,{runtime:{onMessage:{addListener(){}}},storage:{local:{async get(){return {}}}}},
 fn=>{fn();return 0},()=>{},()=>({cursor:"pointer",overflowY:"visible"}),Error,FakeURL);
const found=await win.CWMScanner.scanProjectDirectory({});
assert.deepEqual(found.projects.map(p=>p.name),["APP REEL","KURA VIAGGI"]);
assert.equal(found.projects.every(p=>p.url===null),true);
assert.equal(win.CWMScanner.openDirectoryEntry("APP REEL").clicked,true);
await Promise.resolve();
assert.equal(loc.pathname,"/g/g-p-APP");
loc.pathname="/projects";loc.href=loc.origin+"/projects";
assert.equal(win.CWMScanner.openDirectoryEntry("KURA VIAGGI","ancestor").clicked,true);
await Promise.resolve();
assert.equal(loc.pathname,"/g/g-p-KURA");

let worker=null,events=[];
const browser={runtime:{onMessage:{addListener(){}},onInstalled:{addListener(){}},onStartup:{addListener(){}}},
 action:{onClicked:{addListener(){}}},alarms:{create(){},onAlarm:{addListener(){}}},
 storage:{local:{async set(){}}},tabs:{
  async query(){return []},async create(o){worker={id:4,url:o.url,status:"complete"};return worker},
  async get(){return worker},async update(_,o){worker.url=o.url;return worker},
  async remove(){worker.closed=true},
  async sendMessage(id,msg){
   if(id===1)return {};
   if(msg.type==="CWM_SCAN_DIRECTORY_PAGE")return {ok:true,result:{verified:true,projects:found.projects,warnings:[]}};
   if(msg.type==="CWM_SCAN_OPEN_DIRECTORY_ENTRY"){
    events.push([msg.name,msg.strategy]);
    if(msg.name==="APP REEL"&&msg.strategy==="handler")
      worker.url="https://chatgpt.com/g/g-p-APP#cwm-scan";
    if(msg.name==="KURA VIAGGI"&&msg.strategy==="ancestor")
      worker.url="https://chatgpt.com/g/g-p-KURA#cwm-scan";
    if(msg.name==="KURA VIAGGI"&&msg.strategy==="handler")
      return {ok:true,result:{clicked:false,reason:"No React handler in this fixture"}};
    return {ok:true,result:{clicked:true,via:msg.strategy==="handler"?"react-row-handler":
      msg.strategy==="ancestor"?"row-container":"project-title",tag:"div"}};
   }
   if(msg.type==="CWM_SCAN_PROJECT_PAGE")return {ok:true,result:{chats:[{
     url:"https://chatgpt.com/c/"+(msg.project.name==="APP REEL"?"app-chat":"kura-chat"),
     title:"Chat test",confidence:"project-main",projectKey:msg.project.key}],warnings:[]}};
   return {ok:true,result:{verified:true}};
  }
 }};
const bridge={};
new Function("chrome","URL","setTimeout","console","bridge",
 background+"bridge.deepScan=deepScan;")(
 browser,FakeURL,fn=>{fn();return 0},{warn(){},error(){}},bridge);
const output=await bridge.deepScan({id:"fixture",originTabId:1,homeUrl:"https://chatgpt.com/",
 startedAt:"fixture",listUrl:null,cancelled:false});
assert.equal(output.projects.length,2);
assert.equal(output.chats.length,2);
assert.deepEqual(output.projects.map(p=>p.key),[
 "https://chatgpt.com/g/g-p-APP","https://chatgpt.com/g/g-p-KURA"]);
assert.equal(output.chats[0].projectKey,output.projects[0].key);
assert.equal(output.chats[1].projectKey,output.projects[1].key);
assert.deepEqual(events,[["APP REEL","handler"],["KURA VIAGGI","handler"],
 ["KURA VIAGGI","leaf"],["KURA VIAGGI","ancestor"]]);
assert.equal(output.trace.filter(x=>x.event==="project-opened").length,2);
assert.equal(worker.closed,true);
console.log("PASS linkless project rows, dates filtered, click fallback and internal chats associated");
