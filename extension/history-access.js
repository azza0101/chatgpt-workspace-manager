"use strict";
document.getElementById("grant").addEventListener("click", async () => {
  const status=document.getElementById("status");
  try{
    const allowed=await chrome.permissions.request({permissions:["history"]});
    if(!allowed){status.textContent="Autorizzazione non concessa. Lo scanner continuerà a usare i menu di ChatGPT.";return;}
    status.textContent="Autorizzato! Riavvio la scansione automatica.";
    const current=await chrome.tabs.getCurrent();
    const tabs=await chrome.tabs.query({url:["https://chatgpt.com/*","https://chat.openai.com/*"]});
    const target=tabs.find(t=>t.id!==current?.id&&!t.url?.includes("#cwm-scan"));
    if(target){
      try{await chrome.tabs.sendMessage(target.id,{type:"CWM_RETRY_HISTORY_SCAN"});}catch{}
    }
    if(current?.id)await chrome.tabs.remove(current.id);
  }catch(e){status.textContent="Impossibile abilitare la ricerca: "+String(e.message||e);}
});