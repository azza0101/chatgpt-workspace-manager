'use strict';
// Apps Script reads may lag a successful deployment write. Confirm both views.
async function waitForConfirmedDeployment(readOne,readList,version,options={}) {
 const attempts=options.attempts??36;
 const requiredStable=options.stable??3;
 const delay=options.delay??(()=>new Promise(resolve=>setTimeout(resolve,5000)));
 let stable=0;
 for(let i=0;i<attempts;i++) {
  try {
   const [one,list]=await Promise.all([readOne(),readList()]);
   stable=(one===version && list===version)?stable+1:0;
   if(stable>=requiredStable) return;
  } catch (_) { stable=0; /* A temporary read error is not confirmation. */ }
  if(i+1<attempts) await delay();
 }
 throw Error('Google non conferma la versione del deployment: '+version);
}
module.exports={waitForConfirmedDeployment};
