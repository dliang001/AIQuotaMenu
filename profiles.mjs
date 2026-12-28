// Select the clock/billing profile from official tabs. Never persist context or account IDs.
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const anchors={
 openai:[/^https:\/\/platform\.openai\.com\/settings\/organization\/billing\/(?:credit-grants|overview)(?:[/?#]|$)/,/^https:\/\/platform\.openai\.com\//,/^https:\/\/chatgpt\.com\//],
 google:[/^https:\/\/console\.cloud\.google\.com\/billing(?:[/?#]|$)/,/^https:\/\/console\.cloud\.google\.com\//,/^https:\/\/aistudio\.google\.com\/billing(?:[/?#]|$)/,/^https:\/\/(?:one|me\.developers)\.google\.com\//,/^https:\/\/gemini\.google\.com\//,/^https:\/\/aistudio\.google\.com\//]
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
// Browser context handles are transient, never a person count or a login token.
export const changed='所选资料已关闭，请重新选择';
export const slotIssue='当前 Google 账号未核实，请核对账号窗口';
export function accountSlot(url){
 try{
  const u=new URL(url),path=u.pathname.match(/^\/u\/(\d+)(?:\/|$)/)?.[1],params=u.searchParams.getAll('authuser');
  const v=[...params,...(path?[path]:[])];
  if(!v.length)return 0;
  return new Set(v).size===1&&/^(0|[1-9]\d?)$/.test(v[0])?Number(v[0]):-1;
 }catch{return -1}
}
export function accountURL(url,slot){
 if(!Number.isInteger(slot)||slot<0||slot>99)throw Error(slotIssue);
 if(slot===0)return url;
 const u=new URL(url);
 if(!['console.cloud.google.com','gemini.google.com','aistudio.google.com','one.google.com','me.developers.google.com','flow.google.com','notebooklm.google.com','workspace.google.com','antigravity.google'].includes(u.hostname)||u.protocol!=='https:'||u.username||u.password||u.port)throw Error(slotIssue);
 if(u.hostname==='gemini.google.com')u.pathname='/u/'+slot+u.pathname;
 else u.searchParams.set('authuser',String(slot));
 return u.href;
}
export function chooseProfile(tabs,group,initial,selection={}){
 const matching=tabs.filter(t=>t.type==='page'&&t.browserContextId&&anchors[group].some(re=>re.test(t.url)));
 const choices=[...new Set(matching.map(t=>t.browserContextId))].sort();
 const pinned=selection[group];
 const pool=pinned?matching.filter(t=>t.browserContextId===pinned):matching;
 const result={choices,slot:0,slots:[0]};
 if(pinned&&!pool.length&&pinned!==initial)return {...result,error:changed};
 try{result.anchor=pickAnchor(pool,group)}catch(e){return {...result,error:e.message}}
 result.expected=pinned||result.anchor?.browserContextId||initial;
 if(group==='google'){
  const visible=pool.filter(t=>t.browserContextId===result.expected);
  const slots=visible.map(t=>accountSlot(t.url));
  result.slots=[...new Set([0,...slots.filter(x=>x>=0)])].sort((a,b)=>a-b);
  const slot=selection.slot??(result.anchor?accountSlot(result.anchor.url):0);
  if(!Number.isInteger(slot)||slot<0||slot>99)return {...result,error:slotIssue};
  result.slot=slot;
  if(selection.slot==null&&new Set(slots).size>1)result.error=slotIssue;
 }
 return result;
}
// Recheck the rendered slot in the same expression as extraction. A redirect to
// the default account must never populate the selected secondary account.
export function slotExpression(expression,slot){
 return String.raw`(()=>{if(location.hostname==='accounts.google.com')return {login:true};const read=(${accountSlot.toString()});if(read(location.href)!==${slot})return null;const frames=[...document.querySelectorAll('iframe[src]')].filter(x=>/^https:\/\/(?:ogs|payments)\.google\.com\//.test(x.src)&&/[?&]authuser=/.test(x.src));if(frames.some(x=>read(x.src)!==${slot}))return null;return (${expression})})()`;
}
const counts={google:{googleBenefits:6,geminiAPI:2,gemini:1},openai:{openaiAPI:2,chatgpt:1}};
export async function routeProfiles(c,ids,manual=false,selection={}){
 const {call}=c, groups={}, tabs=(await call('Target.getTargets')).targetInfos;
 const owned=new Set();
 async function discard(id){if(owned.delete(id))await call('Target.closeTarget',{targetId:id}).catch(()=>{})}
 async function blank(browserContextId){
  const {targetId}=await call('Target.createTarget',{url:'about:blank',background:true,hidden:true,...(browserContextId?{browserContextId}:{})});owned.add(targetId);
  try{return (await call('Target.getTargetInfo',{targetId})).targetInfo}catch(e){await discard(targetId);throw e}
 }
 try{
  const check=await blank();const initial=check.browserContextId;await discard(check.targetId);
  if(!initial)throw Error(profileIssue);
  for(const [g,cost] of Object.entries(counts)){
   const n=ids.reduce((sum,id)=>sum+(Object.hasOwn(cost,id)?cost[id]:0),0);if(!n)continue;
   groups[g]={n,pool:[],...chooseProfile(tabs,g,initial,selection)};
  }
  // Normal refresh never activates a tab. Explicit multi-window reconciliation only: reserve
  // blank targets, verify each context BEFORE navigation, restore the starting window.
  const restore=tabs.find(t=>t.type==='page'&&t.browserContextId===initial&&Object.values(anchors).flat().some(re=>re.test(t.url)));
  for(const p of Object.values(groups)){
   if(p.error||p.expected===initial)continue;
   // Recent Chrome can address a profile without bringing it to the front.
   // Some versions silently ignore the parameter: verify before navigating.
   if(p.anchor){
    try{
     const t=await blank(p.expected);
     if(t.browserContextId===p.expected){p.direct=true;p.pool.push(t.targetId);continue}
     await discard(t.targetId);
    }catch{}
   }
   if(!manual||!restore||!p.anchor){p.error=profileIssue;continue}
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
      const t=await blank(p.direct?p.expected:undefined);if(t.browserContextId!==p.expected){await discard(t.targetId);throw Error(profileIssue)}return {targetId:t.targetId};
     }
     if(method==='Target.closeTarget')return discard(params.targetId);
     if(method==='Target.getTargets')return {targetInfos:tabs.filter(t=>t.browserContextId===p.expected&&(g!=='google'||accountSlot(t.url)===p.slot))};
     if(g==='google'&&method==='Page.navigate')params={...params,url:accountURL(params.url,p.slot)};
     if(g==='google'&&method==='Runtime.evaluate'&&!params.contextId)params={...params,expression:slotExpression(params.expression,p.slot)};
     return call(method,params,sid);
    }};
   },
   async close(){await Promise.all([...owned].map(discard));c.close()}
  };
 }catch(e){await Promise.all([...owned].map(discard));c.close();throw e}
}
// User-requested navigation. Never open the destination in a different profile by accident.
export async function openPortal(call,url,group,selection={},onOpen){
 const tabs=(await call('Target.getTargets')).targetInfos;
 const p=chooseProfile(tabs,group,null,selection);
 if(p.error)throw Error(p.error);
 const anchor=p.anchor;
 if(group==='google')url=accountURL(url,p.slot);
 const existing=tabs.find(t=>t.type==='page'&&t.url.split('#')[0]===url&&(!anchor||t.browserContextId===anchor.browserContextId));
 if(existing){onOpen?.(existing);return call('Target.activateTarget',{targetId:existing.targetId})}
 if(anchor){await call('Target.activateTarget',{targetId:anchor.targetId});await pause(270)}
 const {targetId}=await call('Target.createTarget',{url:'about:blank',background:false});
 try{
  const {targetInfo}=await call('Target.getTargetInfo',{targetId});
  if(anchor&&anchor.browserContextId!==targetInfo.browserContextId)throw Error(profileIssue);
  onOpen?.(targetInfo);
  const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
  try {await call('Page.navigate',{url},sessionId)}finally{await call('Target.detachFromTarget',{sessionId}).catch(()=>{})}
 }catch(e){const info=await call('Target.getTargetInfo',{targetId}).catch(()=>null);if(info?.targetInfo?.url==='about:blank')await call('Target.closeTarget',{targetId}).catch(()=>{});throw e}
}
