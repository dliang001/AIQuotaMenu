#!/usr/bin/env node
// Reward/claim helper. Uses only official, already-signed-in desktop clients on
// localhost debugging ports. Never extracts cookies/tokens or calls private APIs.
// Read-only unless mode=claim or mode=auto explicitly allows that source.
import { execFileSync } from 'node:child_process';
import os from 'node:os';

const now = () => Math.floor(Date.now() / 1000);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const APPS = {
  workbuddyDaily: {
    name: 'WorkBuddy', kind: 'daily', title: '每日积分', app: '/Applications/WorkBuddy AI.app',
    exe: '/Applications/WorkBuddy AI.app/Contents/MacOS/Electron', port: 49174,
    login: '客户端未登录，刷新不会替你扫码或读取凭据'
  },
  minimaxDaily: {
    name: 'MiniMax Code', kind: 'daily', title: '每日签到', app: '/Applications/MiniMax Code.app',
    exe: '/Applications/MiniMax Code.app/Contents/MacOS/MiniMax Code', port: 49173,
    login: '请打开 MiniMax Code 并登录后刷新'
  },
  zcodeRewards: {
    name: 'ZCode', kind: 'event', title: '奖励任务', app: '/Applications/ZCode.app',
    exe: '/Applications/ZCode.app/Contents/MacOS/ZCode', port: 49175,
    login: '需在 ZCode App 内登录；网页不能代替 App 登录态'
  }
};
const nextLocalMorning = () => {
  const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(0, 5, 0, 0);
  return Math.floor(d.getTime() / 1000);
};
function procIds(pattern) {
  try { return execFileSync('/usr/bin/pgrep', ['-f', pattern], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split(/\s+/).filter(Boolean); }
  catch { return []; }
}
function portPids(port) {
  try { return execFileSync('/usr/sbin/lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().split(/\s+/).filter(Boolean); }
  catch { return []; }
}
async function getJson(url, timeout = 2500) {
  const r = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw Error('HTTP ' + r.status);
  return r.json();
}
async function listTargets(app) {
  if (!portPids(app.port).length) return null;
  const targets = await getJson(`http://127.0.0.1:${app.port}/json/list`);
  if (!Array.isArray(targets)) return null;
  const isZ = app.port === APPS.zcodeRewards.port;
  const sane = isZ ? targets.some(t => t.type === 'page' && /ZCode/i.test(t.title || '')) : targets.some(t => t.type === 'page' && new RegExp(app.name.split(' ')[0], 'i').test(t.title || ''));
  return sane ? targets : null;
}
async function waitFor(fn, timeout = 15000, step = 400) {
  const end = Date.now() + timeout; let last;
  while (Date.now() < end) { try { last = await fn(); if (last) return last; } catch (e) { last = null; } await sleep(step); }
  return null;
}
class BusyError extends Error {}
async function closeApp(app) {
  try {
    const v = await getJson(`http://127.0.0.1:${app.port}/json/version`, 1500);
    const ws = new WebSocket(v.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { const t = setTimeout(() => reject(Error('open timeout')), 1500); ws.onopen = () => { clearTimeout(t); resolve(); }; ws.onerror = reject; });
    ws.send(JSON.stringify({ id: 1, method: 'Browser.close' })); await sleep(500); ws.close();
  } catch {}
  for (let i = 0; i < 12; i++) { if (!portPids(app.port).length && !procIds(app.exe).length) return; await sleep(250); }
  for (const p of portPids(app.port).concat(procIds(app.exe))) { try { process.kill(Number(p), 'SIGTERM'); } catch {} }
  for (let i = 0; i < 10; i++) { if (!portPids(app.port).length && !procIds(app.exe).length) return; await sleep(250); }
  for (const p of portPids(app.port).concat(procIds(app.exe))) { try { process.kill(Number(p), 'SIGKILL'); } catch {} }
}
async function withApp(app, fn) {
  let targets = null;
  try { targets = await listTargets(app); } catch {}
  if (!targets) {
    if (procIds(app.exe).length) throw new BusyError('客户端已打开但没有自动化连接；请先从菜单退出客户端，再回到这里刷新。');
    if (portPids(app.port).length) throw new BusyError('检查端口被其他程序占用。');
    execFileSync('/usr/bin/open', ['-g', '-na', app.app, '--args', `--remote-debugging-port=${app.port}`], {stdio:'ignore', timeout: 8000});
    targets = await waitFor(async () => { const t = await listTargets(app); return t && t.length ? t : null; }, 24000, 500);
    if (!targets) { await closeApp(app); throw Error('客户端启动超时或未完成登录'); }
    try { return await fn(targets); } finally { await closeApp(app); }
  }
  return await fn(targets);
}
async function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { const t = setTimeout(() => reject(Error('页面连接超时')), 3500); ws.onopen = () => { clearTimeout(t); resolve(); }; ws.onerror = () => reject(Error('页面连接失败')); });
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

async function minimaxDaily(app, allowClaim) {
  return await withApp(app, async targets => {
    const target = targets.find(t => t.type === 'page' && /MiniMax Code/i.test(t.title || '')) || targets.find(t => t.type === 'page');
    if (!target) throw Error('未找到 MiniMax Code 主窗口');
    const page = await connect(target);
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
        await evalJS(page, `(()=>{const norm=s=>(s||'').trim().replace(/\\s+/g,' ');const vis=e=>!!e.getClientRects().length;const b=[...document.querySelectorAll('button,[role=button]')].find(e=>vis(e)&&!e.disabled&&/签到|领取|Check in|Claim/i.test(norm(e.innerText))&&!/已签到|Checked in/i.test(norm(e.innerText)));if(!b)return false;b.click();return true})()`);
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
  return await withApp(app, async targets => {
    const target = targets.find(t => t.type === 'page' && /WorkBuddy/i.test(t.title || '')) || targets.find(t => t.type === 'page');
    if (!target) throw Error('未找到 WorkBuddy 主窗口');
    const page = await connect(target);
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
        await evalJS(page, `(()=>{const b=document.querySelector('.daily-checkin-btn-primary');if(!b||b.disabled)return false;b.click();return true})()`);
        const ok = await waitFor(async () => { const v = await evalJS(page, readExpr); return v.checked ? v : null; }, 6500, 400);
        if (ok) { state = 'claimed'; claimed = true; } else state = 'claimable';
      }
      const detail = state === 'claimed' ? '已领取今日积分' : state === 'checked' ? '今日已签到' : '今日积分可领取' + (d.btnText ? ' · ' + d.btnText : '');
      return item(app, state, detail, { claimed: claimed || undefined, nextCheckAt: (state === 'checked' || state === 'claimed') ? nextLocalMorning() : now() + 1800 });
    } finally { page.close(); }
  });
}

async function zcodeRewards(app, allowClaim) {
  return await withApp(app, async targets => {
    let web = targets.find(t => t.type === 'webview' && /^https:\/\/zcode\.z\.ai\//.test(t.url || ''));
    if (!web) {
      let main = targets.find(t => t.type === 'page' && /ZCode/i.test(t.title || ''));
      if (!main) throw Error('未找到 ZCode 主窗口');
      const page = await connect(main);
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
        const ts = await getJson(`http://127.0.0.1:${app.port}/json/list`);
        const w = ts.find(t => t.type === 'webview' && /^https:\/\/zcode\.z\.ai\//.test(t.url || ''));
        return w ? ts : null;
      }, 10000, 400);
      if (!targets2) throw Error('奖励中心未打开');
      web = targets2.find(t => t.type === 'webview' && /^https:\/\/zcode\.z\.ai\//.test(t.url || ''));
    }
    const wp = await connect(web);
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
          await evalJS(wp, `(()=>{const norm=s=>(s||'').trim().replace(/\\s+/g,' ');const vis=e=>!!e.getClientRects().length;const b=[...document.querySelectorAll('button,a,[role=button]')].find(e=>vis(e)&&!/已领取|claimed/i.test(norm(e.innerText)+' '+norm(e.getAttribute('aria-label')))&&/领取|claim/i.test(norm(e.innerText)+' '+norm(e.getAttribute('aria-label')))&&!e.disabled);if(!b)return false;b.click();return true})()`);
          await sleep(2500);
          const after = await evalJS(wp, readExpr);
          claimed = after.buttons.length < before;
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
    return item(app, 'error', e.message || '检查失败', { nextCheckAt: now() + 3600 });
  }
}

const mode = ['status','auto','claim'].includes(process.argv[2]) ? process.argv[2] : 'status';
const args = process.argv.slice(mode === 'status' && !['status','auto','claim'].includes(process.argv[2]) ? 2 : 3);
let ids = args.filter(a => !a.startsWith('--'));
const allowArg = args.find(a => a.startsWith('--allow='))?.slice(8) || '';
const allowSet = new Set(allowArg.split(',').filter(Boolean));
if (mode === 'claim' && ids[0]) allowSet.add(ids[0]);
if (!ids.length) ids = Object.keys(APPS);
const items = [];
for (const id of ids) {
  if (!APPS[id]) continue;
  items.push(await one(id, mode !== 'status' && allowSet.has(id)));
}
console.log(JSON.stringify({ checkedAt: now(), items }));
