'use strict';
// Apps Script reads may lag a successful deployment write. Confirm both views.
async function waitForConfirmedDeployment(readOne,readList,version,options={}) {
 const attempts=options.attempts??12;
 const delay=options.delay??(()=>new Promise(resolve=>setTimeout(resolve,2500)));
 for(let i=0;i<attempts;i++) {
  try {
   const [one,list]=await Promise.all([readOne(),readList()]);
   if(one===version && list===version) return;
  } catch (_) { /* A temporary read error is not confirmation. */ }
  if(i+1<attempts) await delay();
 }
 throw Error('Google non conferma la versione del deployment: '+version);
}
module.exports={waitForConfirmedDeployment};
