'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {waitForConfirmedDeployment}=require('./deployment-confirm.cjs');

test('one matching read followed by a stale one is not stable confirmation',async()=>{
 const values=[21,20,20];let i=0;
 const one=async()=>values[i];
 const list=async()=>values[i++];
 await assert.rejects(waitForConfirmedDeployment(one,list,21,{attempts:3,delay:async()=>{}}),/non conferma/);
});

test('waits for both Google deployment reads to reflect the new version', async()=>{
 let n=0, waits=0;
 const one=async()=> ++n < 3 ? 20 : 21;
 const list=async()=> n < 3 ? 20 : 21;
 await waitForConfirmedDeployment(one,list,21,{attempts:5,delay:async()=>{waits++}});
 assert.equal(n,5); assert.equal(waits,4);
});

test('a stale response or transport error does not confirm the update', async()=>{
 let calls=0;
 const one=async()=>{if(++calls===1) throw Error('temporary');return 21};
 const list=async()=>20;
 await assert.rejects(waitForConfirmedDeployment(one,list,21,{attempts:3,delay:async()=>{}}), /non conferma/);
 assert.equal(calls,3);
});
