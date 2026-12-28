// Local read-only adapters. No shell, no token refresh, no cookies, no model calls.
import {serveAccount,syncAccount} from './accounts.mjs';
import {inspectGrants,parseGrants,civilDate} from './grants.mjs';
import {epoch,windowEnd,countdown,resetHint} from './deadlines.mjs';
import {routeProfiles,profileIssue,ambiguous,openPortal,changed,slotIssue} from './profiles.mjs';
import {portals,inspectBenefits,probePortal,googleBenefits,playPage,benefitPage,dollars} from './benefits.mjs';
import {readFileSync,existsSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {setTimeout as sleep} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
const home=homedir();
const bins=['.local/bin','.hermes/node/bin','.kimi-code/bin'].map(s=>join(home,s)).concat(['/opt/homebrew/bin','/usr/local/bin','/usr/bin','/bin','/usr/sbin','/sbin']);
const env={PATH:bins.join(':'),HOME:home,LANG:'en_US.UTF-8',LC_ALL:'en_US.UTF-8',NO_COLOR:'1'};
for(const k of ['USER','LOGNAME','TMPDIR','__CF_USER_TEXT_ENCODING']) if(process.env[k])env[k]=process.env[k];
const children=new Set();
const now=()=>Math.floor(Date.now()/1000);
const fail=reason=>{throw new Error(reason)};
const cleanError=new Set([profileIssue,ambiguous,changed,slotIssue,'请登录 Google Cloud','请登录 OpenAI Platform 查看月赠金','请在账单页完成浏览器验证','多个结算账号，请打开指定赠金页','需组织所有者权限查看赠金','当前账单未列出订阅月赠金','未读到有效月赠金明细','请打开赠金页核对余额','请在 ChatGPT 设置中完成验证','此 Chrome 未登录','已登录，未显示用量','未检测到应用或网页','CLI 未授权 · 已配置代理','CLI 未授权','需在用量页查看','页面未提供明确用量','网页已登录，未给出余量','浏览器会话未确认','未安装 CLI','查询超时','未登录','需重新登录','凭据已过期','未配置密钥','未配置账号','接口暂不可用','未返回额度','未识别额度格式','请打开 Chrome','未连接 Chrome 9222','页面未返回额度','网页未展示额度','网页需登录','打开网页后检测','未检测到额度提示','读取受限，稍后再试','用量页未更新','需在网页查看','已登录，需在用量页查看','浏览器不支持隐藏页','用量页加载超时','未找到用量页','请检查账号状态']);
// Machine-readable signal for the scheduler. A signed-in status or a network
// error must not be treated as a request to sign in again.
const loginErrors=new Set(['请登录 Google Cloud','请登录 OpenAI Platform 查看月赠金','请在账单页完成浏览器验证','请在 ChatGPT 设置中完成验证','此 Chrome 未登录','CLI 未授权 · 已配置代理','CLI 未授权','浏览器会话未确认','未登录','需重新登录','凭据已过期','网页需登录']);
export function needsSignIn(report){return report.authRequired===true||loginErrors.has(report.error)}
function checked(v){return typeof v==='number'&&Number.isFinite(v)}

function entitlement(s){return typeof s==='string'&&/^[a-zA-Z0-9 _+.-]{1,22}$/.test(s)?s.replace(/^prolite$/i,'Pro Lite').replace(/^\w/,c=>c.toUpperCase()):''}
function labelMins(v){return v===10080?'每周':v===1440?'每日':v===43200?'30 天':Number.isInteger(v)&&v>0?(v%60===0?`${v/60} 小时`:`${v} 分钟`):'当前'}
function metric(label,percent,reset,extra={}){if(!checked(percent)||percent<0||percent>100)return null;return {label,percent,reset:undefined,...windowEnd(reset),...extra}}
function result(rows,sub='',note='',stale=false){rows=rows.filter(Boolean);if(!rows.length)fail('未返回额度');return {rows,sub,note,stale}}
function exec(cmd,args,mode='text',timeout=12000){
 const file=bins.map(s=>join(s,cmd)).find(s=>existsSync(s));if(!file)fail('未安装 CLI');
 return new Promise((resolve,reject)=>{
  const p=spawn(file,args,{cwd:home,env,stdio:['pipe','pipe','ignore'],detached:true});children.add(p);
  let done=false,buf='',bytes=0;
  const end=(err,value)=>{if(done)return;done=true;clearTimeout(timer);p.stdin.end();if(p.pid&&p.exitCode===null){try{process.kill(-p.pid,'SIGTERM')}catch{};setTimeout(()=>{if(p.exitCode===null&&p.signalCode===null){try{process.kill(-p.pid,'SIGKILL')}catch{}}},850).unref()};err?reject(Error(err)):resolve(value)};
  const timer=setTimeout(()=>end('查询超时'),timeout);
  p.once('error',()=>end('未安装 CLI'));p.stdin.on('error',()=>{});
  p.once('close',code=>{children.delete(p);if(done)return;if(mode==='text'&&buf){try{return end(null,JSON.parse(buf))}catch{}}end(code===0?'未返回额度':'接口暂不可用')});
  p.stdout.on('data',b=>{bytes+=b.length;if(bytes>1024*1024)end('未识别额度格式')});
  if(mode==='text'){p.stdin.end();p.stdout.setEncoding('utf8');p.stdout.on('data',s=>buf+=s);return}
  const send=(id,method,params)=>{if(!done)p.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method,params})+'\n')};
  const reader=createInterface({input:p.stdout,crlfDelay:Infinity});let account;
  reader.on('line',line=>{if(done)return;let r;try{r=JSON.parse(line)}catch{return}if(![1,2,3].includes(r.id)||!('result' in r||'error' in r))return;
   if(r.error){const msg=String(r.error.message);return end(/auth|sign in|login|401|token/i.test(msg)?'需重新登录':/429|rate limit/i.test(msg)?'读取受限，稍后再试':'接口暂不可用')}
   if(r.id===1){if(mode==='codex'){send(undefined,'initialized',{});send(2,'account/read',{refreshToken:false})}else send(3,'_x.ai/billing',{})}
   else if(r.id===2){account=r.result?.account;if(!account)return end('未登录');send(3,'account/rateLimits/read',{})}
   else end(null,{...r.result,account});
  });
  const clientInfo={name:'aiquotamenu',version:'1.0',title:'AIQuotaMenu'};
  send(1,'initialize',mode==='codex'?{clientInfo}:{protocolVersion:1,clientCapabilities:{fs:{readTextFile:false,writeTextFile:false},terminal:false},clientInfo});
 })
}
export function parseCodex(d){
 const main=d.rateLimits, by=d.rateLimitsByLimitId||{};
 const sets=Object.keys(by).length?Object.entries(by):[['codex',main]];
 if(main&&!sets.some(([id])=>id===(main.limitId||'codex')))sets.unshift([main.limitId||'codex',main]);
 const rows=[];
 for(const [id,v] of sets){for(const w of [v?.primary,v?.secondary]){
  if(!w||!checked(w.usedPercent)||w.usedPercent<0)continue;
  const prefix=id==='codex'?'':`${entitlement(v.limitName||id)||'专项'} · `;
  const period=labelMins(w.windowDurationMins);rows.push(metric(prefix+(period==='每周'?'每周共享':period),Math.max(0,100-w.usedPercent),w.resetsAt??w.resets_at));
 }}
 const reset=d.rateLimitResetCredits;
 if(Number.isSafeInteger(reset?.availableCount)&&reset.availableCount>0){
  const visible=Array.isArray(reset.credits)?reset.credits.filter(x=>x?.resetType==='codexRateLimits'&&x?.status==='available'):[];
  const byExpiry=new Map();
  let unknown=reset.availableCount;
  for(const x of visible.length<=reset.availableCount?visible:[]){
   const expires=epoch(x.expiresAt),endDate=civilDate(x.expiresAt);
   if(!expires&&!endDate)continue;
   unknown--;
   if(expires&&expires<=now())continue;
   const key=expires||endDate;
   byExpiry.set(key,(byExpiry.get(key)||0)+1);
  }
  const sortKey=k=>typeof k==='number'?new Date(k*1000).toISOString():k;
  for(const [key,count] of [...byExpiry].sort(([a],[b])=>sortKey(a).localeCompare(sortKey(b)))){
   rows.push({label:'赠送重置券',value:count+' 次',...(typeof key==='number'?{expires:key}:{endDate:key})});
  }
  if(unknown>0)rows.push({label:'赠送重置券',value:unknown+' 次'});
 }
 return result(rows,[entitlement(main?.planType||d.account?.planType),''].filter(Boolean).join(' · '),d.ordinaryUsageAllowed===false?'常规用量已受限':'');
}
export function parseAgy(d){
 const rows=[];if(d.status!=='SUCCESS'||d.command?.name!=='usage')fail('请检查账号状态');
 for(const g of d.command.data.groups){const buckets=[...g.buckets].sort((a,b)=>(a.window==='5h'?0:1)-(b.window==='5h'?0:1));
  for(const b of buckets){let name=/^gemini/i.test(g.name)?'Gemini':/claude.*gpt/i.test(g.name)?'Claude / GPT':entitlement(g.name);if(!name||!checked(b.remaining_fraction))continue;
   const w=({weekly:'每周','5h':'5 小时',daily:'每日'})[b.window]||entitlement(b.window);rows.push(metric(name+' · '+w,b.remaining_fraction*100,b.reset_time));
  }
 }
 return result(rows,'Google','');
}
async function authenticated(url,token){
 if(!token)fail('未配置密钥');const r=await fetch(url,{redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/json'},signal:AbortSignal.timeout(10000)});
 if([401,403].includes(r.status))fail('需重新登录');if(r.status===429)fail('读取受限，稍后再试');if(!r.ok)fail('接口暂不可用');return r.json();
}
async function deepseek(){
 let key;try{key=readFileSync(join(home,'.hermes','.env'),'utf8').match(/^[ \t]*(?:export +)?DEEPSEEK_API_KEY[ \t]*=[ \t]*['"]?([^\s'"#]+)/m)?.[1]}catch{}
 const d=await authenticated('https://api.deepseek.com/user/balance',key);
 return result((d.balance_infos||[]).filter(b=>/^[A-Z]{3}$/.test(b.currency)&&/^-?\d+(\.\d+)?$/.test(String(b.total_balance))).map(b=>({label:b.currency,value:String(b.total_balance),negative:Number(b.total_balance)<0})),'账户余额',d.is_available===false?'账号余额不可用':'');
}
export function parseKimi(d){
 const rows=[]; for(const [key,title] of [['limit_5h','5 小时'],['limit_7d','每周'],['limit_month_total','每月总额']]){const w=d.usages?.[key];if(checked(w?.used_ratio)&&w.used_ratio>=0)rows.push(metric(title,100*Math.max(0,1-w.used_ratio),w.reset_time))}
 function counts(w,label){if(!w||!(Number(w.limit)>0))return;const left=w.remaining!=null?Number(w.remaining):w.used!=null?Number(w.limit)-Number(w.used):NaN;rows.push(metric(label,Math.max(0,left)/Number(w.limit)*100,w.resetTime||w.reset_time))}
 if(!rows.length){counts(d.usage,'每周');for(const w of d.limits||[]){const unit=({TIME_UNIT_MINUTE:1,TIME_UNIT_HOUR:60,TIME_UNIT_DAY:1440})[w.window?.timeUnit];if(unit)counts(w.detail,labelMins(w.window.duration*unit))}}
 return result(rows,'Kimi Code');
}
async function kimi(){let d;try{d=JSON.parse(readFileSync(join(home,'.kimi-code','credentials','kimi-code.json'),'utf8'))}catch{fail('未登录')}
 if(!d.access_token)fail('未登录');if(epoch(d.expires_at)<=now()+5)fail('凭据已过期');return parseKimi(await authenticated('https://api.kimi.com/coding/v1/usages',d.access_token))}
async function grok(){
 let d;
 try {d=await exec('grok',['agent','stdio'],'grok')}
 catch(e){if(e.message!=='需重新登录')throw e;
  let proxy=false;try{proxy=/^\s*model_provider\s*=\s*["']opencodex["']/m.test(readFileSync(join(home,'.grok','config.toml'),'utf8'))}catch{}
  fail(proxy?'CLI 未授权 · 已配置代理':'CLI 未授权');
 }
 return parseGrokCLI(d);
}
export function parseGrokCLI(d){
 const c=d.config||{}, current=c.currentPeriod??c.current_period,period=current?.type;
 const label=period==='USAGE_PERIOD_TYPE_WEEKLY'?(c.isUnifiedBillingUser===true?'每周共享额度':'每周'):period==='USAGE_PERIOD_TYPE_MONTHLY'?'每月':'订阅额度';
 // A weekly window must never inherit the monthly invoice or renewal date.
 const end=current?.end??current?.endTime??current?.end_time??c.resetAt??(period==='USAGE_PERIOD_TYPE_WEEKLY'?undefined:c.billingPeriodEnd??d.billingCycle?.billingPeriodEnd);
 if(checked(c.creditUsagePercent)&&c.creditUsagePercent>=0&&c.creditUsagePercent<=100)return result([metric(label,100-c.creditUsagePercent,end)],entitlement(d.subscription_tier));
 if(d.monthlyLimit?.val>0&&checked(d.usage?.totalUsed?.val))return result([metric('每月',100*Math.max(0,1-d.usage.totalUsed.val/d.monthlyLimit.val),d.billingCycle?.billingPeriodEnd)]);
 fail('未返回额度');
}
async function claude(){const d=await exec('claude',['auth','status']);if(!d.loggedIn)fail('未登录');fail('已登录，需在用量页查看')}
// Origin-restricted Chrome use. No debugger discovery beyond loopback, cookies, or chat text.
const sites={...portals,play:portals.perks,benefit:portals.perks,geminiAPI:'https://console.cloud.google.com/billing',openaiAPI:'https://platform.openai.com/settings/organization/billing/credit-grants',gemini:'https://gemini.google.com/usage',claudeWeb:'https://claude.ai/settings/usage',chatgpt:'https://chatgpt.com/settings/usage',grokWeb:'https://grok.com/dashboard/billing',workbuddy:'https://www.workbuddy.cn/profile/plans-usage',kimiWeb:'https://www.kimi.com/code/console',minimax:'https://platform.minimax.cn/console/usage'};
// Discovery evidence is a hint, never a plan or a login. Only check exact known application and CLI paths.
const desktopApps={workbuddy:['WorkBuddy AI','WorkBuddy'],kimiWeb:['Kimi','Kimi Code'],minimax:['MiniMax Code','MiniMax Design','MiniMax','MiniMax Agent']};
const tools={grok:'grok',kimi:'kimi',agy:'agy',claude:'claude',codex:'codex'};
export function discover(id,exists=existsSync){
 const found=(desktopApps[id]||[]).filter(name=>['/Applications',join(home,'Applications')].some(dir=>exists(join(dir,`${name}.app`,'Contents','Info.plist'))));
 if(found.length)return found.join(' / ');
 if(tools[id]&&bins.some(dir=>exists(join(dir,tools[id]))))return 'CLI';
 if(id==='kimiWeb'&&bins.some(dir=>exists(join(dir,'kimi'))))return 'Kimi CLI';
 return '';
}
export function matchingSite(id,tab){
 if(tab.type!=='page'||!sites[id])return false;
 try{return new URL(tab.url).origin===new URL(sites[id]).origin}catch{return false}
}
export function workSummary(packages){
 const credits=packages.filter(p=>typeof p?.unit==='string'&&p.unit.toLowerCase()==='credits');
 if(!credits.length)fail('未返回额度');
 const batches=new Map();
 for (const p of credits){
  if(![p.total,p.left].every(v=>/^(?:\d+)(?:\.\d+)?$/.test(String(v))&&Number.isFinite(Number(v))))fail('未识别额度格式');
  const deadline=windowEnd(p.cycleEnd);
  const key=JSON.stringify(deadline);
  const b=batches.get(key)??{total:0,left:0,deadline};
  b.total+=Number(p.total);b.left+=Number(p.left);batches.set(key,b);
 }
 const fmt=n=>n.toLocaleString('zh-CN',{maximumFractionDigits:4});
 const rows=[];
 for(const {total,left,deadline} of batches.values()){
  if(!Number.isFinite(total)||!Number.isFinite(left))fail('未识别额度格式');
  if(total>0&&left<=total)rows.push(metric('积分比例',100*(left/total),undefined,deadline));
  rows.push({label:'剩余积分',value:total>0?`${fmt(left)} / ${fmt(total)}`:fmt(left),...deadline});
 }
 return result(rows,'套餐与用量');
}
// Strict labels only. A bare percentage is ambiguous; never decide the direction by guessing.
export function parsePanel(lines,id){
 const rows=[];const rules=[[/^(?:5\s*小时(?:用量|限额|额度|使用量)?|5[- ]?hour(?: usage| limit)?|current session|当前会话)$/i,'5 小时'],[/^(?:每周(?:限额|用量|额度|使用量)?|周(?:用量|限额|额度)|weekly(?: usage| limit| credits)?|本周用量|7\s*天用量)$/i,'每周'],[/^(?:总使用量|本月用量|每月限额|月用量|monthly(?: usage| credits| limit)?|total usage)$/i,'月度'],[/^(?:积分|点数|credit usage|credits|用量|使用量|usage|included usage|额度用量|套餐用量)$/i,'订阅用量']];
 let label='',budget=0,begin=0;
 const isHeading=s=>rules.some(([re])=>re.test(s));
 for(const [i,str] of lines.slice(0,90).entries()){
  if(typeof str!=='string'||str.length>78)continue;
  const s=str.trim();if(!s)continue;
  const rule=rules.find(([re])=>re.test(s));if(rule){label=rule[1];if(/总使用量|total usage/i.test(s))label='总用量';if(/当前会话|current session/i.test(s))label='当前';budget=3;begin=i+1;continue}
  if(!label||--budget<0)continue;
  const left=s.match(/^(?:剩余|可用|还剩|remaining)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*%$|^(\d+(?:\.\d+)?)\s*%\s*(?:left|remaining|剩余|可用)$/i);
  const used=s.match(/^(?:已消耗|已使用|已用|已使用了|used)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*%$|^(\d+(?:\.\d+)?)\s*%\s*(?:used|已用|已使用)$/i);
  if(!left&&!used)continue;
  const m=left||used,n=Number(m[1]||m[2]);if(!Number.isFinite(n)||n<0||n>100)continue;
  const key=label;if(rows.some(r=>r.label===key))fail('未识别额度格式');
  const next=lines[i+1];
  const nearby=lines.slice(begin,i);if(typeof next==='string'&&!isHeading(next))nearby.push(next);
  rows.push(metric(key,left?n:100-n,undefined,resetHint(nearby)));label='';
 }
 if(!rows.length)fail('页面未提供明确用量');return result(rows,id==='grokWeb'?'Grok 用量页':'用量页');
}
let profiles=null,routeFailure=null;
function client(group){if(routeFailure)throw routeFailure;return profiles.client(group)}
async function connect(){
 let sock;try{
  const u=new URL((await (await fetch('http://127.0.0.1:9222/json/version',{redirect:'error',signal:AbortSignal.timeout(1800)})).json()).webSocketDebuggerUrl);
  if(u.protocol!=='ws:'||!['127.0.0.1','localhost'].includes(u.hostname)||u.port!=='9222'||!u.pathname.startsWith('/devtools/browser/')||u.username||u.password)throw Error();
  sock=new WebSocket(u);await new Promise((yes,no)=>{const timer=setTimeout(no,2300);sock.onopen=()=>{clearTimeout(timer);yes()};sock.onerror=()=>{clearTimeout(timer);no()}})
 }catch{sock?.close();fail('未连接 Chrome 9222')}
 let seq=0;const active=new Map();sock.onmessage=e=>{const r=JSON.parse(e.data);active.get(r.id)?.(r)};
 function call(method,params={},sessionId){return new Promise((resolve,reject)=>{const id=++seq;const t=setTimeout(()=>{active.delete(id);reject(Error('查询超时'))},method==='Page.navigate'?15000:4500);active.set(id,r=>{clearTimeout(t);active.delete(id);if(r.error)reject(Error('接口暂不可用'));else resolve(r.result)});sock.send(JSON.stringify({id,method,params,sessionId}))})}
 return {call,close:()=>sock.close()};
}
// This function executes exclusively on the specified HTTPS origin. No page text leaves the tab except quota fields.
export async function inspect(site,origin,privatePage){
 const url=new URL(location.href);if(url.origin!==origin)return ['accounts.google.com','auth.openai.com','account.minimax.cn','auth.x.ai','accounts.x.ai','accounts.grok.com'].includes(url.hostname)&&/login|signin|auth|sign-in|accountchooser/i.test(url.pathname)?{login:true}:null;
 if(/\/(login|auth\/login|sign-in|signin)(?:\/|$)/i.test(url.pathname))return {login:true};
 const all=(s,root=document)=>[...root.querySelectorAll(s)];
 const visible=e=>e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
 if(!document.body)return null;
 if(/just a moment|security verification|security check|正在验证/i.test(document.title))return {challenge:true};
 const buttons=all('button, a[href*="login"], [role="button"], [role="menuitem"], [role="tab"]').filter(visible);
 if(site==='grokWeb'&&document.querySelector('[data-testid="anon-settings-button"]'))return {login:true};
 if(['workbuddy','kimiWeb','minimax'].includes(site)){
  if(document.readyState==='loading'&&!document.body.innerText.trim())return null;
  if(all('a,button,[role=button],h1,h2,span,div').some(e=>!e.childElementCount&&visible(e)&&/^(?:登录|请登录|立即登录|登录\/注册|扫码登录|手机号登录|登录后查看|登录后使用|sign in|log in)$/i.test(e.textContent.trim())))return {login:true};
  if(site==='workbuddy'&&url.pathname==='/profile/plans-usage'&&document.readyState!=='loading'&&document.body.innerText.length>18){
   // Exactly one read-only site request in a new isolated usage tab. No cookies or identifiers returned.
   if(window.__aqSummaryRead)return null;window.__aqSummaryRead=true;
   try{const res=await fetch('/billing/meter/get-user-resource-summary',{method:'POST',body:'{}',headers:{'Content-Type':'application/json'},credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(2400)});
    if([401,403].includes(res.status))return {login:true,definitive:true};if(!res.ok)return {unknown:true};
    const body=await res.json(),ps=body?.data?.Packages;
    if(!Array.isArray(ps))return {unknown:true};
    return {packages:ps.map(({CapacityUnit:unit,CycleTotalCapacity:total,CycleRemainCapacity:left,CycleEndTime:cycleEnd})=>({unit,total,left,cycleEnd}))};
   }catch{return {unknown:true}}
  }
  if(site==='workbuddy')return null;
  if(site==='kimiWeb'&&!url.pathname.startsWith('/code/console')||site==='minimax'&&!url.pathname.startsWith('/console/usage'))return null;
  const root=document.querySelector('main,[role=main]')||document.body;
  const lines=root.innerText.split('\n').map(s=>s.trim()).filter(s=>s.length<75&&!/@|https?:|\d{8}/i.test(s)&&/^(?:\d+(?:\.\d+)?\s*%|5\s*小时|7\s*天|每周|本周|每月|本月|周用量|月用量|已用|当前会话|已使用|剩余|已消耗|可用|总使用量|积分|用量|额度用量|总用量|5[- ]hour|weekly|monthly|current session|total usage|remaining|used|usage|credits|resets?\b|(?:下次)?重置|将于|.{1,40}后重置$)/i.test(s));
  if(lines.some(l=>l.includes('%')))return {lines};
  return null;
 }
 if(buttons.some(e=>/^(?:登录|登录或注册|登录或创建账户|sign in|log in|sign up or log in|log in or sign up)$/i.test(e.innerText?.trim())))return {login:true};
 const media=[];
 if(['grokWeb','gemini','chatgpt'].includes(site)){
  const allowed=e=>visible(e)&&!e.closest('article,aside,nav,[data-message-author-role],[contenteditable=true],[data-testid*=conversation],[data-testid*=message],[id*=onetrust]');
  const mediaTest=s=>s&&s.length<170&&/视频|图片|图像|生图|影片|圖像|圖片|\bimages?\b|\bvideos?\b/i.test(s)&&/remaining|left|limit|quota|allowance|out of |额度|上限|限额|还可|次数|剩余|剩餘|还能|可再生成/i.test(s)&&!/@|https?:/.test(s);
  for(const e of all('[role=alert],[role=status],[data-testid*="rate-limit"],[data-testid*="usage-limit"],[aria-label*="remaining" i],[aria-label*="剩余"]').filter(allowed)){
   const text=(e.innerText||e.getAttribute('aria-label')||'').trim();if(mediaTest(text))media.push(text);
  }
  if(site==='gemini'||site==='grokWeb')for(const e of all('[role=progressbar][aria-label], [aria-valuenow][aria-label], main li').filter(allowed)){
   if(e.closest('[aria-label*="by product" i]'))continue;
   const text=(e.hasAttribute('aria-valuenow')?[e.getAttribute('aria-label'),e.getAttribute('aria-valuetext')].join(' '):e.innerText?.replace(/\s+/g,' '))?.trim();
   if(mediaTest(text))media.push({kind:'meter',text});
  }
 }
 if(site==='gemini'&&/^(?:\/u\/\d+)?\/usage\/?$/.test(url.pathname)){
  const root=document.querySelector('main');if(!root)return null;
  const groups=all('li',root).filter(visible).map(e=>e.innerText.trim()).filter(s=>s.length<240&&/(?:\d+\s*%|%\s*\d+)/.test(s)&&/current usage|weekly limit|当前用量|当前使用|本周|每周|周限额/i.test(s));
  if(!groups.length)return media.length?{media,mediaOnly:true}:null;
  // Avoid exposing any email fragment in the report.
  const tier=root.querySelector('h1')?.parentElement.innerText.match(/\b(ULTRA|PRO|PLUS)\b/i)?.[1];
  const updated=all('p',root).map(e=>e.innerText.trim()).find(s=>s.length<68&&/^(?:Updated|Last updated|上次更新|更新于|已于)/i.test(s));
  return {groups,tier,updated,media,zone:Intl.DateTimeFormat().resolvedOptions().timeZone};
 }
 if(site==='claudeWeb'&&url.pathname==='/settings/usage'){
  const groups=[];for(const bar of all('[role="progressbar"],progress,[aria-valuenow]').filter(visible)){
   let e=bar;for(let i=0;i<6&&e;i++,e=e.parentElement){const t=e.innerText?.trim()||'';if(t.length<180&&/\d+% used|已使用\s*\d+%/i.test(t)&&/current session|all models|sonnet only|当前会话|所有模型|仅限 sonnet/i.test(t)){groups.push(t);break}}
  }return groups.length?{groups}:null;
 }
 if(site==='grokWeb'){
  if(url.pathname.replace(/\/$/,'')!=='/dashboard/billing')return null;
  const weekly=/^(?:weekly included usage|每周包含的用量|每周包含用量|每周内含用量|每周用量|每周套餐用量|每周包含的使用量)$/i;
  const gauges=all('[aria-valuenow][aria-label]').filter(e=>weekly.test(e.getAttribute('aria-label').trim()));
  if(gauges.length!==1)return null;
  const bar=gauges[0],label=bar.getAttribute('aria-label').trim(),display=(bar.getAttribute('aria-valuetext')||'').trim();
  const hit=display.match(/^(\d+(?:\.\d+)?)\s*%\s*used$|^已(?:使用|用)\s*(\d+(?:\.\d+)?)\s*%$/i);
  const max=Number(bar.getAttribute('aria-valuemax')),val=Number(bar.getAttribute('aria-valuenow'));
  if(!hit||max!==100||!Number.isFinite(val)||Math.abs(val-Number(hit[1]||hit[2]))>1.01)return null;
  const used=Number(hit[1]||hit[2]);
  const list=all('ul[aria-label]').find(e=>/^(weekly included usage by product|按产品划分的每周用量|每周用量按产品分类)$/i.test(e.getAttribute('aria-label').trim()));
  const breakdown=list?all('li',list).map(e=>(e.title||e.innerText||'').trim()).filter(t=>t.length<=45&&!/@|https?:/.test(t)):[];
  const plan=all('span,div,h1,h2,h3').find(e=>!e.childElementCount&&/^(?:Plus|Premium|Super|Ultra|SuperGrok(?: Lite| Heavy)?)$/i.test(e.textContent?.trim()))?.textContent.trim();
  if(!list&&used>0&&performance.now()<8500)return null;
  // Only the innermost weekly card. Its parent also contains a different
  // monthly spending reset; the plan renewal is not a quota reset either.
  let resetLines=[];
  for(let node=bar.parentElement,depth=0;node&&node!==document.body&&depth<5;node=node.parentElement,depth++){
   const text=node.innerText||'';
   if(text.length>500||/set monthly limit|monthly spending|additional usage|月度上限|额外用量/i.test(text))break;
   const lines=text.split('\n').map(s=>s.trim()).filter(s=>s.length<=80&&!/@|https?:|\d{8}/i.test(s)&&/^(?:resets?\b|(?:下次|额度)?重置|将于)|重置$/i.test(s));
   if(lines.length){resetLines=lines;break}
  }
  if(!resetLines.length&&performance.now()<4500)return null;
  return {grok:{label,used,plan,breakdown,resetLines},media};
 }
 if(site!=='chatgpt')return null;
 if(media.length)return {media,mediaOnly:true};
 // Chat and media pages: only visible system status/alert UI; never conversation content.
 const banners=all('[role=alert], [role=status], [data-testid*="rate-limit"], [data-testid*="usage-limit"]').filter(e=>visible(e)&&!e.closest('article, [data-message-author-role], [contenteditable=true], [data-testid*="conversation-turn"]'));
 for(const e of banners){const t=e.innerText?.trim()||'';if(t.length>200)continue;
  if(/\b(?:videos?|images?)\b|视频|影片|图像|生图|图片|圖像|圖片/i.test(t))continue;
  const label='对话';
  const m=t.match(/(\d+)\s*messages?\s*(?:left|remaining)|(?:剩余|还可发送)\s*(\d+)\s*条(?:消息|对话)/i);
  if(m)return {label,value:(m[1]||m[2])+' 次'};
  if(/reached (?:your |the )?.{0,25}limit|rate limit exceeded|out of messages|已达.{0,12}(?:上限|限额)|次数已用完/i.test(t))return {label,value:'已达上限',negative:true};
 }
 return null;
}
// Only a trusted absolute reset timestamp, never a guessed next day. Time-only website strings are kept as clock labels.
// A product share is consumption out of the included total, NOT a product-specific allowance.
// Read the official Settings → Usage screen; never message or alter an existing conversation.
// The returned object contains only account plan, quota meters and visible credit count.
// Parse only the plan limits block, not extension badges, usage history, or model selectors.
export function inspectChatGPTUsage(){
 if(location.origin!=='https://chatgpt.com')return ['auth.openai.com','accounts.openai.com'].includes(location.hostname)?{login:true}:null;
 if(!document.body)return null;
 if(/just a moment|security verification|security check|正在验证/i.test(document.title))return {challenge:true};
 if(/\/(?:auth\/)?(?:login|signin|signup)(?:\/|$)/i.test(location.pathname))return {login:true};
 if(!/^\/settings\/usage\/?$/.test(location.pathname))return null;
 const body=(document.querySelector('main')||document.body).innerText||'';
 if(!/Weekly limit|5-hour limit|每周限额|小时限额/i.test(body)&&/登录或注册|log in or sign up|sign in to chatgpt/i.test(body))return {login:true};
 const lines=body.split(/\n/).map(s=>s.trim().replace(/\s+/g,' ')).filter(Boolean);
 const start=lines.findIndex(s=>/^(?:plan limits|套餐限额|方案限额|套餐限制)$/i.test(s));
 const raw=lines.slice(start<0?0:start+1);
 const stop=raw.findIndex(s=>/^(?:使用限额重置|重置限额|额度|积分|credits|usage limit resets?|rate limit resets?|purchase credits|limit resets?|额度使用记录)$/i.test(s));
 const text=raw.slice(0,stop<0?raw.length:stop).join(' ');
 const marks=[...text.matchAll(/\bweekly limit\b|每周(?:限额|限制)|(?:\b\d{1,2}[- ]hour limit\b|\d{1,2}\s*小时(?:限额|限制))/gi)];
 const windows=[];
 for(const [i,m] of marks.entries()){
  const key=/weekly|每周/i.test(m[0])?'weekly':m[0].match(/^\d+/)[0]+'h';
  const t=text.slice(m.index+m[0].length,marks[i+1]?.index).slice(0,160);
  const p=[...t.matchAll(/(\d+(?:\.\d+)?)\s*%\s*(left|remaining|used)|(?:剩余|已使用|已用)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*%/gi)];
  if(p.length!==1||windows.some(w=>w.key===key))continue;
  const v=Number(p[0][1]??p[0][3]);if(v>100||v<0)continue;
  const reset=t.match(/Resets? in\s*((?:\d+\s*[dhms](?![a-z])\s*)+)(?!\s*\d+\s*[a-z])|((?:\d+\s*(?:天|小时|分钟|秒)\s*)+)后重置/i);
  const units={d:86400,h:3600,m:60,s:1,天:86400,小时:3600,分钟:60,秒:1};
  const relativeResetSeconds=reset?[...(reset[1]||reset[2]).matchAll(/(\d+)\s*([dhms]|天|小时|分钟|秒)/gi)].reduce((s,[_,n,u])=>s+Number(n)*units[u.toLowerCase()],0):null;
  const hint=t.replace(p[0][0],'').trim().replace(/^[·|\s]+|[·|\s]+$/g,'');
  const resetLines=!relativeResetSeconds&&hint.length<=80&&!/@|https?:|\d{8}/.test(hint)&&/^(?:resets?\b|(?:下次)?重置|将于)|重置$/i.test(hint)?[hint]:[];
  windows.push({key,percent:/used|已用|已使用/i.test(p[0][0])?100-v:v,relativeResetSeconds,resetLines});
 }
 if(!windows.length)return null;
 const credit=lines.map(s=>s.match(/^(?:([\d,]+)\s+credits? remaining|剩余额度\s*[:：]\s*([\d,]+))$/i)).find(Boolean);
 const plan=body.match(/ChatGPT[ \t]+(Pro(?:[ \t]+\d+)?|Plus|Go|Business|Edu|Free)\b/i)?.[0]??'';
 return {windows,plan,shared:/Shared across all of ChatGPT and Codex|ChatGPT 和 Codex 共用|ChatGPT 与 Codex 共享/i.test(body),creditsRemaining:credit?(credit[1]||credit[2]).replaceAll(',',''):null};
}
export function parseChatGPTUsage(data,checkedAt=now()){
 if(data?.login)fail('此 Chrome 未登录');
 if(data?.challenge)fail('请在 ChatGPT 设置中完成验证');
 if(!data?.windows?.length)fail('ChatGPT 用量页未返回限额');
 const rows=[];
 for(const w of data.windows){
  if(!checked(w.percent)||w.percent<0||w.percent>100)continue;
  const label=w.key==='weekly'?(data.shared?'每周共享':'每周'):w.key==='5h'?'5 小时':w.key?`${w.key.replace(/h$/,'')} 小时`:'当前';
  rows.push(metric(label,w.percent,undefined,w.relativeResetSeconds?countdown(w.relativeResetSeconds,checkedAt):resetHint(w.resetLines??[],checkedAt)));
 }
 if(/^\d{1,9}$/.test(data.creditsRemaining||''))rows.push({label:'网页点数',value:data.creditsRemaining+' 点'});
 return result(rows,[data.plan?data.plan.replace(/^ChatGPT\s*/i,''):'',data.shared?'与 Codex 共用':''].filter(Boolean).join(' · '),'');
}
export function parseGrokDashboard(g){
 const weekly=/^(?:weekly included usage|每周包含的用量|每周包含用量|每周内含用量|每周用量|每周套餐用量|每周包含的使用量)$/i;
 if(!weekly.test(g?.label||'')||!checked(g.used)||g.used<0||g.used>100)fail('未识别额度格式');
 const names=new Map([['imagine','生图与视频'],['grok imagine','生图与视频'],['images & videos','生图与视频'],['images','生图'],['image','生图'],['image generation','生图'],['生图','生图'],['图片','生图'],['图像','生图'],['videos','视频'],['video','视频'],['video generation','视频'],['视频','视频'],['chat','对话'],['grok chat','对话'],['聊天','对话'],['对话','对话'],['grok build','Build'],['build','Build'],['api','API'],['voice','语音'],['语音','语音'],['other','其他'],['others','其他']]);
 const a=result([metric('每周共享额度',100-g.used,g.reset,Object.keys(windowEnd(g.reset)).length?{}:resetHint(g.resetLines??[]))],entitlement(g.plan)||'订阅用量');
 let total=0,parts=[];
 for(const t of g.breakdown||[]){
  const v=t.match(/^(.{1,28}?)\s+(\d+(?:\.\d+)?)\s*%$/),name=v&&names.get(v[1].trim().toLowerCase());
  if(!name||Number(v[2])>100||parts.some(x=>x.label===name))return a;
  total+=Number(v[2]);parts.push({label:name,value:`${v[2]}%`});
 }
 if(parts.length&&Math.abs(total-g.used)<=1.01&&!(parts.some(p=>p.label==='生图与视频')&&parts.some(p=>['生图','视频'].includes(p.label))))a.parts=parts;
 return a;
}
// Separate media rows require explicit remaining counts or labelled independent meters.
// Never convert the product attribution percentages above into media limits.
export function mediaRows(input){
 const out=new Map(),ambiguous=new Set();
 const conflicts=new Set(),dates=['reset','resetText','resetDate','resetZone','estimated'];
 function put(m){
  if(!m)return;
  const old=out.get(m.label);
  if(old&&(old.value!==m.value||old.percent!==m.percent)){ambiguous.add(m.label);return}
  if(old&&dates.some(k=>old[k]!=null)){
   if(!dates.some(k=>m[k]!=null))return;
   if(dates.some(k=>old[k]!==m[k]))conflicts.add(m.label);
  }
  if(conflicts.has(m.label))for(const k of dates)delete m[k];
  out.set(m.label,m);
 }
 for(const entry of input||[]){
  const text=typeof entry==='string'?entry:entry?.text;
  if(typeof text!=='string'||text.length>170||/@|https?:|\d{8}/.test(text))continue;
  const parts=text.split(/[\n;；。]/).map(s=>s.trim());
  const video=/视频|影片|\bvideos?\b/i.test(text),image=/图片|图像|生图|圖片|圖像|\bimages?\b/i.test(text);
  const hints=parts.map(s=>s.replace(/^.+?\s+(?=resets?\b|(?:下次)?重置时间)/i,''));
  if(typeof entry.resetText==='string')hints.push('Resets '+entry.resetText);
  const deadline=video===image?{}:resetHint(hints);
  for(const s of parts){
   const isVideo=/视频|影片|\bvideos?\b/i.test(s),isImage=/图片|图像|生图|圖片|圖像|\bimages?\b/i.test(s);
   if(isVideo===isImage||/\d\s*(?:\/|of)\s*\d|\d+[.,]\d+\s*(?:images?|videos?|张|条|段|次|个)|\d\s*%.*\d\s*%/i.test(s))continue;
   const label=isVideo?'视频':'生图';
   const count=s.match(/(\d+)\s+(?:more\s+)?(?:images?|videos?)(?:\s+generations?)?\s+(?:left|remaining)\b|(?:剩余|还可生成|还能生成|可再生成|剩餘)\s*[:：]?\s*(\d+)\s*(?:张|条|段|次|个|張|條)|(?:images?|videos?)(?:\s+generations?)?\s+(?:left|remaining)\s*[:：]?\s*(\d+)/i);
   if(count){put({label,value:(count[1]||count[2]||count[3])+' 次',...deadline});continue}
   if(/(?:reached|exceeded).{0,34}limit|out of (?:images|videos)|已达.{0,12}(?:上限|限额)|次数已用完|额度已用尽/i.test(s)){put({label,value:'已达上限',negative:true,...deadline});continue}
   if(typeof entry!=='object'||entry?.kind!=='meter'||!/limit|quota|allowance|限额|额度/i.test(s))continue;
   const m=s.match(/(\d+(?:\.\d+)?)\s*%\s*(used|remaining|left)|(?:已使用|已用|剩余)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*%/i);
   if(m){const n=Number(m[1]??m[3]);if(n>=0&&n<=100)put(metric(label,/used|已用|已使用/i.test(m[0])?100-n:n,undefined,deadline))}
  }
 }
 return ['生图','视频'].filter(k=>out.has(k)&&!ambiguous.has(k)).map(k=>out.get(k));
}
export function parseWeb(d,id){
 const media=mediaRows(d.media);
 if(d.challenge)fail('浏览器会话未确认');
 if(d.login)fail('此 Chrome 未登录');
 if(d.mediaOnly){if(!media.length)fail('未检测到额度提示');return result(media,'页面额度提示')}
 if(d.grok&&id==='grokWeb'){const a=parseGrokDashboard(d.grok);a.rows.push(...media);return a}
 if(d.signed)fail('已登录，未显示用量');if(d.unknown)fail('页面未提供明确用量');if(d.packages&&id==='workbuddy')return workSummary(d.packages);if(d.lines)return parsePanel(d.lines,id);if(d.value)return result([{label:d.label,value:d.value,negative:!!d.negative}],'页面提示');
 const rows=[];
 for(const s of d.groups||[]){
  const m=s.match(/(\d+(?:\.\d+)?)\s*%\s*used|已(?:使)?用(?:了)?\s*(\d+(?:\.\d+)?)\s*%/i);if(!m)continue;
  const used=Number(m[1]||m[2]);if(used>100)continue;
  const label=id==='gemini'?(/weekly|每周|本周|周限额/i.test(s)?'每周':'当前'):(/current session|当前会话/i.test(s)?'当前':/sonnet/i.test(s)?'Sonnet':'全部模型');
  const deadline=resetHint(s.split('\n'));
  if(!rows.some(r=>r.label===label))rows.push(metric(label,100-used,undefined,deadline));
 }
 const stale=/yesterday|\d+ (?:hours?|days?) ago|昨天|前天|小时前|天前/i.test(d.updated||'');
 const note=stale?'用量页显示的是旧数据':d.zone&&d.zone!==Intl.DateTimeFormat().resolvedOptions().timeZone?`网页时区 ${d.zone}`:'';
 return result([...rows,...media],[entitlement(d.tier),d.masked].filter(Boolean).join(' · '),note,stale);
}
async function chatgptWeb(){
 const c=client('openai');
 const {call,close}=c;let target,sessionId;
 try{
  try{target=await call('Target.createTarget',{url:'about:blank',background:true,hidden:true})}catch{fail('浏览器不支持隐藏页')}
  sessionId=(await call('Target.attachToTarget',{targetId:target.targetId,flatten:true})).sessionId;
  await call('Emulation.setDeviceMetricsOverride',{width:1450,height:920,deviceScaleFactor:1,mobile:false},sessionId);
  void call('Page.navigate',{url:sites.chatgpt},sessionId).catch(()=>{});
  const started=Date.now();let last=null;
  while(Date.now()-started<36000){
   await sleep(850);let d;
   try{const packet=await call('Runtime.evaluate',{expression:`(${inspectChatGPTUsage.toString()})()`,returnByValue:true,timeout:2500},sessionId);if(!packet.exceptionDetails)d=packet.result?.value}catch{}
   if(!d)continue;last=d;
   if(d.windows?.length||(d.login&&Date.now()-started>7000))return parseChatGPTUsage(d,now());
   if(d.challenge&&Date.now()-started>9000)return parseChatGPTUsage(d,now());
  }
  if(last?.challenge)return parseChatGPTUsage(last,now());
  fail('页面未返回额度');
 }finally{try{if(target)await call('Target.closeTarget',{targetId:target.targetId})}finally{close()}}
}
// Prefer a fresh read. Never reload a user's existing page or persist an organization/account ID.
async function grantWeb(id,account={}){
 const google=id==='geminiAPI';const {call,close}=client(google?'google':'openai');
 const match=t=>t.type==='page'&&(google?/^https:\/\/console\.cloud\.google\.com\/billing\/[a-z0-9]{6}-[a-z0-9]{6}-[a-z0-9]{6}\/credits(?:\/all)?\/?(?:[?#]|$)/i.test(t.url):/^https:\/\/platform\.openai\.com\/settings\/organization\/billing\/credit-grants\/?(?:[?#]|$)/.test(t.url));
 let target,sessionId;
 async function extract(sid,privatePage){
  const expression=`(${inspectGrants.toString()})(${JSON.stringify(id)},${privatePage})`;
  try{const reply=await call('Runtime.evaluate',{expression,returnByValue:true,timeout:2000},sid);if(!reply.exceptionDetails)return reply.result?.value}catch{}
 }
 try{
  const tabs=(await call('Target.getTargets')).targetInfos.filter(t=>t.type==='page');
  const exact=tabs.filter(match);
  // Read a signed-in user tab without navigating it. Hidden tabs can have different sessions.
  let snapshot=null;
  if(exact.length===1){
   let other;
   try{
    other=(await call('Target.attachToTarget',{targetId:exact[0].targetId,flatten:true})).sessionId;
    const d=await extract(other,false);
    if(d?.grants)snapshot=parseGrants(d,id);
   }catch{}finally{if(other)await call('Target.detachFromTarget',{sessionId:other}).catch(()=>{})}
  }
  const fallback=reason=>({...snapshot,stale:true,authRequired:reason==='新页需验证'||reason==='新页需登录',note:[snapshot.note,'已打开页快照 · '+reason].filter(Boolean).join('；')});
  let pending=null,blocked=false;
  try{
  const url=google&&exact.length===1?new URL(exact[0].url).origin+new URL(exact[0].url).pathname:sites[id];
  target=await call('Target.createTarget',{url:'about:blank',background:true,hidden:true});
  sessionId=(await call('Target.attachToTarget',{targetId:target.targetId,flatten:true})).sessionId;
  await call('Emulation.setDeviceMetricsOverride',{width:1450,height:920,deviceScaleFactor:1,mobile:false},sessionId);
  // Read the signed balance first, then follow the official Credit grants link in this
  // disposable tab. No navigation, clicking or reloading on a user's existing page.
  if(!google){
   void call('Page.navigate',{url:portals.overview},sessionId).catch(()=>{});
   const start=Date.now();let prev='',followed=false;
   while(Date.now()-start<18000){
    await sleep(820);
    const expr=`(${inspectBenefits.toString()})('overview',${JSON.stringify(portals.overview)})`;
    const reply=await call('Runtime.evaluate',{expression:expr,returnByValue:true,timeout:2000},sessionId).catch(()=>null);
    const details=reply?.result?.value;
    if(details?.net&&dollars(details.net)){
     if(prev!==JSON.stringify(details)){prev=JSON.stringify(details);continue}
     account.net=(details.negative?'-':'')+dollars(details.net);account.linked=details.linked;
     const link=`(()=>{if(location.origin+location.pathname!==${JSON.stringify(portals.overview)})return false;const a=[...document.links].find(e=>e.href===${JSON.stringify(sites.openaiAPI)}&&e.getClientRects().length&&(!e.target||e.target==='_self'));if(a){a.click();return true}return false})()`;
     const nav=await call('Runtime.evaluate',{expression:link,returnByValue:true},sessionId).catch(()=>null);followed=nav?.result?.value===true;break;
    }
    const state=await extract(sessionId,true);
    if(state?.login&&Date.now()-start>7500){if(snapshot)return fallback('新页需登录');return parseGrants(state,id)}
    if(state?.challenge&&Date.now()-start>13000){if(snapshot)return fallback('新页需验证');return parseGrants(state,id)}
   }
   if(!followed)void call('Page.navigate',{url},sessionId).catch(()=>{});
  }else void call('Page.navigate',{url},sessionId).catch(()=>{});
  const start=Date.now();let prev='';
  while(Date.now()-start<(snapshot?18000:google?47000:22500)){
   await sleep(850);const d=await extract(sessionId,true);
   if(!d)continue;
   if(d.challenge){blocked=true;pending=null;if(Date.now()-start>=11000)break;continue}
   blocked=false;
   if(d.multiple||d.permission)return parseGrants(d,id);
   if(d.login){pending=d;if(Date.now()-start>7000)break;continue}pending=null;
   if(!d.grants&&!d.noMonthly)continue;
   const sig=JSON.stringify(d);if(prev===sig){
    const fresh=parseGrants(d,id);
    if(!google&&snapshot&&JSON.stringify(fresh.rows)!==JSON.stringify(snapshot.rows))fresh.note='新页与已打开账单不同，请核对组织';
    return fresh;
   }prev=sig;
  }
  }catch(e){if(!snapshot||/账号|组织|权限|本期|当前账单|未读到/.test(e.message))throw e;return fallback('新页未核实')}
  if(snapshot)return fallback(blocked?'新页需验证':pending?.login?'新页需登录':'新页未核实');
  if(pending?.login&&!blocked)return parseGrants(pending,id);
  if(blocked)return parseGrants({challenge:true},id);
  fail('请打开赠金页核对余额');
 }finally{try{if(target)await call('Target.closeTarget',{targetId:target.targetId})}finally{close()}}
}
async function web(id,allowCreate){
 const optional=Object.hasOwn(desktopApps,id)&&!discover(id);
 let c;try{c=id==='gemini'?client('google'):await connect()}catch(e){if(optional)fail('未检测到应用或网页');throw e}
 const {call,close}=c;let created,sessionId;
 try{
  const url=sites[id],origin=new URL(url).origin;
  let targetId;
  if(allowCreate){
   const pages=id==='gemini'?[]:(await call('Target.getTargets')).targetInfos.filter(t=>matchingSite(id,t));
   if(optional&&!pages.length)fail('未检测到应用或网页');
   const contexts=new Set(pages.map(t=>t.browserContextId));
   if(contexts.size>1)fail(ambiguous);
   const browserContextId=pages[0]?.browserContextId;
   try{created=await call('Target.createTarget',{url:'about:blank',background:true,hidden:true,...(browserContextId?{browserContextId}:{})});targetId=created.targetId}
   catch(e){if(e.message===profileIssue||browserContextId)fail(profileIssue);fail('浏览器不支持隐藏页')}
   if(browserContextId&&(await call('Target.getTargetInfo',{targetId})).targetInfo.browserContextId!==browserContextId)fail(profileIssue);
  }
  else{const pages=(await call('Target.getTargets')).targetInfos.filter(t=>t.type==='page'&&t.url.startsWith(origin+'/'));
   targetId=pages.find(t=>t.url.startsWith(url))?.targetId||pages[0]?.targetId;if(!targetId)fail('打开网页后检测')}
  sessionId=(await call('Target.attachToTarget',{targetId,flatten:true})).sessionId;
  if(created){
   await call('Emulation.setDeviceMetricsOverride',{width:1360,height:860,deviceScaleFactor:1,mobile:false},sessionId);
   // Page.navigate may wait on network; let the bounded, origin-checked render loop own the deadline.
   void call('Page.navigate',{url},sessionId).catch(()=>{});
  }
  const expression=`(${inspect.toString()})(${JSON.stringify(id)},${JSON.stringify(origin)},${Boolean(created)})`;
  const started=Date.now();
  const stop=started+(created?(['kimiWeb','workbuddy','minimax','grokWeb'].includes(id)?46000:24000):1800);
  do{
   await sleep(created?750:150);
   let a;try{const packet=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,timeout:3000},sessionId);if(!packet.exceptionDetails)a=packet.result?.value}catch{}
   // A signed-in SPA can briefly show its logged-out shell while restoring the session.
   if(created&&!a?.definitive&&(a?.login||a?.challenge)&&Date.now()-started<7000)continue;
   if(a&&typeof a==='object'&&['login','challenge','signed','unknown','packages','lines','value','groups','grok','mediaOnly'].some(k=>Object.hasOwn(a,k)))return parseWeb(a,id);
   if(!created)break;
  }while(Date.now()<stop);
  fail(id==='chatgpt'||(id==='grokWeb'&&!created)?'未检测到额度提示':'页面未返回额度');
 }finally{try{if(created)await call('Target.closeTarget',{targetId:created.targetId});else if(sessionId)await call('Target.detachFromTarget',{sessionId})}catch{}finally{close()}}
}
async function connected(fn){return fn(client('google').call)}
async function openaiGrant(){
 const {call}=client('openai');
 const overview={};const [detail,plan]=await Promise.allSettled([grantWeb('openaiAPI',overview),probePortal(call,'openaiPlan')]);
 const net=overview.net??null;
 const allowance=plan.value?.active&&plan.value?.linked?dollars(plan.value.monthly):null;
 if(detail.status==='rejected'&&!net&&!allowance)throw detail.reason;
 const base=detail.status==='fulfilled'?detail.value:{error:cleanError.has(detail.reason?.message)?detail.reason.message:'请打开赠金页核对余额'};
 return {...base,net,allowance,linked:overview.linked===true};
}
async function googleGrant(){
 const [cloud,studio]=await Promise.allSettled([grantWeb('geminiAPI'),connected(call=>probePortal(call,'studio'))]);
 const eligible=dollars(studio.value?.eligible),offer=studio.value?.offer===true;
 if(cloud.status==='rejected'&&!eligible&&!offer)throw cloud.reason;
 const base=cloud.status==='fulfilled'?cloud.value:{error:cleanError.has(cloud.reason?.message)?cloud.reason.message:'请打开赠金页核对余额'};
 // AI Studio shows all eligible GCP credits. Cloud rows are specific grants, never add the two.
 return {...base,eligible,offer};
}
const handlers={googleBenefits:()=>connected(googleBenefits),geminiAPI:googleGrant,openaiAPI:openaiGrant,codex:async()=>parseCodex(await exec('codex',['app-server','--stdio'],'codex')),agy:async()=>parseAgy(await exec('agy',['usage','--json'],'text',18000)),deepseek,grok,kimi,claude,
 gemini:()=>web('gemini',true),claudeWeb:()=>web('claudeWeb',true),chatgpt:()=>chatgptWeb(),grokWeb:()=>web('grokWeb',true),workbuddy:()=>web('workbuddy',true),kimiWeb:()=>web('kimiWeb',true),minimax:()=>web('minimax',true)};
async function run(ids,isolated=null,emit=row=>console.log(JSON.stringify(row))){
 profiles=null;routeFailure=null;
 const selection={google:process.env.AQ_GOOGLE_CONTEXT,openai:process.env.AQ_OPENAI_CONTEXT};
 if(process.env.AQ_GOOGLE_SLOT!=null)selection.slot=Number(process.env.AQ_GOOGLE_SLOT);
 if(ids[0]==='open'&&Object.hasOwn(sites,ids[1])){const c=isolated??await connect();try{
  const url=ids[1]==='benefit'?benefitPage(ids[2]):ids[1]==='play'?playPage(ids[2]):sites[ids[1]];
  if(['openaiAPI','overview','openaiPlan','chatgpt'].includes(ids[1]))return await openPortal(c.call,url,'openai',selection,c.onOpen);
  if(['gemini','geminiAPI','play','benefit',...Object.keys(portals)].includes(ids[1]))return await openPortal(c.call,url,'google',selection,c.onOpen);
  await c.call('Target.createTarget',{url,background:false})}finally{c.close()}return}
 if(ids[0]==='open')throw Error('未知入口');
 const menu=ids[0]==='--menu';if(menu)ids.shift();
 const manual=ids[0]==='--align';if(manual)ids.shift();
 const keys=[...new Set(ids)].filter(id=>Object.hasOwn(handlers,id));
 if(keys.some(k=>['openaiAPI','chatgpt','geminiAPI','gemini','googleBenefits'].includes(k))){
  try{profiles=await routeProfiles(isolated??await connect(),keys,manual,selection)}catch(e){routeFailure=e}
 }
 try{await Promise.all(keys.map(async id=>{
  let a;try{a=await handlers[id]()}catch(e){a={error:cleanError.has(e.message)?e.message:e.name==='TimeoutError'?'查询超时':'接口暂不可用'}}
  const group=['googleBenefits','geminiAPI','gemini'].includes(id)?'google':['openaiAPI','chatgpt'].includes(id)?'openai':null;
  if(menu&&group&&profiles?.info(group)){
    const p=profiles.info(group);a.profileOptions=p.choices;
    if(p.expected)a.sessionScope=p.expected;
    if(group==='google'){
     a.slot=p.slot;a.accountSlots=[...new Set([...p.slots,...(a.accountSlots||[])])].sort((a,b)=>a-b);
     if(p.slot>0&&!p.error&&(!a.rows?.length||a.stale)&&!needsSignIn(a))a.error=slotIssue;
    }
   }
  const detected=discover(id);emit({id,checkedAt:now(),detected,...a,authRequired:needsSignIn(a)});
 }));}finally{await profiles?.close()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 if(process.argv[2]==='--account'){
  serveAccount(process.argv[3],process.argv[4],run).catch(()=>process.exit(1));
 }else if(process.argv[2]==='--sync-account'){
  syncAccount(process.argv[3],process.argv[4],process.argv.slice(5),run).catch(()=>{process.exitCode=1});
 }else{
 process.on('SIGTERM',()=>{for(const p of children){if(p.pid)try{process.kill(-p.pid,'SIGTERM')}catch{}}process.exit(0)});
 run(process.argv.slice(2)).catch(()=>{process.exitCode=1});
 }
}
