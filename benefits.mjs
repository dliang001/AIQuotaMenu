// Only official, rendered pages. No auth storage, private APIs, billing changes or redemption.
export const portals=Object.freeze({
 studio:'https://aistudio.google.com/billing',dev:'https://me.developers.google.com/benefits',
 one:'https://one.google.com/',perks:'https://one.google.com/benefits',points:'https://one.google.com/ai/activity',
 flow:'https://flow.google.com/',notebook:'https://notebooklm.google.com/',workspace:'https://workspace.google.com/',
 antigravity:'https://antigravity.google/',openaiPlan:'https://chatgpt.com/settings/billing',overview:'https://platform.openai.com/settings/organization/billing/overview'
});
export function playPage(path){return typeof path==='string'&&/^\/benefits\/[a-f0-9]{32}$/i.test(path)?'https://one.google.com'+path:portals.perks}
// Serialized to Chrome. Only enums, allowlisted offer paths, numeric amounts and period labels leave the target.
export function inspectBenefits(key,url){
 const expected=new URL(url);
 if(location.origin!==expected.origin)return location.hostname==='accounts.google.com'?{login:true}:null;
 if(location.pathname.replace(/\/$/,'')!==expected.pathname.replace(/\/$/,'')||!document.body)return null;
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
    monthly.push({month,total,balance,offer});
   }else if(/Google Cloud annual credit$/i.test(title))annual=balance;
   else if(/Gen AI Developer Credit$/i.test(title))special=balance;
   else if(/Cloud credit bonus/i.test(title)&&/certification/i.test(t))cert=true;
   else if(/Monthly Google Skills credits/i.test(title))skills=t.match(/(\d{1,5}) credits each month/i)?.[1];
   else if(/\bColab\b/i.test(title))colab=true;
  }
  return {monthly,annual,special,skills,cert,colab};
 }
 if(key==='one'){
  const plan=lines.map(x=>x.match(/^(?:Google AI )?(Ultra|Pro|Plus)(?: \(\d+ TB\))?$/i)?.[1]).find(Boolean);
  const storage=lines.map(l=>l.match(/^(\d+(?:\.\d+)?\s*[GMT]B)\s+(?:of|\/)\s+(\d+(?:\.\d+)?\s*[GMT]B)$/i)).find(Boolean);
  if(storage&&/Member since|Member benefits|会员权益|成为会员/i.test(text))return {plan,usage:storage[1],storage:storage[2]};
 }
 if(key==='points'&&/AI credits activity|AI (?:点数|积分)活动/i.test(text)){
  const hit=lines.map((l,i)=>/^AI (credits|积分|点数)$/i.test(l)?lines[i+1]:'').filter(x=>/^(?:\d{1,8}|\d{1,3}(?:,\d{3})+)$/.test(x));
  if(hit.length===1)return {points:hit[0]};
 }
 if(key==='perks'&&/Your current benefits|您当前的权益|你的当前权益/i.test(text)){
  const count=lines.map(l=>l.match(/^(\d{1,3}) available$/i)?.[1]).find(Boolean);
  const playNode=get(document,'div,h2,h3,span').find(n=>/^Claim your Google Play Points upgrade today$/i.test(norm(n.innerText)));
  const link=playNode?.parentElement?.querySelector('a[href]');
  const path=link?.origin===location.origin&&/^\/benefits\/[a-f0-9]{32}$/i.test(link.pathname)?link.pathname:null;
  if(!count&&!playNode)return null;
  return {count,path,play:!!playNode,flow:/Google Flow and the next wave|Google Flow 与/i.test(text),workspace:/Gemini in Gmail, Docs|Gmail.*Docs.*Gemini/i.test(text),notebook:/NotebookLM/i.test(text)};
 }
 if(key==='play'&&/Google Play Points/i.test(text)){
  const claimable=actions(document).some(a=>/^Claim benefit$|^领取权益$/i.test(a));
  if(!claimable&&!/already claimed|已领取/i.test(text))return null;
  return {claimable,us:/Valid in US only|US resident/i.test(text),gold:/gold (?:level|status)/i.test(text)};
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
   if(reply?.exceptionDetails||!d||d.login){prev='';continue}
   const sig=JSON.stringify(d);
   if(sig===prev&&Date.now()-start>=4000)return d;
   prev=sig;
  }
 }catch{}finally{if(target)await call('Target.closeTarget',{targetId:target.targetId}).catch(()=>{})}
 return null;
}
export function dollars(v){return typeof v==='string'&&/^(?:\d{1,8}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(v)?'$'+Number(v.replaceAll(',','')).toFixed(2):null}
export function describeBenefits({one,dev,perks,points,play}){
 const rows=[];
 const row=(label,value,target,action='查看',offer=false)=>rows.push({label,value,target,action,offer});
 const monthly=dev?.monthly||[];
 for(const m of monthly.slice(0,12)){
  const total=dollars(m.total),left=dollars(m.balance);
  const title=m.month?'开发者赠金 · '+m.month:'开发者月赠';
  const detail=left&&total&&Number(left.slice(1))<=Number(total.slice(1))?`剩余 ${left} / ${total}`:'余额待核实';
  row(title,detail+(m.offer?' · 有领取入口':''),'dev',m.offer?'去领取':'核对',!!m.offer);
 }
 if(!monthly.length)row('开发者月赠',dev?'未列出月赠批次':'未读到权益页','dev','核对');
 if(perks?.play)row('Google Play Points',play?.claimable?`${play.gold?'黄金等级':'升级'}${play.us?' · 仅限美国':''} · 须确认资格`:'升级活动 · 资格待核实',perks.path?'play':'perks',play?.claimable?'看条件':'核对',!!play?.claimable);
 row('Flow',perks?.flow?'会员页列有此权益 · 次数未公布':'未核实专属次数','flow','打开');
 row('Google AI 点数',points?.points!=null?points.points+' 点 · 非 Flow 剩余次数':'点数待核实','points','查明细');
 row('Gemini','见「网页」用量，不折算为 API 金额','gemini','看用量');
 row('Antigravity','见「Agent」各模型窗口','antigravity','打开');
 row('NotebookLM',perks?.notebook?'会员权益页已列出':'未核实版本与用量','notebook','打开');
 row('Workspace',perks?.workspace?'会员页列有 Gmail、Docs 内置 Gemini':'会员权益待核实','workspace','打开');
 row('Google One',one?`存储已用 ${one.usage} / ${one.storage}`:'未读到存储用量','one');
 row('开发者权益 / Colab',!dev?'读取失败，请到官网核实':dev.colab?'列有 Colab 权益，请核实条件':'未见单列 Colab 算力赠送','dev','核对');
 if(dollars(dev?.special)||dollars(dev?.annual))row('其他云赠金',`Gen AI 专项 ${dollars(dev.special)??'待核实'} · 年度 ${dollars(dev.annual)??'待核实'}`,'dev');
 if(dev?.cert)row('Cloud 认证奖励','需满足认证条件 · 不计入余额','dev','看条件');
 if(dev?.skills)row('Google Skills',`每月 ${dev.skills} 学习积分 · 非 API 赠金`,'dev');
 row('全部会员权益',perks?.count?`官网列出 ${perks.count} 项 · 不代表均可领取`:'查看资格、兑换条件和历史','perks','去官网');
 return {rows,sub:one?.plan?'Google AI '+one.plan:'Google 权益',playPath:perks?.path||undefined,stale:false,note:(!one||!dev||!perks||!points)?'部分页面未核实':''};
}
export async function googleBenefits(call){
 const load=k=>probePortal(call,k);
 const [one,perks]=await Promise.all([load('one'),load('perks')]);
 const [dev,points,play]=await Promise.all([load('dev'),load('points'),perks?.path?probePortal(call,'play',playPage(perks.path)):null]);
 return describeBenefits({one,dev,perks,points,play});
}
