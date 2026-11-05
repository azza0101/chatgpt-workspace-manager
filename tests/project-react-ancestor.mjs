import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const scanner=readFileSync(new URL("../extension/scanner.js",import.meta.url),"utf8");
const location={pathname:"/projects",href:"https://chatgpt.com/projects",origin:"https://chatgpt.com",hash:""};
const box=(width,height)=>({left:155,top:120,width,height});
const main={getClientRects(){return [{}]},querySelector(){return null},querySelectorAll(q){
 if(q==="span,p,div,a,strong,h2,h3"||q==="span,p,h2,h3,div,a,strong")return [title];
 return [];
}};
const row={tagName:"DIV",parentElement:main,onclick(){
 location.pathname="/g/g-p-APP";location.href=location.origin+location.pathname;
},getBoundingClientRect(){return box(995,70)},getAttribute(k){return k==="role"?"presentation":null},
 matches(){return false},querySelector(q){return q.includes("svg")?{}:null},
 click(){this.onclick()}};
const mid={tagName:"DIV",parentElement:row,onclick:null,getBoundingClientRect(){return box(771,28)},
 getAttribute(){return null},matches(){return false},querySelector(q){return q.includes("svg")?{}:null}};
const inner={tagName:"DIV",parentElement:mid,onclick:null,getBoundingClientRect(){return box(94,24)},
 getAttribute(){return null},matches(){return false},querySelector(){return null}};
const title={tagName:"SPAN",textContent:"APP REEL",children:[],parentElement:inner,
 closest(){return null},getBoundingClientRect(){return box(66,24)},getClientRects(){return [{}]},
 getAttribute(){return null},click(){throw Error("Wrong target: SPAN was clicked")}};
const doc={body:main,querySelectorAll(q){return q==='main,[role="main"]'?[main]:[]}};
const win={name:""},chrome={runtime:{onMessage:{addListener(){}}}};
new Function("window","document","location","chrome","setTimeout","clearTimeout","getComputedStyle","DOMException","URL",scanner)(
 win,doc,location,chrome,()=>0,()=>{},()=>({cursor:"pointer",overflowY:"visible"}),Error,class {});
const result=win.CWMScanner.openDirectoryEntry("APP REEL","handler");
await Promise.resolve();
assert.equal(result.clicked,true);assert.equal(result.via,"react-row-handler");
assert.equal(result.role,"presentation");assert.equal(location.pathname,"/g/g-p-APP");
row.onclick=null;location.pathname="/projects";
const missing=win.CWMScanner.openDirectoryEntry("APP REEL","handler");
await Promise.resolve();
assert.equal(missing.clicked,false);assert.match(missing.reason,/onclick/);
console.log("PASS observed DOM: ancestor level 3 role=presentation onclick targeted");
