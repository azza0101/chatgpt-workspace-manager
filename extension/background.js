chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id) return;
  try {
    const url = new URL(tab.url || "");
    if (["chatgpt.com", "chat.openai.com"].includes(url.hostname)) {
      await chrome.tabs.sendMessage(tab.id, { type: "CWM_TOGGLE" });
      return;
    }
  } catch { /* scheda non-web */ }
  await chrome.tabs.create({url: "https://chatgpt.com/"});
});