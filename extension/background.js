/* Periodic scan coordination: the browser cannot scan a closed ChatGPT site. */
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  try {
    const u = new URL(tab.url || "");
    if (["chatgpt.com", "chat.openai.com"].includes(u.hostname)) {
      await chrome.tabs.sendMessage(tab.id, {type:"CWM_TOGGLE"});
      return;
    }
  } catch { /* non-http tab */ }
  await chrome.tabs.create({url:"https://chatgpt.com/"});
});
function ensureScanAlarm(){
  chrome.alarms.create("cwm-daily-scan",{delayInMinutes:10,periodInMinutes:1440});
}
chrome.runtime.onInstalled.addListener(ensureScanAlarm);
chrome.runtime.onStartup.addListener(ensureScanAlarm);
chrome.alarms.onAlarm.addListener(async alarm => {
  if(alarm.name!=="cwm-daily-scan")return;
  try{
    const tabs=await chrome.tabs.query({url:["https://chatgpt.com/*","https://chat.openai.com/*"]});
    if(!tabs.length){
      await chrome.storage.local.set({"cwm-scan-pending":true});
      return;
    }
    const tab=tabs.find(t=>t.active)||tabs[0];
    try{
      await chrome.tabs.sendMessage(tab.id,{type:"CWM_DAILY_SCAN"});
      await chrome.storage.local.set({"cwm-scan-pending":false});
    }catch{
      await chrome.storage.local.set({"cwm-scan-pending":true});
    }
  }catch(e){console.warn("[CWM] Daily scan could not be scheduled",e);}
});