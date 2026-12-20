// Select the clock/billing profile from official tabs. Never persist context or account IDs.
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const anchors={
 openai:[/^https:\/\/platform\.openai\.com\/settings\/organization\/billing\/(?:credit-grants|overview)(?:[/?#]|$)/,/^https:\/\/platform\.openai\.com\//,/^https:\/\/chatgpt\.com\//],
 google:[/^https:\/\/console\.cloud\.google\.com\/billing(?:[/?#]|$)/,/^https:\/\/console\.cloud\.google\.com\//,/^https:\/\/aistudio\.google\.com\/billing(?:[/?#]|$)/,/^https:\/\/(?:one|me\.developers)\.google\.com\//,/^https:\/\/gemini\.google\.com\//]
};
export const profileIssue='Chrome 窗口不同，请点刷新分窗核对';
export const ambiguous='多个 Chrome 资料，需核对账单窗口';
export function pickAnchor(tabs,group){
 for(const re of anchors[group]||[]){
  const candidates=tabs.filter(t=>t.type==='page'&&t.browserContextId&&re.test(t.url));
  if(!candidates.length)continue;
  if(new Set(candidates.map(t=>t.browserContextId)).size!==1)throw Error(ambiguous);
  return candidates[0];
 }
 return null;
}
const counts={google:{googleBenefits:5,geminiAPI:2,gemini:1},openai:{openaiAPI:2,chatgpt:1}};
export async function routeProfiles(c,ids,manual=false){
 const {call}=c, groups={}, tabs=(await call('Target.getTargets')).targetInfos;
 const owned=new Set();
 async function discard(id){if(owned.delete(id))await call('Target.closeTarget',{targetId:id}).catch(()=>{})}
 async function blank(){
  const {targetId}=await call('Target.createTarget',{url:'about:blank',background:true,hidden:true});owned.add(targetId);
  try{return (await call('Target.getTargetInfo',{targetId})).targetInfo}catch(e){await discard(targetId);throw e}
 }
 try{
  const check=await blank();const initial=check.browserContextId;await discard(check.targetId);
  if(!initial)throw Error(profileIssue);
  for(const [g,cost] of Object.entries(counts)){
   const n=ids.reduce((sum,id)=>sum+(Object.hasOwn(cost,id)?cost[id]:0),0);if(!n)continue;
   const p=groups[g]={n,pool:[],expected:initial};
   try{p.anchor=pickAnchor(tabs,g);p.expected=p.anchor?.browserContextId||initial}catch(e){p.error=e.message}
  }
  // Normal refresh never activates a tab. Explicit multi-window reconciliation only: reserve
  // blank targets, verify each context BEFORE navigation, restore the starting window.
  const restore=tabs.find(t=>t.type==='page'&&t.browserContextId===initial&&Object.values(anchors).flat().some(re=>re.test(t.url)));
  for(const p of Object.values(groups)){
   if(p.error||p.expected===initial)continue;
   if(!manual||!restore){p.error=profileIssue;continue}
   try{
    await call('Target.activateTarget',{targetId:p.anchor.targetId});await pause(270);
    for(let i=0;i<p.n;i++){
     const t=await blank();if(t.browserContextId!==p.expected){await discard(t.targetId);throw Error(profileIssue)}p.pool.push(t.targetId);
    }
   }catch{p.error=profileIssue}
   finally{await call('Target.activateTarget',{targetId:restore.targetId}).catch(()=>{});await pause(270)}
  }
  return {
   info:g=>groups[g],
   client(g){
    const p=groups[g];if(!p||p.error)throw Error(p?.error||profileIssue);
    return {close(){},async call(method,params={},sid){
     if(method==='Target.createTarget'){
      if(!params.hidden||!params.background||params.url!=='about:blank')throw Error(profileIssue);
      const id=p.pool.shift();if(id)return {targetId:id};
      const t=await blank();if(t.browserContextId!==p.expected){await discard(t.targetId);throw Error(profileIssue)}return {targetId:t.targetId};
     }
     if(method==='Target.closeTarget')return discard(params.targetId);
     if(method==='Target.getTargets')return {targetInfos:tabs.filter(t=>t.browserContextId===p.expected)};
     return call(method,params,sid);
    }};
   },
   async close(){await Promise.all([...owned].map(discard));c.close()}
  };
 }catch(e){await Promise.all([...owned].map(discard));c.close();throw e}
}
// User-requested navigation. Never open the destination in a different profile by accident.
export async function openPortal(call,url,group){
 const tabs=(await call('Target.getTargets')).targetInfos;
 const anchor=pickAnchor(tabs,group);
 const existing=tabs.find(t=>t.type==='page'&&t.url.split(/[?#]/)[0]===url&&(!anchor||t.browserContextId===anchor.browserContextId));
 if(existing)return call('Target.activateTarget',{targetId:existing.targetId});
 if(anchor){await call('Target.activateTarget',{targetId:anchor.targetId});await pause(270)}
 const {targetId}=await call('Target.createTarget',{url:'about:blank',background:false});
 try{
  const {targetInfo}=await call('Target.getTargetInfo',{targetId});
  if(anchor&&anchor.browserContextId!==targetInfo.browserContextId)throw Error(profileIssue);
  const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
  try {await call('Page.navigate',{url},sessionId)}finally{await call('Target.detachFromTarget',{sessionId}).catch(()=>{})}
 }catch(e){const info=await call('Target.getTargetInfo',{targetId}).catch(()=>null);if(info?.targetInfo?.url==='about:blank')await call('Target.closeTarget',{targetId}).catch(()=>{});throw e}
}
