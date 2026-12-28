// Billing grants: browser-only, no API keys, auth tokens, or billing mutations.
// This function is serialized into the isolated Chrome tab. Only mapped metadata leaves it.
export function inspectGrants(id,privatePage){
 const host=id==='geminiAPI'?'console.cloud.google.com':'platform.openai.com';
 if(location.origin!=='https://'+host){
  return ['accounts.google.com','auth.openai.com','auth0.openai.com'].includes(location.hostname)?{login:true}:null;
 }
 const path=location.pathname.replace(/\/$/,'');
 if(/^\/(?:auth\/)?(?:login|signup|sign-in)(?:\/|$)/.test(path))return {login:true};
 if(!document.body)return null;
 const norm=s=>String(s??'').trim().replace(/\s+/g,' ');
 const all=(r,s)=>[...r.querySelectorAll(s)];
 const text=e=>norm(e?.innerText);
 if(/just a moment|请稍候|security verification|security check|正在验证/i.test(document.title))return {challenge:true};
 if(id==='geminiAPI' && path==='/billing'){
  if(!privatePage)return null;
  const hrefs=all(document,'a[href]').map(a=>a.href).filter(h=>/^https:\/\/console\.cloud\.google\.com\/billing\/[a-z0-9]{6}-[a-z0-9]{6}-[a-z0-9]{6}\/?(?:\?|$)/i.test(h));
  const paths=[...new Set(hrefs.map(h=>new URL(h).pathname.replace(/\/$/,'')))];
  if(paths.length>1)return {multiple:true};
  if(paths.length!==1||window.__aqGoingToCredits)return null;
  if(document.querySelector('[aria-busy=true]')||performance.now()<2200)return null;
  // The user may have multiple billing accounts. Don't select one arbitrarily.
  if(!window.__aqFoundBillingAt){window.__aqFoundBillingAt=performance.now();return null}
  if(performance.now()-window.__aqFoundBillingAt<800)return null;
  const ix=new URL(location.href).searchParams.get('authuser');
  window.__aqGoingToCredits=true;location.assign(paths[0]+'/credits'+(ix&&/^\d{1,2}$/.test(ix)?'?authuser='+ix:''));return null;
 }
 const google=id==='geminiAPI';
 if(google&&!/^\/billing\/[a-z0-9]{6}-[a-z0-9]{6}-[a-z0-9]{6}\/credits(?:\/all)?$/i.test(path))return null;
 if(!google&&path!=='/settings/organization/billing/credit-grants')return null;
 const root=document.querySelector('main,[role=main]')||document.body;
 if(!google && /Sign up or login with an OpenAI account|Log in to (?:the )?OpenAI|登录或注册/i.test(text(document.body)))return {login:true};
 const head={
  name:/^(?:Credit name|Name|Description|Grant name|Source|Credit type|说明|名称|描述|积分名称|赠金名称|抵扣金名称)$/i,
  status:/^(?:Status|State|状态|州)$/i,
  left:/^(?:Remaining value|Amount remaining|Balance|Remaining balance|Remaining|Available|Available balance|Credit balance|Remaining amount|剩余金额|剩余价值|平衡|余额|剩余|可用余额)$/i,
  total:/^(?:Original value|Amount|Original amount|Total|Granted amount|Total granted|Initial amount|Initial value|Original grant|Grant amount|初始金额|原始金额|原始价值|金额|总额|赠送金额)$/i,
  used:/^(?:Used|Used amount|Spent|Consumed|已使用|已用)$/i,
  end:/^(?:End date|Expires|Expiry date|Expiration date|Expiration|Expires on|Expires at|到期时间|到期日期|过期|到期|结束日期|到期日|有效期至)$/i,
  start:/^(?:Start date|Received|Granted on|Effective date|Granted at|Created at|开始日期|发放日期|收到日期|已接收|已收到|收到)$/i
 };
 const safe=s=>s.length<48&&!/@|https?:|[a-zA-Z0-9_-]{18,}/i.test(s)?s:'';
 const tables=all(root,'table,[role=table],[role=grid]');
 if(!tables.length)tables.push(root);
 const rows=[];let loaded=false,seenOther=false;
 for(const table of tables){
  const headers=all(table,'th,[role=columnheader]').map(text);
  if(!headers.length)continue;
  const ix=Object.fromEntries(Object.entries(head).map(([k,re])=>[k,headers.findIndex(s=>re.test(s))]));
  // Current OpenAI Platform: Received / State / Balance ($left / $total) / Expires.
  const platformGrant = !google && ix.status>=0 && ix.left>=0 && ix.start>=0
   && headers.some(s=>/^(?:Received|已接收|已收到|收到)$/i.test(s)) && headers.some(s=>/^(?:Balance|平衡|余额)$/i.test(s));
  if(platformGrant){
   for(const row of all(table,'tbody tr,[role=row]')){
    const cells=all(row,'td,[role=cell],[role=gridcell]');if(cells.length<headers.length)continue;
    const status=text(cells[ix.status]),balance=text(cells[ix.left]),start=text(cells[ix.start]);
    const end=ix.end>=0?text(cells[ix.end]):'';
    if(!status||!balance)continue;
    loaded=true;
    rows.push({kind:'platform',balance:safe(balance),status:safe(status),start:safe(start),end:safe(end)});
   }
   continue;
  }
  if(ix.name<0||Math.max(ix.left,ix.total)<0)continue;
  for(const row of all(table,'tbody tr,[role=row]')){
   const cells=all(row,'td,[role=cell],[role=gridcell]');if(!cells.length||cells.length<headers.length)continue;
   const cell=k=>text(cells[ix[k]]);const name=cell('name'); if(!name)continue;
   loaded=true;
   const match=google?/Google Developer Program.*\bCREDIT_TYPE_MONTHLY\b/i.test(name):/(?:ChatGPT|OpenAI)\s*(?:Pro|Business|subscription|monthly|plan|workspace)|ChatGPT.*(?:credit|benefit)|(?:subscription|monthly) (?:API )?(?:credits?|grant)|ChatGPT.*(?:赠金|订阅)/i.test(name);
   if(!match){seenOther=true;continue}
   rows.push({kind:google?'gdp-monthly':'chatgpt',left:safe(cell('left')),total:safe(cell('total')),used:safe(cell('used')),status:safe(cell('status')),start:safe(cell('start')),end:safe(cell('end'))});
  }
 }
 if(rows.length){
  const paged=all(root,'button,[role=button],a').some(a=>a.getClientRects().length&&!a.disabled&&a.getAttribute('aria-disabled')!=='true'&&/^(next(?: page)?|下一页)$/i.test(norm(a.getAttribute('aria-label')||text(a))));
  return {grants:rows,paged};
 }
 if(loaded&&seenOther)return {noMonthly:true};
 if(!google&&/no (?:active )?credit grants|no grants available|no credits to display|暂无赠金/i.test(text(root)))return {noMonthly:true};
 if(!google&&/you (?:do not|don't) have (?:access|permission)|only organization owners|无权访问/i.test(text(root)))return {permission:true};
 return null;
}

function usd(s){
 const text=String(s??'').trim().replace(/^([\d.,]+)\s*(?:美元|美金|USD)$/i,'USD $1');
 const m=text.match(/^(?:\$|US\$|USD\s*)\s*((?:\d{1,3}(?:,\d{3})+|\d{1,8}))(?:\.(\d{1,2}))?(?:\s+USD)?$/i);
 if(!m)return null;
 const cents=Number(m[1].replaceAll(',',''))*100+Number((m[2]||'').padEnd(2,'0'));
 return Number.isSafeInteger(cents)&&cents>=0?cents:null;
}
function usdPair(s){
 const parts=String(s??'').trim().split(/\s*\/\s*/);if(parts.length!==2)return [null,null];
 return [usd(parts[0]),usd(parts[1])];
}
function cash(n){return '$'+(n/100).toFixed(2)}
export function civilDate(v){
 const s=String(v||'').trim();let y,m,d;
 const iso=s.match(/^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})日?$/);
 const en=s.match(/^(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?) (\d{1,2}),? (\d{4})$/i);
 if(iso){[,y,m,d]=iso.map(Number)}else if(en){y=+en[3];m='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(en[1].slice(0,3).toLowerCase())+1;d=+en[2]}else return '';
 const dt=new Date(Date.UTC(y,m-1,d));if(y<2000||y>2200||dt.getUTCMonth()+1!==m||dt.getUTCDate()!==d||dt.getUTCFullYear()!==y)return '';
 return dt.toISOString().slice(0,10);
}
export function parseGrants(data,id,asOf=new Date()){
 const bad=t=>{throw Error(t)};
 const google=id==='geminiAPI';if(!google&&id!=='openaiAPI')bad('未识别额度格式');
 if(data?.login)bad(google?'请登录 Google Cloud':'请登录 OpenAI Platform 查看月赠金');
 if(data?.challenge)bad('请在账单页完成浏览器验证');
 if(data?.multiple)bad('多个结算账号，请打开指定赠金页');
 if(data?.permission)bad('需组织所有者权限查看赠金');
 if(data?.noMonthly)bad('当前账单未列出订阅月赠金');
 const expected=google?'gdp-monthly':'chatgpt';
 const today=[asOf.getFullYear(),String(asOf.getMonth()+1).padStart(2,'0'),String(asOf.getDate()).padStart(2,'0')].join('-');
 const rows=[];
 for(const item of data?.grants||[]){
  if(item.kind!==expected&&(google||item.kind!=='platform'))continue;
  const status=String(item.status||'').trim().replace(/^(已停用|已禁用|不可用|非活动|非活跃|未激活|不活跃)$/,'Inactive').replace(/^(活跃|已激活|活动|使用中)$/,'Active');
  const inactive=!google&&/^(?:inactive|unavailable)$/i.test(status);
  if(google){
   if(/expired|pending|void|revoked|cancelled|canceled|inactive|过期|失效|撤销|待生效/i.test(status))continue;
   if(status&&!/^(?:available|active|used|consumed|depleted|exhausted|applied|已用完|已使用|可用|有效|生效中)$/i.test(status))continue;
  } else {
   if(status&&!/^(?:available|active|used|consumed|depleted|exhausted|applied|inactive|unavailable|已用完|已使用|可用|有效|生效中|不可用)$/i.test(status))continue;
  }
  const end=civilDate(item.end),start=civilDate(item.start);
  if(item.kind==='platform'&&(!start||!status))continue;
  if((start&&start>today)||(start&&end&&start>end))continue;
  if(google&&end&&end<today)continue;
  // For an active OpenAI grant an expiry must be understood. Historical Inactive rows
  // sometimes show '-' when deactivated; preserve their date/source values as-is.
  const expirySpecified=item.end&&!/^(?:—|-|never|no expiry|永久有效|永不过期|无)$/i.test(item.end);
  if(expirySpecified&&!end)continue;
  if(!status&&!end)continue;
  if(!inactive&&end&&end<today)continue;
  let left,total,used;
  if(item.balance!==undefined){[left,total]=usdPair(item.balance);if(left!==null&&total!==null)used=total-left}
  else {
   left=usd(item.left);total=usd(item.total);used=usd(item.used);
   if(total===null&&left===null)continue;
   if(total===null&&used!==null&&left!==null)total=left+used;
   if(left===null&&total!==null&&used!==null)left=total-used;
  }
  if(left===null||left<0||total===null||total<=0||left>total||(used!==null&&(used<0||left+used!==total)))continue;
  if(/^(used|consumed|depleted|exhausted|已用完)$/i.test(status)&&left!==0)continue;
  const label=google?'开发者月赠 · 共享':start?start.slice(5).replace('-','/')+' 赠金':'赠金';
  rows.push({label,value:`${cash(left)} / ${cash(total)}`,percent:100*left/total,amountLeft:cash(left),amountTotal:cash(total),spent:inactive?undefined:cash(total-left),endDate:end||undefined,startDate:start||undefined,grantStatus:status||undefined,unavailable:inactive||undefined});
  if(/^(?:never|no expiry|永久有效|永不过期)$/i.test(item.end))rows.at(-1).noExpiry=true;
 }
 if(!rows.length)bad('未读到有效月赠金明细');
 if(google)rows.sort((a,b)=>(a.endDate||'').localeCompare(b.endDate||''));
 else rows.sort((a,b)=>(b.startDate||'').localeCompare(a.startDate||''));
 const limited=data.paged||rows.length>8;
 const unknown=!google&&rows.length!==data.grants.length;
 const note=google ? (limited?'仅列部分批次，详见 Cloud 账单':'') : unknown||limited?'仅展示已识别明细，不推算总余额':rows.some(r=>r.unavailable)?(rows.every(r=>r.unavailable)?'所列赠金均已停用':'停用批次不计入可用赠金'):'';
 if(!google)rows.sort((a,b)=>Number(!!a.unavailable)-Number(!!b.unavailable));
 return {rows:rows.slice(0,8),sub:google?'Google Cloud':'Platform 赠金',note,stale:false};
}
