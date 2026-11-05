import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=readFileSync(new URL("../extension/native-skin.js",import.meta.url),"utf8");
let marked=false;
const nav={
  id:"",isConnected:true,getAttribute(k){return this[k]||null},
  setAttribute(k,v){this[k]=v;if(k==="data-cwm-native-sidebar")marked=true;},
  removeAttribute(k){delete this[k];if(k==="data-cwm-native-sidebar")marked=false;},
  getBoundingClientRect(){return marked?{width:0,height:0,left:0,top:0}:{width:245,height:800,left:0,top:0}},
  querySelectorAll(){return []},querySelector(){return null},
  matches(q){return q.includes("nav")}
};
const editor={...nav,getBoundingClientRect(){return {width:1050,height:800,left:245,top:0}},
  matches(){return false},setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]||null}};
const shell={...nav,getBoundingClientRect(){return {width:1295,height:800,left:0,top:0}},
  querySelector(q){return q.includes("main")?editor:null},
  querySelectorAll(q){
    if(q.includes("aside")||q.includes("nav")||q.includes("sidebar"))return [nav];
    return q.includes("main")?[editor]:[];
  },
  setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]||null}};
const html={dataset:{},setAttribute(k,v){this[k]=v}};
const doc={body:{children:[shell]},documentElement:html,getElementById(){return null}};
const win={addEventListener(){},removeEventListener(){}};
new Function("window","document","MutationObserver","innerWidth","innerHeight","setTimeout","console","getComputedStyle",src)(
  win,doc,class{observe(){}disconnect(){}},1600,900,fn=>fn(),{info(){}},()=>({position:"static"})
);
win.CWMNative.apply(true,"chat");
assert.equal(html["data-cwm-native-chat"],"true");
assert.equal(marked,true,"native sidebar should be marked for hiding");
assert.equal(shell["data-cwm-native-shell"],"true");
assert.equal(editor["data-cwm-native-main"],"true");
win.CWMNative.refresh();
assert.equal(marked,true,"refresh must not reveal sidebar hidden by CSS");
win.CWMNative.apply(false,"home");
assert.equal(html["data-cwm-native-chat"],"false","return to original view must disable replacement CSS");
assert.equal(win.CWMNative.diagnostic().shellFound,true);
console.log("PASS native-skin functional layout / refresh / restore fixtures");
