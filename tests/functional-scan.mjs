import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=name=>readFileSync(new URL("../extension/"+name+".js",import.meta.url),"utf8");
const sources={background:source("background"),scanner:source("scanner"),skin:source("skin")};

const suite=async ({background,scanner,skin})=>{
  class FakeURL{
    constructor(value,base="https://chatgpt.com"){
      const s=String(value).startsWith("http")?String(value):String(base).replace(/\/$/,"")+String(value);
      const m=/^(https?):\/\/([^/?#]+)(\/[^?#]*)?/.exec(s);
      if(!m)throw Error("Bad test URL: "+s);
      this.protocol=m[1]+":";this.hostname=m[2];this.origin=m[1]+"://"+m[2];this.pathname=m[3]||"/";this.href=this.origin+this.pathname;
    }
  }
  const quickTimer=fn=>{fn();return 0}, fakeConsole={warn(){},error(){}};
  // Fixture: directory and two canonical project pages reached without user navigation.
  let tab,stored=null,listener=null;
  const projects=[{name:"APP REEL",key:"https://chatgpt.com/g/g-p-111",url:"https://chatgpt.com/g/g-p-111"},
    {name:"KURA VIAGGI",key:"https://chatgpt.com/g/g-p-222",url:"https://chatgpt.com/g/g-p-222"}];
  const chrome={runtime:{onMessage:{addListener:f=>listener=f},onInstalled:{addListener(){}},onStartup:{addListener(){}}},
    action:{onClicked:{addListener(){}}},alarms:{create(){},onAlarm:{addListener(){}}},
    tabs:{async create(o){tab={id:20,url:o.url,status:"complete"};return tab;},
      async get(){return tab;},async update(_id,o){
        if(new FakeURL(o.url).pathname==="/projects")throw Error("Route /projects unavailable in fallback fixture");
        tab.url=o.url;return tab;
      },
      async remove(){tab.removed=true;},
      async sendMessage(id,msg){
        if(id===1)return {};
        if(msg.type==="CWM_SCAN_FIND_DIRECTORY"){tab.url="https://chatgpt.com/gpts#cwm-scan";return {ok:true,result:{clicked:true}};}
        if(msg.type==="CWM_SCAN_IS_DIRECTORY")return {ok:true,result:{verified:new FakeURL(tab.url).pathname==="/gpts"}};
        if(msg.type==="CWM_SCAN_DIRECTORY_PAGE")return {ok:true,result:{verified:true,projects,warnings:[]}};
        if(msg.type==="CWM_SCAN_PROJECT_PAGE")return {ok:true,result:{chats:[
          {url:"https://chatgpt.com/c/"+msg.project.name.replace(/\W/g,""),title:"Conversation",
            projectKey:msg.project.key,confidence:"project-main"}],warnings:[]}};
        throw Error("Unexpected message: "+msg.type);
      }},
    storage:{local:{async set(obj){stored=obj;}}}
  };
  const bridge={};
  new Function("chrome","URL","setTimeout","console","bridge",
    background+";bridge.deepScan=deepScan;")(chrome,FakeURL,quickTimer,fakeConsole,bridge);
  let response=null;
  listener({type:"CWM_SCAN_ALL_PROJECTS"},{tab:{id:1},url:"https://chatgpt.com/c/existing"},r=>response=r);
  assert.equal(response?.ok,true,"starting from a native chat must succeed");
  for(let k=0;k<300&&!stored;k++)await Promise.resolve();
  const result=stored?.["cwm-deep-scan-result"]?.result;
  assert.equal(result?.projects.length,2);
  assert.equal(result?.chats.length,2);
  assert.equal(result?.directoryUrl,"https://chatgpt.com/gpts");
  assert.equal(result?.chats[0].projectKey,projects[0].key);
  assert.equal(result?.chats[1].projectKey,projects[1].key);
  assert.equal(tab.removed,true,"temporary browser tab must be cleaned up");

  // Screenshot-style directory: clickable rows with no <a href>.
  const location={origin:"https://chatgpt.com",pathname:"/gpts",href:"https://chatgpt.com/gpts",hash:""};
  const bounding=(height=50,left=160,width=850)=>({left,width,height,top:145,bottom:145+height});
  const heading={textContent:"Progetti",getBoundingClientRect:()=>({bottom:70})},
    header={textContent:"Nome",children:[],closest:()=>null};
  function leaf(label,url){
    const open=()=>{location.pathname=url;location.href=location.origin+url;};
    const row={tagName:"DIV",onclick:open,matches(){return false},closest(){return null},parentElement:null,
      getBoundingClientRect:()=>bounding(),querySelector:s=>s.startsWith("svg")?{}:null,getAttribute:()=>null,
      click:open};
    const word={tagName:"SPAN",textContent:label,children:[],parentElement:row,
      getBoundingClientRect:()=>bounding(18,185,125),getClientRects:()=>[{}],
      getAttribute:()=>null,closest:()=>null,click:open};
    return word;
  }
  const words=[leaf("APP REEL","/g/g-p-111"),leaf("KURA VIAGGI","/g/g-p-222")];
  const main={getClientRects:()=>[{}],querySelector:s=>s==="h1"||s.includes("h1,[role=heading]")?heading:null,
    querySelectorAll:s=>s==='h1,h2,[role="heading"]'?[heading]:s.includes("th,[role=columnheader]")?[header]:
      ["span,p,div,a,strong,h2,h3","span,p,h2,h3,div,a,strong"].includes(s)?words:
      s==='a,[role="row"],tr'?words:[]};
  const document={querySelectorAll:s=>s==='main,[role="main"]'?[main]:[],
    querySelector:s=>s==="main"?main:null,
    scrollingElement:{scrollTop:0,scrollHeight:575,clientHeight:400,isConnected:true}};
  const win={},fakeChrome={runtime:{onMessage:{addListener(){}}}};
  new Function("window","document","location","chrome","setTimeout","clearTimeout","getComputedStyle","DOMException","URL",
    scanner)(win,document,location,fakeChrome,quickTimer,()=>{},()=>({overflowY:"visible",cursor:"pointer"}),Error,FakeURL);
  const parsed=await win.CWMScanner.scanProjectDirectory({});
  assert.equal(parsed.projects.length,2,"non-anchor rows must be detected");
  assert.equal(parsed.projects[0].name,"APP REEL");
  const chosen=win.CWMScanner.openDirectoryEntry("APP REEL");
  assert.equal(chosen.clicked,true);
  await Promise.resolve();
  assert.equal(location.pathname,"/g/g-p-111","clicking row must open correct native project");


  // A global sidebar conversation must not be attributed to the active Project.
  const inside={href:"https://chatgpt.com/c/project-own",textContent:"Project chat",getAttribute(){return null},closest(){return null}};
  const outside={href:"https://chatgpt.com/c/global-other",textContent:"Global chat",getAttribute(){return null},closest(){return null}};
  const subMain={getClientRects:()=>[{}],querySelector(){return null},querySelectorAll:q=>q==='a[href*="/c/"]'?[inside]:[]};
  const subDoc={querySelectorAll:q=>q==='main,[role="main"]'?[subMain]:q==='a[href*="/c/"]'?[inside,outside]:[],
    querySelector(){return null},scrollingElement:{scrollTop:0,scrollHeight:520,clientHeight:430,isConnected:true}};
  const subLoc={origin:"https://chatgpt.com",pathname:"/g/g-p-111",href:"https://chatgpt.com/g/g-p-111",hash:""};
  const subWin={};
  new Function("window","document","location","chrome","setTimeout","clearTimeout","getComputedStyle","DOMException","URL",
    scanner)(subWin,subDoc,subLoc,fakeChrome,quickTimer,()=>{},()=>({overflowY:"visible",cursor:"pointer"}),Error,FakeURL);
  const detail=await subWin.CWMScanner.scanProjectPage({project:projects[0]});
  assert.equal(detail.chats.length,1,"project scan should ignore unrelated global sidebar links");
  assert.equal(detail.chats[0].title,"Project chat");
  assert.equal(detail.chats[0].projectKey,projects[0].key);

  // A duplicated scan must preserve local metadata and not create duplicates.
  const first=skin.indexOf("  async function mergeDeepScan(entry){");
  const last=skin.indexOf("  async function runScanner(",first);
  assert.ok(first>=0&&last>first);
  const snippet=skin.slice(first,last);
  const state={folders:[{id:"inbox",name:"Inbox"}],chats:[
      {id:"existing",url:"https://chatgpt.com/c/existing",title:"Existing",folderId:"inbox",favorite:true,note:"keep"}],
    tasks:[],sync:{}};
  let writes=0,counter=0;
  const merge=new Function("store","safeUrl","isChatUrl","uid","persist","notify","window",snippet+"return mergeDeepScan;")(
    state,v=>v.startsWith("https://chatgpt.com/")?v:null,v=>/\/c\/[^/]+/.test(v),
    ()=>"id-"+(++counter),async()=>{writes++},()=>{},{CWMDebugLab:{log(){}}});
  const entry={id:"scan-test-1",result:{projects:[projects[0]],chats:[
    {url:"https://chatgpt.com/c/existing",title:"Existing",projectKey:projects[0].key,confidence:"project-main"},
    {url:"https://chatgpt.com/c/new",title:"New",projectKey:projects[0].key,confidence:"project-main"}],
    details:[{name:"APP REEL",status:"scanned",chats:2}],warnings:[]}};
  await merge(entry);await merge(entry);
  assert.equal(state.chats.length,2,"scan imports only one new chat");
  assert.equal(state.chats.find(x=>x.id==="existing").favorite,true);
  assert.equal(state.chats.find(x=>x.id==="existing").note,"keep");
  assert.equal(state.chats.find(x=>x.id==="existing").nativeProjectKey,projects[0].key);
  assert.equal(writes,1,"scan merge is idempotent");
  return "PASS functional scanner + coordinator + storage merge fixtures";
};
console.log(await suite(sources));
