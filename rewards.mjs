#!/usr/bin/env node
// Reward/claim helper. Uses only official, already-signed-in desktop clients on
// localhost debugging ports. Never extracts cookies/tokens or calls private APIs.
// Read-only unless mode=claim or mode=auto explicitly allows that source.
import { execFileSync, spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { createServer } from 'node:net';
import { existsSync } from 'node:fs';

const now = () => Math.floor(Date.now() / 1000);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const APPS = {
  workbuddyDaily: {
    name: 'WorkBuddy', kind: 'daily', title: '每日积分', app: '/Applications/WorkBuddy AI.app',
    exe: '/Applications/WorkBuddy AI.app/Contents/MacOS/Electron',
    login: '客户端未登录，刷新不会替你扫码或读取凭据'
  },
  minimaxDaily: {
    name: 'MiniMax Code', kind: 'daily', title: '每日签到', app: '/Applications/MiniMax Code.app',
    exe: '/Applications/MiniMax Code.app/Contents/MacOS/MiniMax Code',
    login: '请打开 MiniMax Code 并登录后刷新'
  },
  zcodeRewards: {
    name: 'ZCode', kind: 'event', title: '奖励任务', app: '/Applications/ZCode.app',
    exe: '/Applications/ZCode.app/Contents/MacOS/ZCode',
    login: '需在 ZCode App 内登录；网页不能代替 App 登录态'
  }
};
const nextLocalMorning = () => {
  const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(0, 5, 0, 0);
  return Math.floor(d.getTime() / 1000);
};
// A port number, page title, or executable name never proves ownership. Only
// connect to a loopback listener owned by our live, directly spawned child.
export function ownsListener(child, port, output) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null || !Number.isInteger(port) || port < 1024 || port > 65535) return false;
  // On macOS lsof emits an extra file-descriptor field even with -Fpn.
  const lines = output.trim().split('\n').filter(line=>!/^f\d+$/.test(line));
  return lines.length === 2 && lines[0] === 'p'+child.pid && lines[1] === 'n127.0.0.1:'+port;
}
function owner(app) {
  try {
    const listeners = execFileSync('/usr/sbin/lsof', ['-nP', `-iTCP:${app.port}`, '-sTCP:LISTEN','-Fpn'], { encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:2500 });
    return ownsListener(app.child,app.port,listeners);
  } catch {return false}
}
async function freePort(){
  const server=createServer();
  return new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',()=>{const port=server.address().port;server.close(()=>resolve(port))});
  });
}
export function validEndpoint(raw,port){
  try {
    const u=new URL(raw);
    return u.origin===`ws://127.0.0.1:${port}` && !u.username && !u.password && !u.search && !u.hash && /^\/devtools\/page\/[\w-]+$/.test(u.pathname);
  } catch {return false}
}
async function listTargets(app) {
  if (!owner(app)) return null;
  const r=await fetch(`http://127.0.0.1:${app.port}/json/list`, {redirect:'error',signal:AbortSignal.timeout(2500)});
  if (!r.ok) return null;
  const ts=await r.json();
  if(!Array.isArray(ts) || !owner(app)) return null;
  return ts.filter(t=>validEndpoint(t.webSocketDebuggerUrl,app.port));
}
async function waitFor(fn, timeout = 15000, step = 400) {
  const end = Date.now() + timeout; let last;
  while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = null; } await sleep(step); }
  return null;
}
class BusyError extends Error {}
// Never signal a PID obtained from discovery. The ChildProcess handle is the
// only cleanup capability. If the app won't exit, leave it for its owner.
export function releaseChild(child){
  if(!child?.pid || child.exitCode!==null || child.signalCode!==null || child.killed) return false;
  return child.kill('SIGTERM');
}
async function withApp(spec, fn) {
  if(!existsSync(spec.exe)) throw new BusyError('未安装对应客户端');
  try {
    execFileSync('/usr/bin/pgrep',['-f',spec.exe],{stdio:'ignore',timeout:3000});
    throw new BusyError('客户端正在运行，未接管。请在客户端核对，或退出后重试。');
  } catch(e) {if(e.status!==1) throw e}
  const port=await freePort();
  const child=spawn(spec.exe,['--remote-debugging-address=127.0.0.1',`--remote-debugging-port=${port}`],{stdio:'ignore'});
  const app={...spec,port,child};
  child.once('error',()=>{});
  const stop=()=>{try{releaseChild(child)}catch{}};
  const interrupt=()=>{stop();process.exit(1)};
  process.once('SIGTERM',interrupt);process.once('SIGINT',interrupt);process.once('exit',stop);
  try {
    if (!child.pid) throw Error('客户端无法启动');
    const targets=await waitFor(async()=>{
      if(child.exitCode!==null || child.signalCode!==null)return [];
      const tabs=await listTargets(app);return tabs?.some(t=>t.type==='page' && t.title?.toLowerCase().includes(spec.name.split(' ')[0].toLowerCase())) ? tabs : null;
    },24000,500);
    if(!targets?.length)throw Error('未能确认专属客户端窗口');
    return await fn(targets,app);
  } finally {
    stop();child.unref();process.off('exit',stop);process.off('SIGTERM',interrupt);process.off('SIGINT',interrupt);
  }
}
async function connect(target,session) {
  if(!validEndpoint(target.webSocketDebuggerUrl,session.port)||!owner(session))throw Error('客户端连接无效');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { const t = setTimeout(() => reject(Error('页面连接超时')), 3500); ws.onopen = () => { clearTimeout(t); resolve(); }; ws.onerror = () => reject(Error('页面连接失败')); });
  ws.onerror=()=>{};
  let seq = 0; const pending = new Map();
  ws.onmessage = ev => { const m = JSON.parse(ev.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq; const t = setTimeout(() => { pending.delete(id); reject(Error('页面响应超时')); }, 8000);
    pending.set(id, m => { clearTimeout(t); m.error ? reject(Error(m.error.message || 'CDP error')) : resolve(m.result); });
    ws.send(JSON.stringify({ id, method, params }));
  });
  return { call, close: () => { try { ws.close(); } catch {} } };
}
async function evalJS(page, expression) {
  const r = await page.call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text || '页面脚本失败');
  return r.result?.value;
}
async function mouseClick(page, x, y) {
  await page.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await page.call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await page.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
}
const item = (app, state, detail, extra = {}) => ({
  id: Object.keys(APPS).find(k => APPS[k] === app), name: app.name, kind: app.kind, title: app.title,
  state, detail, checkedAt: now(), ...extra
});

// Re-evaluate within the same DOM task as the click. No generic purchase,
// trial, invite or consent actions, no ambiguous or disabled controls.
export function clickBonus(kind) {
  const labels={mini:/^(每日签到|签到|立即签到|今日签到|check in|daily check-in)$/i,
                work:/^(领取|签到|今日签到|立即签到|领取积分|领取今日积分|claim|check in|claim daily credits)$/i,
                zcode:/^(领取|领取奖励|领取积分|claim|claim reward|claim credits)$/i};
  if(!Object.hasOwn(labels,kind))return false;
  if(kind==='zcode' && (location.origin!=='https://zcode.z.ai' || !/^\/(?:[a-z]{2}\/)?rewards$/.test(location.pathname)))return false;
  const query=kind==='work'?'.daily-checkin-btn-primary':kind==='mini'?'.mavis-popover button,.mavis-popover [role="button"]':'button,[role="button"]';
  const candidates=[...document.querySelectorAll(query)].filter(b=>{
    if(!b.getClientRects().length || b.disabled || b.closest('[aria-disabled="true"],[hidden],[inert],a,form') || getComputedStyle(b).visibility!=='visible') return false;
    const text=(b.innerText||'').trim().replace(/\s+/g,' ');
    const hint=b.getAttribute('aria-label')?.trim();
    const context=(b.closest('[role="dialog"],li,article,.task-card') || b.parentElement)?.innerText || '';
    return labels[kind].test(text) && (!hint||labels[kind].test(hint)) && !/支付|同意|条款|绑定|试用|邀请|分享|充值|购买|续费|订阅|兑换|pay\b|agree|trial|invite|share|purchase|subscribe|redeem|terms/i.test(context);
  });
  if(candidates.length!==1)return false;
  candidates[0].click();return true;
}
async function click(page,kind){return evalJS(page,`(${clickBonus.toString()})(${JSON.stringify(kind)})`)}
async function minimaxDaily(app, allowClaim) {
  return await withApp(app, async (targets,session) => {
    const target = targets.find(t => t.type === 'page' && /MiniMax Code/i.test(t.title || ''));
    if (!target) throw Error('未找到 MiniMax Code 主窗口');
    const page = await connect(target,session);
    try {
      const ready = await waitFor(async () => await evalJS(page, `!!document.querySelector('[data-testid="sidebar-user-menu-trigger"]') || /登录|Log in|Sign in/i.test(document.body?.innerText||'')`), 20000, 500);
      if (!ready) throw Error('客户端首页加载超时');
      const hasMenu = await evalJS(page, `!!document.querySelector('[data-testid="sidebar-user-menu-trigger"]')`);
      if (!hasMenu) return item(app, 'needs_login', app.login, { nextCheckAt: now() + 4 * 3600 });
      await evalJS(page, `(()=>{const b=document.querySelector('[data-testid="sidebar-user-menu-trigger"]');if(b)b.click();return !!b})()`);
      const r = await waitFor(async () => await evalJS(page, `(()=>{const norm=s=>(s||'').trim().replace(/\\s+/g,' ');const spans=[...document.querySelectorAll('span')].filter(e=>/^(每日签到|Daily check-in)$/i.test(norm(e.textContent)));const e=spans[0]?.closest('.mavis-popover')||spans[0];if(!e||!e.getClientRects().length)return null;const b=e.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}})()`), 6500, 350);
      if (!r) throw Error('未找到客户端每日签到菜单');
      await page.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
      await sleep(200);
      await page.call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x + 3, y: r.y + 1 });
      const readExpr = `(()=>{const norm=s=>(s||'').trim().replace(/\\s+/g,' ');const vis=e=>!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';const body=document.body?.innerText||'';const streak=(body.match(/本轮已连续签到\\s*(\\d+)\\s*天/)||body.match(/(\\d+)-day streak this cycle/)||[])[1];const buttons=[...document.querySelectorAll('button,[role=button]')].filter(vis).map(e=>({text:norm(e.innerText),disabled:!!e.disabled})).filter(x=>x.text&&/签到|领取|Check in|Claim/i.test(x.text)&&!/关于签到/.test(x.text));const checked=/今日已签到/.test(body)||buttons.some(x=>x.disabled&&/已签到|Checked in today/i.test(x.text));const claim=buttons.find(x=>!x.disabled&&/签到|领取|Check in|Claim/i.test(x.text)&&!/已签到|Checked in/i.test(x.text));const usage=document.querySelector('[data-testid="sidebar-usage-ring"]')?.getAttribute('aria-label')||'';return {streak,checked,claim:claim?.text||null,buttons,usage}})()`;
      const d = await waitFor(async () => { const v = await evalJS(page, readExpr); return v.checked || v.claim ? v : null; }, 7500, 350);
      if (!d) throw Error('签到面板未识别出领取状态');
      let state = d.checked ? 'checked' : 'claimable';
      let claimed = false;
      if (!d.checked && allowClaim) {
        if(!await click(page,'mini')) return item(app,'manual','未确认唯一签到按钮，请在客户端操作',{nextCheckAt:now()+21600});
        const ok = await waitFor(async () => { const v = await evalJS(page, readExpr); return v.checked ? v : null; }, 6000, 400);
        if (ok) { state = 'claimed'; claimed = true; d.streak = ok.streak; }
        else { state = 'claimable'; d.unconfirmed = true; }
      }
      const names = state === 'checked' ? '今日已签到' : state === 'claimed' ? '已领取今日签到' : '今日可签到';
      const detail = names + (d.streak ? ` · 连续 ${d.streak} 天` : '') + (d.unconfirmed ? ' · 点击后未确认，请在客户端核对' : '') + (state === 'claimable' && !allowClaim && d.claim ? ` · ${d.claim}` : '');
      return item(app, state, detail, { claimed: claimed || undefined, nextCheckAt: (state === 'checked' || state === 'claimed') ? nextLocalMorning() : (d.unconfirmed ? now() + 6 * 3600 : now() + 1800) });
    } finally { page.close(); }
  });
}

async function workbuddyDaily(app, allowClaim) {
  return await withApp(app, async (targets,session) => {
    const target = targets.find(t => t.type === 'page' && /WorkBuddy/i.test(t.title || ''));
    if (!target) throw Error('未找到 WorkBuddy 主窗口');
    const page = await connect(target,session);
    try {
      const ready = await waitFor(async () => await evalJS(page, `(document.body?.innerText||'').trim().length>2`), 16000, 450);
      if (!ready) throw Error('客户端首页加载超时');
      const readLogin = await evalJS(page, `(()=>{const norm=s=>(s||'').trim().replace(/\\s+/g,' ');const t=document.body?.innerText||'';const loginBtn=[...document.querySelectorAll('button')].some(e=>e.getClientRects().length&&/^(登录|Log in|Sign in)$/i.test(norm(e.innerText)));return {loginBtn,len:t.length,checkin:!!document.querySelector('.checkin-indicator,.daily-checkin'),claim:!!document.querySelector('.daily-checkin-btn-primary')}})()`);
      if (readLogin.loginBtn && !readLogin.checkin) return item(app, 'needs_login', app.login, { nextCheckAt: now() + 4 * 3600 });
      // WorkBuddy exposes a clickable .checkin-indicator that opens the daily gift card.
      let readExpr = `(()=>{const norm=s=>(s||'').trim().replace(/\\s+/g,' ');const vis=e=>!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';const body=document.body?.innerText||'';const ind=document.querySelector('.checkin-indicator');const btn=document.querySelector('.daily-checkin-btn-primary');const b=btn&&vis(btn)?btn:null;const bt=norm(b?.innerText);const claimed=b?/is-claimed|is-success/.test(String(b.className))||!!b.disabled&&/claimed|已领|已签/i.test(bt):null;const claimable=b?!claimed&&!b.disabled&&/claim|领取|签|gift/i.test(bt):false;const checked=/Claimed today|今日已领|今天已领|今日已签到/.test(body)||claimed===true;return {indicator:!!ind,indicatorText:norm(ind?.innerText),hasBtn:!!b,btnText:bt,claimable,checked,claimed}})()`;
      if (readLogin.checkin) {
        await evalJS(page, `(()=>{const e=document.querySelector('.checkin-indicator');if(e)e.click();return true})()`);
        await sleep(800);
      }
      const d = await waitFor(async () => { const v = await evalJS(page, readExpr); return v.claimable || v.checked ? v : null; }, 3500, 300);
      if (!d) return item(app, 'idle', '客户端未显示签到入口（活动可能未开放或该账号不适用）', { nextCheckAt: now() + 6 * 3600 });
      let state = d.checked ? 'checked' : 'claimable'; let claimed = false;
      if (!d.checked && d.claimable && allowClaim) {
        if(!await click(page,'work')) return item(app,'manual','请在客户端核对签到条件',{nextCheckAt:now()+21600});
        const ok = await waitFor(async () => { const v = await evalJS(page, readExpr); return v.checked ? v : null; }, 6500, 400);
        if (ok) { state = 'claimed'; claimed = true; } else state = 'claimable';
      }
      const detail = state === 'claimed' ? '已领取今日积分' : state === 'checked' ? '今日已签到' : '今日积分可领取' + (d.btnText ? ' · ' + d.btnText : '');
      return item(app, state, detail, { claimed: claimed || undefined, nextCheckAt: (state === 'checked' || state === 'claimed') ? nextLocalMorning() : now() + 1800 });
    } finally { page.close(); }
  });
}

async function zcodeRewards(app, allowClaim) {
  return await withApp(app, async (targets,session) => {
    let web = targets.find(t => t.type === 'webview' && /^https:\/\/zcode\.z\.ai\/(?:[a-z]{2}\/)?rewards(?:[?#]|$)/.test(t.url || ''));
    if (!web) {
      let main = targets.find(t => t.type === 'page' && /ZCode/i.test(t.title || ''));
      if (!main) throw Error('未找到 ZCode 主窗口');
      const page = await connect(main,session);
      try {
        const ready = await waitFor(async () => await evalJS(page, `!!document.querySelector('[data-testid="login-trigger"]')`), 32000, 500);
        if (!ready) return item(app, 'needs_login', app.login, { nextCheckAt: now() + 4 * 3600 });
        let rewardMenu = await evalJS(page, `!!document.querySelector('[data-testid="rewards-menu-item"]')`);
        if (!rewardMenu) {
          const rect = await evalJS(page, `(()=>{const e=document.querySelector('[data-testid="login-trigger"]');if(!e)return null;const b=e.getBoundingClientRect();return {x:b.x+b.width/2,y:b.y+b.height/2}})()`);
          if (!rect) throw Error('未找到 ZCode 账户菜单');
          await mouseClick(page, rect.x, rect.y);
          rewardMenu = await waitFor(async () => await evalJS(page, `!!document.querySelector('[data-testid="rewards-menu-item"]')`), 5500, 300);
        }
        if (!rewardMenu) throw Error('未找到 ZCode 奖励菜单');
        await evalJS(page, `(()=>{const e=document.querySelector('[data-testid="rewards-menu-item"]');if(e)e.click();return !!e})()`);
      } finally { page.close(); }
      const targets2 = await waitFor(async () => {
        const ts = (await listTargets(session)) || [];
        const w = ts.find(t => t.type === 'webview' && /^https:\/\/zcode\.z\.ai\/(?:[a-z]{2}\/)?rewards(?:[?#]|$)/.test(t.url || ''));
        return w ? ts : null;
      }, 10000, 400);
      if (!targets2) throw Error('奖励中心未打开');
      web = targets2.find(t => t.type === 'webview' && /^https:\/\/zcode\.z\.ai\/(?:[a-z]{2}\/)?rewards(?:[?#]|$)/.test(t.url || ''));
    }
    const wp = await connect(web,session);
    try {
      const readExpr = `(()=>{const norm=s=>(s||'').trim().replace(/\\s+/g,' ');const vis=e=>!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';const t=document.body?.innerText||'';const lines=t.split('\\n').map(norm).filter(Boolean);const buttons=[...document.querySelectorAll('button,a,[role=button]')].filter(vis).map(e=>({text:norm(e.innerText),label:norm(e.getAttribute('aria-label')),disabled:!!e.disabled||e.getAttribute('aria-disabled')==='true'})).filter(x=>(x.text||x.label)&&/领取|claim/i.test(x.text+' '+x.label)&&!/已领取|claimed/i.test(x.text+' '+x.label)&&!x.disabled);const notStarted=/活动暂时还没开始|No (?:active )?campaign/i.test(t);const emptyTasks=/暂无奖励任务|No reward tasks/i.test(t);const emptyRecords=/暂无奖励记录|No reward history/i.test(t);const login=/登录后查看奖励|Sign in to view rewards|请在 App 中登录/i.test(t);const loading=!!document.querySelector('[data-testid="rewards-skeleton"]')||/正在加载奖励|Loading rewards/i.test(t);return {loading,login,notStarted,emptyTasks,emptyRecords,buttons:buttons.slice(0,8),text:lines.filter(x=>x.length<120&&/奖励任务|邀请记录|奖励记录|可领取|领取奖励|已领取|活动|任务|进度|暂无|reward|claim/i.test(x)).slice(0,30)}})()`;
      let d = await waitFor(async () => { const v = await evalJS(wp, readExpr); return v && !v.loading && (v.notStarted || v.emptyTasks || v.buttons.length || v.text.some(x => /进行中|已完成|可领取|去完成|已领取/.test(x))) ? v : null; }, 16000, 450);
      await sleep(650); if (d) d = await evalJS(wp, readExpr);
      if (!d) throw Error('奖励中心加载超时');
      if (d.login) return item(app, 'needs_login', app.login, { nextCheckAt: now() + 4 * 3600 });
      if (d.buttons.length) {
        let claimed = false, state = 'claimable';
        if (allowClaim) {
          const before = d.buttons.length;
          if(!await click(wp,'zcode')) return item(app,'manual','请在奖励中心确认活动条件',{nextCheckAt:now()+7200});
          await sleep(2500);
          const after = await evalJS(wp, readExpr);
          claimed = !after.loading && !after.login && after.buttons.length < before && after.text.some(t=>/^(已领取|领取成功|奖励已到账|reward claimed)$/i.test(t) && !d.text.includes(t));
          state = claimed ? 'claimed' : 'claimable';
          return item(app, state, claimed ? '已领取奖励，请在奖励记录核对到账' : '已点击领取，但未能确认到账，请打开奖励中心核对', { claimed: claimed || undefined, nextCheckAt: claimed ? now() + 6 * 3600 : now() + 3600 });
        }
        return item(app, 'claimable', `奖励中心出现 ${d.buttons.length} 项可领取：${d.buttons.map(x => x.text || x.label).slice(0, 2).join('、')}`, { claimable: d.buttons.length, nextCheckAt: now() + 3600 });
      }
      let detail;
      if (d.notStarted) detail = '活动暂未开始 · 暂无奖励任务';
      else if (d.emptyTasks) detail = '暂无奖励任务' + (d.emptyRecords ? ' · 暂无奖励记录' : '');
      else detail = '奖励中心有内容，暂未发现可领取按钮';
      return item(app, 'idle', detail, { nextCheckAt: now() + 2 * 3600 });
    } finally { wp.close(); }
  });
}

async function one(id, allowClaim) {
  const app = APPS[id]; if (!app) throw Error('未知来源');
  try {
    let r;
    if (id === 'workbuddyDaily') r = await workbuddyDaily(app, allowClaim);
    else if (id === 'minimaxDaily') r = await minimaxDaily(app, allowClaim);
    else r = await zcodeRewards(app, allowClaim);
    return r;
  } catch (e) {
    if (e instanceof BusyError) return item(app, 'busy', e.message, { nextCheckAt: now() + 1800 });
    return item(app, 'error', '检查失败，请在客户端核对', { nextCheckAt: now() + 3600 });
  }
}

export function requests(argv){
  const [mode,...args]=argv;
  if(!['status','auto','claim'].includes(mode))return [];
  const flags=args.filter(a=>a.startsWith('--'));
  const ids=[...new Set(args.filter(a=>!a.startsWith('--')))];
  if(ids.some(id=>!Object.hasOwn(APPS,id))||!ids.length)return [];
  if(mode==='claim'&&ids.length!==1)return [];
  if(mode!=='auto')return flags.length?[]:ids.map(id=>({id,claim:mode==='claim'}));
  if(flags.length!==1 || !flags[0].startsWith('--allow='))return [];
  const permitted=new Set(flags[0].slice(8).split(','));
  return ids.filter(id=>permitted.has(id)).map(id=>({id,claim:true}));
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const items=[];
  for(const job of requests(process.argv.slice(2)))items.push(await one(job.id,job.claim));
  console.log(JSON.stringify({checkedAt:now(),items}));
}
