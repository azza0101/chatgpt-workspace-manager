'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const code=fs.readFileSync(path.join(__dirname,'Code.gs'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'Studio.html'),'utf8');
const cases=[
  [
    "",
    true
  ],
  [
    " \n ",
    true
  ],
  [
    "https://drive.google.com/drive/folders/abcdefghijklmn?usp=drive_link",
    false
  ],
  [
    "https://drive.google.com/drive/u/0/folders/abcdefghijklmn",
    false
  ],
  [
    "https://drive.google.com/file/d/abcdefghijk/view?usp=sharing",
    true
  ],
  [
    "https://drive.google.com/file/u/0/d/abcdefghijk/view",
    true
  ],
  [
    "https://drive.google.com/open?id=abcdefghijk",
    true
  ],
  [
    "https://drive.google.com/uc?export=download&id=abcdefghijk",
    true
  ],
  [
    "https://docs.google.com/document/d/abcdefghijk/edit",
    false
  ],
  [
    "https://drive.google.com.evil.example/file/d/abcdefghijk/view",
    false
  ],
  [
    "https://drive.google.com@evil.example/file/d/abcdefghijk/view",
    false
  ],
  [
    "https://drive.google.com/file/d/short/view",
    false
  ],
  [
    "https://drive.google.com/file/d/abcdefghijk/view\njunk",
    false
  ],
  [
    "https://drive.google.com/",
    false
  ],
  [
    "http://drive.google.com/file/d/abcdefghijk/view",
    false
  ],
  [
    "abcdefghijk",
    true
  ]
];
const req={"id":"08e749e7-cd8f-4fa2-bb20-7562784c6ce5","scene":"Fixture LAB","brief":"Una scena","format":"9:16","duration":"5"};
test('Reference Drive: controllo server e client identico, richieste errate respinte',()=>{
 const ctx=vm.createContext({});
 vm.runInContext(code,ctx);
 const start=html.indexOf('function kuraReferenceError_(value)'),end=html.indexOf('function actionNotice',start);
 assert.ok(start>=0&&end>start);
 const field={value:'',setAttribute(k,v){this[k]=v}};
 const hint={classList:{toggle(k,v){this[k]=v}},textContent:''};
 const ui=vm.createContext({byId:id=>id==='reference'?field:hint});
 vm.runInContext(html.slice(start,end),ui);
 for(const [value,valid] of cases){
  const msg=ctx.kuraReferenceError_(value);
  assert.equal(!msg,valid);assert.equal(ui.kuraReferenceError_(value),msg);
  if(valid)assert.equal(ctx.kuraRequest_({...req,reference:value}).reference,value.trim());
  else assert.throws(()=>ctx.kuraRequest_({...req,reference:value}),/Drive/);
 }
 field.value=cases[2][0];assert.match(ui.updateReferenceValidity(),/cartella/i);
 assert.equal(field['aria-invalid'],'true');assert.equal(hint.classList.error,true);
 field.value='';assert.equal(ui.updateReferenceValidity(),'');assert.equal(field['aria-invalid'],'false');
 assert.match(html,/addEventListener\('input',updateReferenceValidity\)/);
 assert.match(html,/if\(referenceError\)\{byId\('extra'\)\.open=true;message\(referenceError,true\);byId\('reference'\)\.focus\(\);return;/);
});
