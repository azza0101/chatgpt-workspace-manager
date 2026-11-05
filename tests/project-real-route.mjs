import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const background=readFileSync(new URL("../extension/background.js",import.meta.url),"utf8");
const scanner=readFileSync(new URL("../extension/scanner.js",import.meta.url),"utf8");
class U {
 constructor(v,b="https://chatgpt.com/"){
  const s=String(v).startsWith("http")?v:String(b).replace(/\/$/,"")+String(v);
  const m=/^(https?):\/\/([^/?#]+)(\/[^?#]*)?/.exec(s);if(!m)throw Error("bad URL");
  this.protocol=m[1]+":";this.hostname=m[2];this.origin=m[1]+"://"+m[2];
  this.pathname=m[3]||"/";this.href=this.origin+this.pathname;
 }
}
const actual="https://chatgpt.com/g/g-p-EXAMPLE/project";
const matchPage=new Function("URL",background.slice(background.indexOf("const pageUrl="),
 background.indexOf("function sleep("))+"return pageUrl;")(U);
assert.equal(matchPage(actual),actual);
assert.equal(matchPage("https://chatgpt.com/g/g-p-EXAMPLE"),"https://chatgpt.com/g/g-p-EXAMPLE");
assert.equal(matchPage(actual+"/extra"),null);
assert.equal(matchPage("https://wrong.test/g/g-p-EXAMPLE/project"),null);
const getProjectUrl=new Function("URL","location",scanner.slice(scanner.indexOf("  function exactProjectUrl("),
 scanner.indexOf("  function hasDirectoryHeading("))+"return exactProjectUrl;")(U,{origin:"https://chatgpt.com"});
assert.equal(getProjectUrl(actual),actual);
let worker=null,calls=0,closed=false;
const row={name:"APP REEL",key:"unresolved:app reel",url:null,source:"visual-row"};
const chrome={runtime:{onMessage:{addListener(){}},onInstalled:{addListener(){}},onStartup:{addListener(){}}},
 action:{onClicked:{addListener(){}}},alarms:{create(){},onAlarm:{addListener(){}}},
 storage:{local:{async set(){}}},
 scripting:{async executeScript(){worker.url=actual+"#cwm-scan";return [{frameId:0,result:{clicked:true,via:"main-world-react-handler",role:"presentation",tag:"div"}}]}},
 tabs:{async query(){return []},async create(o){worker={id:5,url:o.url,status:"complete"};return worker},
  async update(id,o){worker.url=o.url;return worker},async get(){return worker},
  async remove(){closed=true},
  async sendMessage(id,msg){
   if(id===1)return {};
   if(msg.type==="CWM_SCAN_DIRECTORY_PAGE")return {ok:true,result:{verified:true,projects:[row],warnings:[]}};
   if(msg.type==="CWM_SCAN_PROJECT_PAGE"){
    calls++;assert.equal(msg.project.url,actual);
    return {ok:true,result:{chats:[{url:"https://chatgpt.com/g/g-p-EXAMPLE/c/chat1",
     projectKey:msg.project.key,confidence:"project-main",title:"Inside"}],warnings:[]}};
   }
   return {ok:true,result:{verified:true}};
  }}
};
const bridge={};
new Function("chrome","URL","setTimeout","console","bridge",background+"bridge.deepScan=deepScan;")(
 chrome,U,fn=>{fn();return 0},{warn(){},error(){}},bridge);
const scan=await bridge.deepScan({id:"case",originTabId:1,homeUrl:"https://chatgpt.com/",startedAt:"",cancelled:false});
assert.equal(scan.projects[0].url,actual);
assert.equal(scan.chats.length,1);assert.equal(scan.chats[0].projectKey,actual);
assert.equal(calls,1);assert.equal(closed,true);
assert.equal(scan.trace.find(e=>e.event==="project-opened").attempts[0].observedPath,"/g/g-p-[id]/project");
// Scanner must accept URL without attributing unrelated sidebar chats.
const a={href:"https://chatgpt.com/g/g-p-EXAMPLE/c/chat1",textContent:"Inside",getAttribute(){return null},closest(){return null}};
const main={getClientRects(){return [1]},querySelectorAll(q){return q==='a[href*="/c/"]'?[a]:[]}};
const scroll={top:0,scrollHeight:350,clientHeight:325,isConnected:true,
 get scrollTop(){return this.top},set scrollTop(v){this.top=Math.max(0,Math.min(v,this.scrollHeight-this.clientHeight))}};
const doc={body:main,querySelectorAll(q){return q==='main,[role="main"]'?[main]:[]},scrollingElement:scroll};
const win={name:""};
new Function("window","document","location","chrome","setTimeout","clearTimeout","getComputedStyle","DOMException","URL",scanner)(
 win,doc,{pathname:"/g/g-p-EXAMPLE/project",href:actual,origin:"https://chatgpt.com",hash:""},
 {runtime:{onMessage:{addListener(){}}}},fn=>{fn();return 0},()=>{},()=>({overflowY:"visible"}),Error,U);
const own=await win.CWMScanner.scanProjectPage({project:{name:"APP REEL",url:actual,key:actual}});
assert.equal(own.chats.length,1);
assert.equal(own.chats[0].projectKey,actual);
assert.equal(own.warnings.length,0);
assert.equal(own.limited,false);
console.log("PASS actual /g/g-p-id/project route, full scan and project-owned chat");
