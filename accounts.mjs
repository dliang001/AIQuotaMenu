// An opt-in Chrome instance per login. Only the parent app has the pipe.
// No listening socket, copied browser data, password capture, or session export.
import {spawn} from 'node:child_process';
import {mkdirSync,lstatSync,realpathSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {createInterface} from 'node:readline';

const services={google:{home:'https://gemini.google.com/',reads:['gemini','geminiAPI','googleBenefits'],links:['gemini','geminiAPI','one','perks','benefit','points','play','studio','dev','workspace','flow','antigravity','notebook']},openai:{home:'https://chatgpt.com/',reads:['chatgpt','openaiAPI'],links:['chatgpt','openaiAPI','openaiPlan','overview']}};
export function sessionPath(home,group,key){
 if(!Object.hasOwn(services,group)||typeof key!=='string'||!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(key))throw Error('invalid account');
 return join(home,'Library','Application Support','AIQuotaMenu','Accounts',group+'-'+key);
}
export function requestFor(group,m){
 if(!m||!Object.hasOwn(services,group)||typeof m!=='object')return null;
 const service=services[group];
 if(m.action==='login')return {login:service.home};
 if(m.action==='open'&&service.links.includes(m.key))return {args:['open',m.key,typeof m.path==='string'?m.path:'']};
 if(m.action==='read'&&typeof m.job==='string'&&/^[0-9a-f-]{36}$/i.test(m.job)&&Array.isArray(m.ids)&&m.ids.length>0&&m.ids.length<=service.reads.length&&m.ids.every(k=>service.reads.includes(k)))return {args:['--menu',...new Set(m.ids)],job:m.job};
 return null;
}
function browser(group,key,background=false){
 const dir=sessionPath(homedir(),group,key);
 for(const path of [join(dir,'../..'),join(dir,'..'),dir]){
  if(!background)try{mkdirSync(path,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
  const meta=lstatSync(path);
  if(!meta.isDirectory()||meta.uid!==process.getuid()||(meta.mode&0o077)!==0||realpathSync(path)!==path)throw Error('private directory required');
 }
 const child=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',[
  '--user-data-dir='+dir,'--remote-debugging-pipe','--no-first-run','--no-default-browser-check','--disable-sync','--disable-background-mode',
  ...(background?['--headless=new','about:blank']:[services[group].home])
 ],{stdio:['ignore','ignore','ignore','pipe','pipe']});
 const send=child.stdio[3],recv=child.stdio[4],pending=new Map();let seq=0,buf='',closed=false,onTarget;
 const ended=()=>{if(closed)return;closed=true;for(const cb of pending.values())cb(null);pending.clear();process.exit(0)};
 child.once('exit',ended);child.once('error',ended);send.on('error',ended);recv.on('error',ended);
 recv.setEncoding('utf8');recv.on('data',chunk=>{
  buf+=chunk;let i;
  while((i=buf.indexOf('\0'))!==-1){const value=buf.slice(0,i);buf=buf.slice(i+1);let pkt;try{pkt=JSON.parse(value)}catch{continue}pending.get(pkt.id)?.(pkt);if(pkt.method==='Target.targetInfoChanged')onTarget?.(pkt.params.targetInfo)}
  if(buf.length>8388608)stop();
 });
 function call(method,params={},sessionId){return new Promise((resolve,reject)=>{
  if(closed||!send.writable)return reject(Error('closed'));
  const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('查询超时'))},method==='Page.navigate'||method==='Browser.getVersion'?15000:4500);
  pending.set(id,r=>{clearTimeout(timer);pending.delete(id);if(!r||r.error)reject(Error('接口暂不可用'));else resolve(r.result)});
  send.write(JSON.stringify({id,method,params,sessionId})+'\0');
 })}
 let stopping=false;
 function stop(){if(closed||stopping)return;stopping=true;void call('Browser.close').catch(()=>{});setTimeout(()=>{if(!closed)child.kill('SIGTERM')},3500).unref()}
 return {call,stop,close(){},observe(fn){onTarget=fn}};
}
// Watch only user-opened sign-in tabs, not the hidden quota probes. A return
// from the official login flow is a reason to recheck, not proof of identity.
export function loginObserver(group,notify){
 const tracked=new Map();
 const hosts=group==='google'?['accounts.google.com']:['auth.openai.com','accounts.openai.com'];
 const returns=group==='google'?['gemini.google.com','console.cloud.google.com','aistudio.google.com','me.developers.google.com','one.google.com']:['chatgpt.com','platform.openai.com'];
 function observe({targetId,url}){
  if(!tracked.has(targetId))return;
  let u;try{u=new URL(url)}catch{return}
  if(u.protocol!=='https:'||u.port)return;
  const home=returns.includes(u.hostname);
  if(hosts.includes(u.hostname)||(home&&/^\/(?:auth|login|signin)(?:\/|$)/i.test(u.pathname)))tracked.set(targetId,true);
  else if(home&&tracked.get(targetId)){tracked.delete(targetId);notify()}
 }
 return {observe,track(tab){if(tracked.size>=16)tracked.delete(tracked.keys().next().value);tracked.set(tab.targetId,false);observe(tab)}};
}

// A separate, explicit opt-in permits an existing selected profile to sync
// without a visible window. No new profile, interactive fallback or login URL.
export async function syncAccount(group,key,ids,run){
 const req=requestFor(group,{action:'read',ids,job:key});
 if(!req?.job)throw Error('invalid sources');
 const c=browser(group,key,true);
 process.once('SIGTERM',c.stop);process.once('SIGINT',c.stop);
 try{
  await c.call('Browser.getVersion');
  await run(req.args,c,report=>console.log(JSON.stringify({...report,sessionScope:key,profileOptions:[]})));
 }finally{c.stop()}
}
export async function serveAccount(group,key,run){
 const c=browser(group,key),input=createInterface({input:process.stdin,terminal:false});
 const emit=data=>process.stdout.write(JSON.stringify(data)+'\n');
 input.on('close',c.stop);process.once('SIGTERM',c.stop);process.once('SIGINT',c.stop);process.stdout.on('error',c.stop);
 try{
  await c.call('Browser.getVersion');
  const watch=loginObserver(group,()=>emit({event:'returned'}));
  c.observe(watch.observe);c.onOpen=watch.track;
  try{
   await c.call('Target.setDiscoverTargets',{discover:true,filter:[{type:'page'}]});
   for(const tab of (await c.call('Target.getTargets')).targetInfos)if(tab.type==='page')watch.track(tab);
  }catch{} // Older Chrome can still be refreshed explicitly.
  emit({event:'ready'});
  // Serialise each profile's jobs. No message can supply a CDP method or external URL.
  for await(const line of input){
   if(line.length>1024)continue;
   let req;try{req=requestFor(group,JSON.parse(line))}catch{continue}if(!req)continue;
   try{
    if(req.login){
     // Reuse the existing dedicated home tab rather than stacking login windows.
     const {targetInfos}=await c.call('Target.getTargets');
     const tab=targetInfos.find(t=>t.type==='page'&&t.url===req.login);
     if(tab){watch.track(tab);await c.call('Target.activateTarget',{targetId:tab.targetId})}
     else watch.track(await c.call('Target.createTarget',{url:req.login,background:false}));
     emit({event:'opened'});
    }
    else {await run(req.args,c,report=>emit({event:'report',job:req.job,report}));if(!req.job)emit({event:'opened'})}
   }catch{emit({event:'failed',job:req.job})}
   finally{if(req.job)emit({event:'done',job:req.job})}
  }
 }catch{c.stop()}
}
