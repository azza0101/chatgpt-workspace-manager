import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const source=p=>readFileSync(new URL("../extension/"+p,import.meta.url),"utf8");
const sandbox=source("sandbox-runner.js"),lab=source("debug-lab.js");
let reply=null, listener=null;
const parent={postMessage(m){reply=m}};
new Function("window","parent",sandbox)({addEventListener(type,fn){listener=fn}},parent);
await listener({source:parent,origin:"https://chatgpt.com",
 data:{type:"CWM_LAB_RUN",id:"t",nonce:"n",snapshot:{nodes:[{tag:"a"},{tag:"button"}]},
 code:"const links=snapshot.nodes.filter(n=>n.tag==='a');log('links',links.length);return links.length;"}});
assert.equal(reply.ok,true);assert.equal(reply.result,"1");assert.equal(reply.logs[0],"links 1");
reply=null;
await listener({source:parent,origin:"https://evil.invalid",
 data:{type:"CWM_LAB_RUN",id:"x",nonce:"n",snapshot:{nodes:[]},code:"return true;"}});
assert.equal(reply,null,"Untrusted origins must be blocked");
await listener({source:parent,origin:"https://chatgpt.com",
 data:{type:"CWM_LAB_RUN",id:"error",nonce:"n",snapshot:{},code:"throw Error('expected');"}});
assert.equal(reply.ok,false);assert.match(reply.error,/expected/);
const privateText="MY PRIVATE CHAT BODY";
const el={tagName:"A",textContent:privateText,
 getAttribute(k){return k==="href"?"/c/my-secret-id":null;},
 closest(){return null},getBoundingClientRect(){return {x:0,y:0,width:100,height:25}}};
const win={};
new Function("window","document","location","chrome","setTimeout","clearTimeout","console",lab)(
 win,{querySelectorAll(s){return s==="main a[href]"||s==="main a"?[el]:[]}},
 {pathname:"/c/secret-id",origin:"https://chatgpt.com"},
 {storage:{local:{async get(){return {}}}}},()=>0,()=>{},console);
const snap=win.CWMDebugLab.snapshot();
assert.equal(snap.nodes.length,1);assert.equal(snap.nodes[0].text,"");
assert.ok(!JSON.stringify(snap).includes(privateText));
assert.ok(!JSON.stringify(snap).includes("my-secret-id"));
assert.ok(!JSON.stringify(snap).includes("secret-id"));
assert.equal(win.CWMDebugLab.selectorProbe("main a").total,1);
console.log("PASS Debug Lab: sandbox JS, origins, safe snapshot and live DOM probes");
