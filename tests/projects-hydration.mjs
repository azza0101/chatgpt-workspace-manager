import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const scanner=readFileSync(new URL("../extension/scanner.js",import.meta.url),"utf8");
let ticks=0;
class FakeURL{
 constructor(value,base="https://chatgpt.com"){const src=String(value).startsWith("http")?String(value):String(base).replace(/\/$/,"")+String(value);
  const m=/^(https?):\/\/([^/?#]+)(\/[^?#]*)?/.exec(src);if(!m)throw Error("Bad URL");
  this.protocol=m[1]+":";this.hostname=m[2];this.origin=m[1]+"://"+m[2];this.pathname=m[3]||"/";this.href=this.origin+this.pathname;}
}
const projectLink={href:"https://chatgpt.com/g/g-p-DEMO",textContent:"APP REEL",getAttribute(){return null},closest(){return null},querySelector(){return null}};
const row={textContent:"APP REEL",getAttribute(){return null},closest(){return null},
 querySelector(q){return q==="a[href]"?projectLink:null}};
const main={getClientRects(){return [1]},querySelector(){return null},
 querySelectorAll(q){
  if(ticks<3)return [];
  if(q==='tr,[role="row"],[data-testid*="project-row"],[data-testid*="project-item"]')return [row];
  if(q==="a[href]")return [projectLink];
  if(q==='a[href*="g-p-"],[role="row"],tr')return [row];
  return [];
 }};
const document={body:main,querySelectorAll(q){return q==='main,[role="main"]'?[main]:[]},
 scrollingElement:{scrollTop:0,scrollHeight:350,clientHeight:330,isConnected:true}};
const window={name:""};
new Function("window","document","location","chrome","setTimeout","clearTimeout","getComputedStyle","DOMException","URL",scanner)(
 window,document,{pathname:"/projects",origin:"https://chatgpt.com",href:"https://chatgpt.com/projects",hash:""},
 {runtime:{onMessage:{addListener(){}}}},callback=>{ticks++;callback();return 0},()=>{},
 ()=>({overflowY:"visible",cursor:"pointer"}),Error,FakeURL);
assert.equal(window.CWMScanner.hasDirectoryHeading(),true,"Known route is valid even before hydration");
const scanned=await window.CWMScanner.scanProjectDirectory({});
assert.equal(scanned.verified,true);
assert.equal(scanned.projects.length,1);
assert.equal(scanned.projects[0].name,"APP REEL");
assert.ok(ticks>=3,"Scanner waited for React to populate the project list");
console.log("PASS canonical Projects loading skeleton waits for late rows");
