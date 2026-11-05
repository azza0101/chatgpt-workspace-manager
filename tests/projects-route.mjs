import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const background=readFileSync(new URL("../extension/background.js",import.meta.url),"utf8");
const scanner=readFileSync(new URL("../extension/scanner.js",import.meta.url),"utf8");
class FakeURL {
  constructor(value,base="https://chatgpt.com/"){
    const input=String(value).startsWith("https://")?String(value):
      String(base).replace(/\/[^/]*$/,"/")+String(value).replace(/^\//,"");
    const match=/^(https?):\/\/([^/?#]+)(\/[^?#]*)?/.exec(input);
    if(!match)throw Error("Invalid URL fixture: "+input);
    this.protocol=match[1]+":";this.hostname=match[2];this.origin=match[1]+"://"+match[2];
    this.pathname=match[3]||"/";this.href=this.origin+this.pathname;
  }
}
const project={name:"APP REEL",key:"https://chatgpt.com/g/g-p-MOCK",url:"https://chatgpt.com/g/g-p-MOCK"};
let tab={id:3,url:"https://chatgpt.com/#cwm-scan",status:"complete"};
let navigationCalls=0,historyCalls=0,directoryScans=0;
const chrome={
 runtime:{onMessage:{addListener(){}},onInstalled:{addListener(){}},onStartup:{addListener(){}}},
 action:{onClicked:{addListener(){}}},alarms:{create(){},onAlarm:{addListener(){}}},
 permissions:{async contains(){return false}},
 history:{async search(){historyCalls++;return []}},
 storage:{local:{async set(){}}},
 tabs:{
   async query(){return []},
   async create(o){tab={id:3,url:o.url,status:"complete"};return tab},
   async get(){return tab},async update(_,o){tab.url=o.url;return tab},
   async remove(){tab.removed=true},
   async sendMessage(id,message){
     if(id===1)return {};
     if(message.type==="CWM_SCAN_IS_DIRECTORY")
       return {ok:true,result:{verified:new FakeURL(tab.url).pathname==="/projects"}};
     if(message.type==="CWM_SCAN_DIRECTORY_PAGE"){
       directoryScans++;return {ok:true,result:{verified:true,projects:[project],warnings:[]}};
     }
     if(message.type==="CWM_SCAN_PROJECT_PAGE")
       return {ok:true,result:{chats:[{url:"https://chatgpt.com/c/MOCK",title:"Chat test",
         confidence:"project-main",projectKey:project.key}],warnings:[]}};
     if(message.type==="CWM_SCAN_FIND_DIRECTORY"){
       navigationCalls++;throw Error("Native navigation must not be required for /projects");
     }
     return {};
   }
 }
};
const bridge={};
new Function("chrome","URL","setTimeout","console","bridge",
  background+";bridge.deepScan=deepScan;")(
    chrome,FakeURL,callback=>{callback();return 0},{warn(){},error(){}},bridge);
const result=await bridge.deepScan({id:"test-route",originTabId:1,
  homeUrl:"https://chatgpt.com/",startedAt:"fixture",cancelled:false,listUrl:null});
assert.equal(result.projects.length,1);
assert.equal(result.chats.length,1);
assert.equal(result.directoryUrl,"https://chatgpt.com/projects");
assert.equal(result.chats[0].projectKey,project.key);
assert.equal(directoryScans,1);
assert.equal(historyCalls,0);
assert.equal(navigationCalls,0);
assert.equal(tab.removed,true);

const heading={textContent:"Progetti",children:[],closest(){return null},
 getBoundingClientRect(){return {bottom:50}}};
const col={textContent:"Nome",children:[],closest(){return null}};
const anchor={href:project.url,textContent:"APP REEL",getAttribute(){return null},
 closest(){return null},querySelector(){return null}};
const row={textContent:"APP REEL",children:[],closest(){return null},
 querySelector(sel){return sel==='a[href]'?anchor:null},getAttribute(){return null}};
const main={getClientRects(){return [1]},querySelector(){return null},querySelectorAll(sel){
 if(sel==='h1,h2,[role="heading"]')return [heading];
 if(sel==='th,[role=columnheader],span,div')return [col];
 if(sel==='a[href*="g-p-"],[role="row"],tr')return [row];
 if(sel==='tr,[role="row"],[data-testid*="project-row"],[data-testid*="project-item"]')return [row];
 if(sel==='a[href]')return [anchor];
 return [];
}};
const document={querySelectorAll(sel){return sel==='main,[role="main"]'?[main]:[]},
 body:main,scrollingElement:{scrollTop:0,scrollHeight:400,clientHeight:380,isConnected:true}};
const frame={name:""},runtimeChrome={runtime:{onMessage:{addListener(){}}}};
new Function("window","document","location","chrome","setTimeout","clearTimeout",
 "getComputedStyle","DOMException","URL",scanner)(
  frame,document,{origin:"https://chatgpt.com",pathname:"/projects",
    href:"https://chatgpt.com/projects",hash:""},runtimeChrome,
    callback=>{callback();return 0},()=>{},()=>({overflowY:"visible",cursor:"pointer"}),Error,FakeURL);
assert.equal(frame.CWMScanner.hasDirectoryHeading(),true);
const parsed=await frame.CWMScanner.scanProjectDirectory({});
assert.equal(parsed.verified,true);
assert.equal(parsed.projects.length,1);
assert.equal(parsed.projects[0].name,"APP REEL");
console.log("PASS canonical /projects direct scan and native h2 Project directory fixtures");
