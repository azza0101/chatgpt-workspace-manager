'use strict';
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const file=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const source=file('Code.gs'), html=file('Studio.html');
const expected='1FBK0-pxN35S5C3MqIUreml0HXIbukObxMSe4TJhS4JE';
test('Solo il foglio di collaudo può essere aperto',()=>{
 for(const id of ['', 'errore','altrofoglioequivalente1234567890',expected]){
  let opened=0;
  const ctx={
   console:{warn(){}},Session:{getActiveUser:()=>({getEmail:()=>'test'}),getEffectiveUser:()=>({getEmail:()=>'test'})},
   Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(alg,s)=>[...crypto.createHash(alg).update(s).digest()]},
   ScriptApp:{AuthMode:{FULL:1},getAuthorizationInfo:()=>({getAuthorizationStatus:()=>true}),AuthorizationStatus:{REQUIRED:false,NOT_REQUIRED:true}},
   SpreadsheetApp:{openById:arg=>{opened++;assert.equal(arg,expected);return {getSheetByName:()=>null};}}
  };
  vm.runInNewContext(source.replace(expected,id),ctx);
  assert.throws(()=>ctx.kuraSheetForUser_(), error=>error.kuraCode===(id===expected?'STRUCTURE':'LAB'));
  assert.equal(opened,id===expected?1:0);
 }
});
test('Servizi e pubblico della copia privata; nessun trigger di servizio o immagine remota',()=>{
 const manifest=JSON.parse(file('appsscript.json'));
 assert.deepEqual(manifest.webapp,{executeAs:'USER_ACCESSING',access:'MYSELF'});
 assert.deepEqual(manifest.oauthScopes,['https://www.googleapis.com/auth/spreadsheets','https://www.googleapis.com/auth/userinfo.email']);
 assert.doesNotMatch(source+file('Istruzioni.gs'),/DriveApp\.|UrlFetchApp\.|MailApp\.|GmailApp\.|newTrigger\(|getActiveSpreadsheet\(/);
 assert.doesNotMatch(source+html,/18Vm1I1SIF5IS3XN3CjKsuZ8rFn6tUre0Byob3P9TlHc|script\.google\.com\/macros\/s\//);
 assert.match(html,/Ambiente di test · nessun render/);
 const marca=file('Marca.html');assert.doesNotMatch(marca,/(?:url\(\s*['"]?|src=['"])https?:/);
 assert.match(marca,/@font-face/);
});
