// Only official, rendered pages. No auth storage, private APIs, billing changes or redemption.
import {civilDate} from './grants.mjs';
import {resetHint} from './deadlines.mjs';
export const portals=Object.freeze({
 studio:'https://aistudio.google.com/billing',dev:'https://me.developers.google.com/benefits',
 one:'https://one.google.com/',perks:'https://one.google.com/benefits',points:'https://one.google.com/ai/activity',
 flow:'https://flow.google.com/',notebook:'https://notebooklm.google.com/',workspace:'https://workspace.google.com/',
 antigravity:'https://antigravity.google/',openaiPlan:'https://chatgpt.com/settings/billing',overview:'https://platform.openai.com/settings/organization/billing/overview'
});
export function benefitPage(path){return typeof path==='string'&&/^\/benefits\/(?:[a-f0-9]{32}|calendar_appointments_user_benefit)$/.test(path)?'https://one.google.com'+path:portals.perks}
export function playPage(path){return typeof path==='string'&&/^\/benefits\/[a-f0-9]{32}$/i.test(path)?'https://one.google.com'+path:portals.perks}
// Serialized to Chrome. Only enums, allowlisted offer paths, numeric amounts and period labels leave the target.
export function inspectBenefits(key,url){
 const expected=new URL(url);
 if(location.origin!==expected.origin)return ['accounts.google.com','auth.openai.com','accounts.openai.com'].includes(location.hostname)?{login:true}:null;
 if(/just a moment|security verification|security check|正在验证/i.test(document.title))return {challenge:true};
 if(location.pathname.replace(/^\/u\/\d+(?=\/|$)/,'').replace(/\/$/,'')!==expected.pathname.replace(/\/$/,'')||!document.body)return null;
 const text=document.body.innerText||'',norm=s=>String(s||'').trim().replace(/\s+/g,' ');
 const lines=text.split('\n').map(norm).filter(Boolean);
 const visible=n=>n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden';
 const get=(root,sel)=>[...root.querySelectorAll(sel)].filter(visible);
 const enabled=n=>!n.disabled&&n.getAttribute('aria-disabled')!=='true'&&!n.closest('[inert],[hidden],[aria-hidden="true"]');
 const actions=root=>get(root,'button,[role=button],a').filter(enabled).map(x=>norm(x.innerText));
 const claim=/^(?:claim (?:your )?monthly credits|领取每月赠金|领取每月抵扣金|领取月度赠金|领取每月额度)$/i;
 if(key==='overview'){
  // The API balance is a signed net balance. Wallet balance and lifetime grants are unrelated.
  const idx=lines.findIndex(x=>/^(?:API credit balance|API 额度余额|API 信用余额|API 赠金余额|API 积分余额)$/i.test(x));
  if(idx<0)return null;
  const amount=(lines[idx+1]||'').replace(/−/g,'-').match(/^(-?)\s*(?:US\$|\$|USD\s*)\s*([\d,]+(?:\.\d{1,2})?)$/i)??(lines[idx+1]||'').match(/^(-?)\s*([\d,]+(?:\.\d{1,2})?)\s*美元$/);
  if(amount)return {net:amount[2],negative:amount[1]==='-',linked:/ChatGPT subscription linked|已关联 ChatGPT/i.test(text)};
  return null;
 }
 if(key==='openaiPlan'){
  const idx=lines.findIndex(x=>/^(?:API subscription benefit|API 订阅权益|API 订阅福利)$/i.test(x));if(idx<0)return null;
  const block=lines.slice(idx,idx+5).join('\n');
  const monthly=block.match(/\$([\d,]+(?:\.\d{1,2})?) in API credits each month/i)?.[1]??block.match(/每月.{0,14}\$([\d,]+(?:\.\d{1,2})?).{0,6}API/)?.[1];
  if(monthly)return {monthly,active:/^(?:Active|已生效|有效|已激活)$/im.test(block),linked:/API org [^\n]* is connected|已关联|已连接/i.test(block)};
  return null;
 }
 if(key==='studio'){
  if(!/Gemini API Billing|Gemini API 结算|Gemini API 账单/i.test(text))return null;
  const matches=lines.map(l=>l.match(/^\$([\d,]+(?:\.\d{1,2})?)\s+eligible GCP credits$/i)?.[1]??l.match(/^(?:可用|符合条件的)\s*GCP\s*(?:赠金|抵扣金|额度)\s*[:：]?\s*\$([\d,]+(?:\.\d{1,2})?)$/)?.[1]).filter(Boolean);
  const offer=actions(document).some(t=>claim.test(t));
  if(matches.length===1||offer)return {eligible:matches.length===1?matches[0]:null,offer};
  return null;
 }
 if(key==='dev'){
  const cards=get(document,'h3.tile-title, gdp-benefit-card h3').map(h=>({title:norm(h.innerText),node:h.closest('.card')||h.closest('gdp-benefit-card')})).filter(c=>c.node);
  if(!cards.length)return null;
  const monthly=[];let annual,special,skills,cert=false,colab=false;
  for(const {title,node} of cards){
   const t=node.innerText||'',balance=t.match(/(?:Remaining balance|剩余余额|剩余金额)\s*[:：]\s*\$([\d,]+(?:\.\d{1,2})?)(?=\s|$)/i)?.[1];
   const total=title.match(/^\$([\d,]+(?:\.\d{1,2})?)\s+monthly Gen AI (?:&|and) Cloud credits$/i)?.[1]??title.match(/^每月\s*\$([\d,]+)\s*(?:生成式 AI|Gen AI).*Cloud/)?.[1];
   if(total){
    const month=t.match(/(?:^|\n)\s*((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* ['’]\d{2})\s*(?=\n|$)/i)?.[1];
    const offer=actions(node).some(a=>claim.test(a)||/^(?:claim(?: credits)?|redeem(?: credits)?|领取|兑换)$/i.test(a));
    // Never use the batch name or the subscription renewal as the grant expiry.
    const expiry=t.split('\n').map(norm).map(l=>l.match(/^(?:expires?(?: on)?|expiry date|截止日期|到期日期|有效期至)\s*[:：]?\s*([A-Za-z0-9年/月日, -]{6,30})$/i)?.[1]).filter(Boolean);
    monthly.push({month,total,balance,offer,...(expiry.length===1?{expiry:expiry[0]}:{})});
   }else if(/Google Cloud annual credit$/i.test(title))annual=balance;
   else if(/Gen AI Developer Credit$/i.test(title))special=balance;
   else if(/Cloud credit bonus/i.test(title)&&/certification/i.test(t))cert=true;
   else if(/Monthly Google Skills credits/i.test(title))skills=t.match(/(\d{1,5}) credits each month/i)?.[1];
   else if(/\bColab\b/i.test(title))colab=true;
  }
  return {monthly,annual,special,skills,cert,colab,nvidia:cards.some(({title,node})=>/NVIDIA/i.test(title)&&/Gemini credits|Gemini 赠金/i.test(node.innerText))};
 }
 if(key==='one'){
  const plan=lines.map(x=>x.match(/^(?:Google AI )?(Ultra|Pro|Plus)(?: \(\d+ TB\))?$/i)?.[1]).find(Boolean);
  const storage=lines.map(l=>l.match(/^(\d+(?:\.\d+)?\s*[GMT]B)\s+(?:of|\/)\s+(\d+(?:\.\d+)?\s*[GMT]B)$/i)).find(Boolean);
  if(storage&&/Member since|Member benefits|会员权益|成为会员/i.test(text))return {plan,usage:storage[1],storage:storage[2],zone:Intl.DateTimeFormat().resolvedOptions().timeZone};
 }
 if(key==='points'&&/AI credits activity|AI (?:点数|积分)活动/i.test(text)){
  const hit=lines.map((l,i)=>/^AI (credits|积分|点数)$/i.test(l)?lines[i+1]:'').filter(x=>/^(?:\d{1,8}|\d{1,3}(?:,\d{3})+)$/.test(x));
  if(hit.length===1){
   const i=lines.findIndex((l,n)=>/^AI (credits|积分|点数)$/i.test(l)&&lines[n+1]===hit[0]);
   const hint=lines[i+2]||'';
   return {points:hit[0],...(/^(?:resets?\b|(?:下次)?重置)/i.test(hint)&&hint.length<=60&&!/@|https?:|\d{8}/i.test(hint)?{resetLine:hint}:{})};
  }
 }
 if(key==='perks'&&/Your current benefits|您当前的权益|你的当前权益/i.test(text)){
  const count=lines.map(l=>l.match(/^(\d{1,3}) available$/i)?.[1]??l.match(/^(?:共\s*)?(\d{1,3})\s*项(?:权益)?可用$/)?.[1]).find(Boolean);
  // Only return predefined product labels and relative offer paths, not arbitrary account text.
  const known=[[/YouTube Premium/i,'youtube'],[/Google Health/i,'health'],[/Google Home/i,'home'],[/Gmail|Docs|文档/i,'gmail'],[/Workspace|Google Meet|视频通话/i,'meet'],[/Family Sharing|家庭共享/i,'family'],[/Google Play|Play Points/i,'play'],[/Google Store|Google 商店/i,'store'],[/Calendar|appointment|预约/i,'calendar'],[/Google Flow|\bFlow\b/i,'flow'],[/Gemini/i,'gemini'],[/NotebookLM/i,'notebook']];
  const items=[];const seen=new Set();
  for(const link of get(document,'a[href*="/benefits/"]')){
   const path=link.pathname?.replace(/^\/u\/\d+(?=\/)/,'');
   if(link.origin!==location.origin||!/^\/benefits\/(?:[a-f0-9]{32}|calendar_appointments_user_benefit)$/.test(path)||seen.has(path))continue;
   const name=norm(link.getAttribute('aria-label')||link.innerText);
   if(!name||!/details|详情|详细|查看/i.test(name))continue;
   const id=known.find(([re])=>re.test(name))?.[1]||'other';
   seen.add(path);items.push({id,path});
  }
  if(!count&&!items.length)return null;
  return {count,items,notebook:/NotebookLM/i.test(text)};
 }
 if((key==='play'&&/Google Play Points/i.test(text))||(key==='store'&&/Google Store|Google 商店/i.test(text))){
  const claimed=/already claimed|已领取|已兑换/i.test(text);
  const claimable=!claimed&&actions(document).some(a=>/^Claim benefit$|^领取权益$|^领取福利$/i.test(a));
  if(!claimable&&!claimed&&!/Available now|现已推出|目前可用/i.test(text))return null;
  const deadline=text.match(/Claim by ((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}, \d{4})/i)?.[1];
  const pct=key==='store'?text.match(/(?:get |receive )(\d{1,2})% back in Store credit/i)?.[1]:undefined;
  const date=deadline?new Date(deadline+' 00:00 UTC'):null;
  const shortDate=date&&Number.isFinite(date.getTime())?date.toISOString().slice(0,10):undefined;
  return {claimed,claimable,deadline:shortDate,pct,us:/Valid in US only|US resident|only in the (?:US|United States)|仅限美国/i.test(text),gold:/gold (?:level|status)/i.test(text)};
 }
 return null;
}
// An account menu on a disposable One page can count visible signed-in entries.
// Return counts and explicit numeric slots only. Never return names, emails or URLs.
export function summarizeAccounts(){
 if(location.hostname!=='ogs.google.com'||!document.body)return null;
 const text=document.body.innerText;
 if(!/Sign out|退出登录|登出|退出所有帐号/i.test(text))return null;
 const entries=[...document.querySelectorAll('[role=link],[role=button],button,a,[data-email]')].filter(n=>n.getClientRects().length&&!n.closest('[hidden],[aria-hidden=true]'));
 const active=new Set(),slots=new Set();
 for(const n of entries){
  const s=[n.getAttribute('aria-label'),n.getAttribute('data-email'),n.innerText].join(' ');
  if(/signed out|已退出|已登出|session expired/i.test(s))continue;
  const addresses=new Set((s.match(/[\w.%+-]+@[\w.-]+\.[a-z]{2,}/gi)||[]).map(v=>v.toLowerCase()));
  if(addresses.size!==1)continue;
  active.add([...addresses][0]);
  const ix=n.getAttribute('data-authuser')??n.href?.match(/[?&]authuser=(\d{1,2})\b|\/u\/(\d{1,2})\b/)?.slice(1).find(Boolean);
  if(ix!=null&&/^(?:0|[1-9]\d?)$/.test(ix))slots.add(Number(ix));
 }
 return active.size?{visible:active.size,slots:[...slots]}:null;
}
async function accountSummary(call,sessionId){
 const open=await call('Runtime.evaluate',{expression:`(()=>{if(location.origin!=='https://one.google.com')return false;const nodes=[...document.querySelectorAll('a[href*="accounts.google.com/SignOutOptions"],a[aria-label*="Google Account"],a[aria-label*="Google 帐号"],a[aria-label*="Google 账号"]')].filter(n=>n.getClientRects().length);if(nodes.length!==1||!nodes[0].href.startsWith('https://accounts.google.com/SignOutOptions'))return false;nodes[0].click();return true})()`,returnByValue:true},sessionId);
 if(!open.result?.value)return null;
 for(let i=0;i<3;i++){
  await new Promise(r=>setTimeout(r,650));
  const {frameTree}=await call('Page.getFrameTree',{},sessionId);
  for(const {frame} of frameTree.childFrames||[]){
   if(!frame.url.startsWith('https://ogs.google.com/'))continue;
   const {executionContextId:contextId}=await call('Page.createIsolatedWorld',{frameId:frame.id,worldName:'QuotaVisibleAccounts'},sessionId);
   const reply=await call('Runtime.evaluate',{contextId,expression:`(${summarizeAccounts.toString()})()`,returnByValue:true},sessionId);
   if(reply.result?.value)return reply.result.value;
  }
 }
 return null;
}
export async function probePortal(call,key,url=portals[key]){
 let target;const wait=ms=>new Promise(r=>setTimeout(r,ms));
 try{
  target=await call('Target.createTarget',{url:'about:blank',background:true,hidden:true});
  const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
  await call('Emulation.setDeviceMetricsOverride',{width:1450,height:920,deviceScaleFactor:1,mobile:false},sessionId);
  void call('Page.navigate',{url},sessionId).catch(()=>{});
  const start=Date.now();let prev='';
  while(Date.now()-start<13800){
   await wait(900);
   const reply=await call('Runtime.evaluate',{expression:`(${inspectBenefits.toString()})(${JSON.stringify(key)},${JSON.stringify(url)})`,returnByValue:true,timeout:1800},sessionId).catch(()=>null);
   const d=reply?.result?.value;
   if(reply?.exceptionDetails||!d){prev='';continue}
   if(d.login||d.challenge){if(Date.now()-start>=8000)return {authRequired:true};prev='';continue}
   const sig=JSON.stringify(d);
   if(sig===prev&&Date.now()-start>=4000){
    if(key==='one')d.accounts=await accountSummary(call,sessionId).catch(()=>null);
    return d;
   }
   prev=sig;
  }
 }catch{}finally{if(target)await call('Target.closeTarget',{targetId:target.targetId}).catch(()=>{})}
 return null;
}
export function dollars(v){return typeof v==='string'&&/^(?:\d{1,8}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(v)?'$'+Number(v.replaceAll(',','')).toFixed(2):null}
export function describeBenefits({one,dev,perks,points,play,store,now=new Date()}){
 // Navigation links alone are not proof of a signed-in membership.
 if(!one&&!dev&&!perks&&!points)return {rows:[],stale:true,error:'未读到会员权益，请核对登录和页面状态'};
 const rows=[];
 const row=(label,value,target,action='查看',offer=false)=>rows.push({label,value,target,action,offer});
 const monthly=dev?.monthly||[];
 for(const m of monthly.slice(0,12)){
  const total=dollars(m.total),left=dollars(m.balance);
  const title=m.month?'开发者赠金 · '+m.month.replace(/^([A-Z][a-z]+) ['’](\d\d)$/,(s,mon,y)=>{const i='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(mon.slice(0,3).toLowerCase());return i<0?s:`20${y} 年 ${i+1} 月` }):'开发者月赠';
  const detail=left&&total&&Number(left.slice(1))<=Number(total.slice(1))?`剩余 ${left} / ${total}`:'余额待核实';
  row(title,detail+(m.offer?' · 有领取入口':''),'dev',m.offer?'去领取':'核对',!!m.offer);
  if(left&&total)Object.assign(rows.at(-1),{hasQuota:true,endDate:civilDate(m.expiry)||undefined});
 }
 if(!monthly.length)row('开发者月赠',dev?'未列出月赠批次':'未读到权益页','dev','核对');
 // Compare against the portal's local calendar, not the worker's shell timezone.
 let pageZone;try{if(one?.zone)pageZone=new Intl.DateTimeFormat('en',{timeZone:one.zone}).resolvedOptions().timeZone}catch{}
 const calendar=Object.fromEntries(new Intl.DateTimeFormat('en-US',{month:'numeric',year:'2-digit',timeZone:pageZone}).formatToParts(now).map(p=>[p.type,p.value]));
 const name=now.toLocaleString('en-US',{month:'short',timeZone:pageZone}).slice(0,3).toLowerCase();
 const currentListed=monthly.some(m=>m.month?.slice(0,3).toLowerCase()===name&&m.month.endsWith(calendar.year));
 const items=perks?.items||[];
 const labels={youtube:['YouTube Premium','家庭会员权益 · 核对开通条件'],health:['Google Health Premium','需在 Google Health 核对激活'],home:['Google Home Premium','需在 Google Home 核对激活'],gemini:['Gemini','会员功能 · 具体限额见「网页」'],gmail:['Gmail 与文档','内置 Gemini · 查看适用范围'],meet:['Google Meet','高级视频通话功能'],family:['家庭共享','查看共享范围，不自动邀请'],calendar:['Google 日历','高级预约安排'],flow:['Google Flow','会员权益 · 不推算生成次数'],notebook:['NotebookLM','查看会员权益与限制'],play:['Google Play Points','升级条件待核实'],store:['Google Store','购买返还条件待核实']};
 const details={play,store};
 const sorted=[...items].sort((a,b)=>Number(!!details[b.id]?.claimable)-Number(!!details[a.id]?.claimable));
 for(const [i,item] of sorted.entries()){
  const [label,desc]=labels[item.id]||['其他会员权益 '+(i+1),'官网详情'];
  const d=details[item.id];let detail=desc;
  if(d?.claimed)detail='官网显示已领取';
  if(d?.claimable)detail=(item.id==='store'?(d.pct?`符合条件购物返 ${d.pct}% 商店金`:'购物返商店金'):(d.gold?'黄金等级':'升级活动'))+(d.us?' · 仅限美国':'')+(d.deadline?' · 截止 '+d.deadline:'')+' · 需确认资格';
  row(label,detail,'benefit',d?.claimable?'看条件':'详情',!!d?.claimable);
  rows.at(-1).path=item.path;
 }
 if(!items.some(x=>x.id==='flow'))row('Flow','未核实专属次数','flow','打开');
 row('Google AI 点数',points?.points!=null?points.points+' 点 · 非 Flow 剩余次数':'点数待核实','points','查明细');
 if(points?.points!=null)Object.assign(rows.at(-1),{hasQuota:true,...resetHint([points.resetLine],now.getTime()/1000)});
 if(!items.some(x=>x.id==='gemini'))row('Gemini','见「网页」用量，不折算为 API 金额','gemini','看用量');
 row('Antigravity','见「Agent」各模型窗口','antigravity','打开');
 if(!items.some(x=>x.id==='notebook'))row('NotebookLM',perks?.notebook?'会员权益页已列出':'未核实版本与用量','notebook','打开');
 if(!items.some(x=>x.id==='gmail'))row('Workspace',perks?.workspace?'会员页列有 Gmail、Docs 内置 Gemini':'会员权益待核实','workspace','打开');
 row('Google One',one?`存储已用 ${one.usage} / ${one.storage}`:'未读到存储用量','one');
 row('开发者权益 / Colab',!dev?'读取失败，请到官网核实':dev.colab?'列有 Colab 权益，请核实条件':'未见单列 Colab 算力赠送','dev','核对');
 if(dollars(dev?.special)||dollars(dev?.annual))row('其他云赠金',`Gen AI 专项 ${dollars(dev.special)??'待核实'} · 年度 ${dollars(dev.annual)??'待核实'} · 截止日期未提供`,'dev');
 if(dev?.cert)row('Cloud 认证奖励','需满足认证条件 · 不计入余额','dev','看条件');
 if(dev?.nvidia)row('NVIDIA 社区活动','徽章与 Gemini 赠金有条件 · 非已到账','dev','看条件');
 if(dev?.skills)row('Google Skills',`每月 ${dev.skills} 学习积分 · 非 API 赠金 · 截止日期未提供`,'dev');
 row('全部会员权益',perks?.count?`官网列出 ${perks.count} 项 · 不代表均可领取`:'查看资格、兑换条件和历史','perks','去官网');
 const notes=[];
 if(!one||!dev||!perks||!points)notes.push('部分页面未核实');
 if(perks?.count!=null&&Number(perks.count)!==items.length)notes.push('明细未读全');
 const periodNote=monthly.length&&monthly.every(m=>m.month)&&!currentListed?`${calendar.month} 月批次未列出，不代表漏发`:null;
 return {rows,pageZone,sub:one?.plan?'Google AI '+one.plan:'Google 权益',accountCount:one?.accounts?.visible,accountSlots:one?.accounts?.slots,listed:perks?.count,detailsRead:items.length,periodNote,stale:!one&&!dev&&!perks&&!points,note:notes.join(' · ')};
}
export async function googleBenefits(call){
 const load=k=>probePortal(call,k);
 const [one,perks]=await Promise.all([load('one'),load('perks')]);
 if(one?.authRequired&&perks?.authRequired)return {rows:[],stale:true,error:'浏览器会话未确认',authRequired:true};
 const detail=key=>{const matches=perks?.items?.filter(x=>x.id===key)||[];return matches.length===1?probePortal(call,key,benefitPage(matches[0].path)):null};
 const [dev,points,play,store]=await Promise.all([load('dev'),load('points'),detail('play'),detail('store')]);
 const verified=d=>d?.authRequired?null:d;
 const report=describeBenefits({one:verified(one),dev:verified(dev),perks:verified(perks),points:verified(points),play:verified(play),store:verified(store)});
 if(!report.rows.length&&[one,dev,perks,points].some(d=>d?.authRequired))return {...report,error:'浏览器会话未确认',authRequired:true};
 return report;
}
