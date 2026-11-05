/* Runs user-provided debug snippets only in a sandboxed, opaque-origin iframe.
   No Chrome APIs and no direct access to ChatGPT's DOM or credentials. */
(() => {
  "use strict";
  const origins=new Set(["https://chatgpt.com","https://chat.openai.com"]);
  const safe=(value)=>{
    try {
      const raw=JSON.stringify(value===undefined?null:value);
      return raw?.length>60000?raw.slice(0,60000)+" [TRUNCATED]":raw||"null";
    } catch(e){return JSON.stringify({error:"Output non serializzabile: "+String(e.message||e)});}
  };
  window.addEventListener("message", async ev=>{
    const request=ev.data;
    if(ev.source!==parent||!origins.has(ev.origin)||request?.type!=="CWM_LAB_RUN")return;
    if(typeof request.code!=="string"||request.code.length>16000 ||
      !request.id||!request.nonce||typeof request.snapshot!=="object")return;
    const logs=[];
    try {
      const log=(...values)=>logs.push(values.map(v=>typeof v==="string"?v:safe(v)).join(" ").slice(0,1500));
      const run=new Function("snapshot","log","\"use strict\"; return (async()=>{\\n"+request.code+"\\n})()");
      const value=await run(request.snapshot,log);
      parent.postMessage({type:"CWM_LAB_RESULT",id:request.id,nonce:request.nonce,ok:true,
        result:safe(value),logs:logs.slice(0,50)} ,ev.origin);
    } catch(error){
      parent.postMessage({type:"CWM_LAB_RESULT",id:request.id,nonce:request.nonce,ok:false,
        error:String(error?.message||error).slice(0,2000),logs:logs.slice(0,50)},ev.origin);
    }
  });
})();