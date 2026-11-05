import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const background=readFileSync(new URL("../extension/background.js",import.meta.url),"utf8");
const part=background.slice(background.indexOf("function clickNativeProjectInMainWorld("),background.indexOf("async function invokeNativeProjectClick("));
assert.ok(part.includes('role")==="presentation"'));
let nav=0;
const main={querySelectorAll(){return [title]}},r=(w,h)=>({width:w,height:h});
const row={tagName:"DIV",parentElement:main,getBoundingClientRect(){return r(995,70)},
 getAttribute(k){return k==="role"?"presentation":null},onclick(){nav++},click(){this.onclick()}};
const div2={parentElement:row,getBoundingClientRect(){return r(771,28)},getAttribute(){return null},onclick:null};
const div1={parentElement:div2,getBoundingClientRect(){return r(94,24)},getAttribute(){return null},onclick:null};
const title={textContent:"APP REEL",children:[],parentElement:div1,getClientRects(){return [{}]}};
const click=new Function("document","location","console",part+"return clickNativeProjectInMainWorld;")(
 {querySelector(){return main}},{pathname:"/projects"},{warn(){}});
const output=click("APP REEL");await Promise.resolve();
assert.equal(output.clicked,true);assert.equal(output.role,"presentation");assert.equal(nav,1);
assert.equal(click("MISSING").clicked,false);
class FakeURL{
 constructor(v,base="https://chatgpt.com/"){
  const str=String(v).startsWith("http")?String(v):String(base).replace(/\/$/,"")+String(v);
  const match=/^(https?):\/\/([^/?#]+)(\/[^?#]*)?/.exec(str);
  if(!match)throw Error("URL fixture invalid");
  this.protocol=match[1]+":";this.hostname=match[2];this.origin=match[1]+"://"+match[2];
  this.pathname=match[3]||"/";this.href=this.origin+this.pathname;
 }
}
const project={name:"APP REEL",key:"unresolved:app reel",url:null,source:"visual-row"};
let tab=null,mainCalls=0,isolatedCalls=0,closed=false;
const chrome={
 runtime:{onMessage:{addListener(){}},onStartup:{addListener(){}},onInstalled:{addListener(){}}},
 action:{onClicked:{addListener(){}}},alarms:{create(){},onAlarm:{addListener(){}}},
 storage:{local:{async set(){}}},
 scripting:{async executeScript(opts){
  mainCalls++;assert.equal(opts.world,"MAIN");assert.deepEqual(opts.args,["APP REEL"]);
  assert.equal(opts.target.tabId,8);assert.equal(opts.func.name,"clickNativeProjectInMainWorld");
  tab.url="https://chatgpt.com/g/g-p-REAL#cwm-scan";
  return [{frameId:0,result:{clicked:true,via:"main-world-react-handler",role:"presentation",tag:"div"}}];
 }},
 tabs:{
  async query(){return []},async create(o){tab={id:8,url:o.url,status:"complete"};return tab},
  async get(){return tab},async update(id,o){tab.url=o.url;return tab},async remove(){closed=true},
  async sendMessage(id,m){
   if(id===1)return {};
   if(m.type==="CWM_SCAN_DIRECTORY_PAGE")return {ok:true,result:{verified:true,projects:[project],warnings:[]}};
   if(m.type==="CWM_SCAN_OPEN_DIRECTORY_ENTRY"){
    isolatedCalls++;throw Error("Should not invoke isolated world");
   }
   if(m.type==="CWM_SCAN_PROJECT_PAGE")return {ok:true,result:{chats:[{
    url:"https://chatgpt.com/c/APPCHAT",title:"Owned chat",
    confidence:"project-main",projectKey:m.project.key}],warnings:[]}};
   return {ok:true,result:{verified:true}};
  }
 }
};
const bridge={};
new Function("chrome","URL","setTimeout","console","bridge",background+"bridge.deepScan=deepScan;")(
 chrome,FakeURL,cb=>{cb();return 0},{warn(){},error(){}},bridge);
const scan=await bridge.deepScan({id:"test",originTabId:1,homeUrl:"https://chatgpt.com/",startedAt:"now",cancelled:false});
assert.equal(mainCalls,1);assert.equal(isolatedCalls,0);
assert.equal(scan.projects.length,1);assert.equal(scan.chats.length,1);
assert.equal(scan.chats[0].projectKey,"https://chatgpt.com/g/g-p-REAL");
assert.equal(scan.trace.find(x=>x.event==="project-opened").attempts[0].role,"presentation");
assert.equal(closed,true);
console.log("PASS MAIN-world click and background scan fixture");
