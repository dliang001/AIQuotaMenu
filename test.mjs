// Parser invariants and safety checks. All sample inputs are unit tests, never shown in the menu.
import {test} from 'node:test';
import {once} from 'node:events';
import {spawn,execFileSync} from 'node:child_process';
import {requests,ownsListener,releaseChild,validEndpoint,clickBonus,readDaily} from './rewards.mjs';

test('Blank commands are inert; no implicit all-account scan or claim',()=>{
  for(const argv of [[],['claim'],['status'],['auto','workbuddyDaily'],['status','--allow=zcodeRewards','zcodeRewards'],['claim','workbuddyDaily','minimaxDaily'],['bad','zcodeRewards'],['claim','constructor']]) assert.deepEqual(requests(argv),[]);
  assert.deepEqual(requests(['status','workbuddyDaily']),[{id:'workbuddyDaily',claim:false}]);
  assert.deepEqual(requests(['auto','--allow=minimaxDaily','workbuddyDaily','minimaxDaily']),[]);
  assert.deepEqual(requests(['status','workbuddyDaily','minimaxDaily']),[]);
  assert.deepEqual(requests(['auto','--allow=workbuddyDaily','workbuddyDaily']),[]);
  assert.deepEqual(requests(['claim','zcodeRewards']),[{id:'zcodeRewards',claim:true}]);
  assert.equal(execFileSync(process.execPath,['quota.mjs','--menu'],{encoding:'utf8'}),'');
  assert.deepEqual(JSON.parse(execFileSync(process.execPath,['rewards.mjs','claim'],{encoding:'utf8'})).items,[]);
});
test('Only a single owned live loopback listener is eligible',()=>{
  const child={pid:42,exitCode:null,signalCode:null};
  const good='p42\nn127.0.0.1:46001\n';
  assert.ok(ownsListener(child,46001,good));
  for(const t of [good+good, good.replace('42','43'), good.replace('127.0.0.1','*'), ''])assert.ok(!ownsListener(child,46001,t));
  assert.ok(!ownsListener({...child,exitCode:0},46001,good));
  assert.ok(validEndpoint('ws://127.0.0.1:46001/devtools/page/abc',46001));
  for(const url of ['ws://127.0.0.1:46002/devtools/page/x','ws://example.org:46001/devtools/page/x','ws://127.0.0.1:46001/devtools/browser/a'])assert.ok(!validEndpoint(url,46001));
});
test('Cleanup leaves a second real process running; no double signal',{timeout:10000},async()=>{
  const launch=()=>spawn(process.execPath,['-e',"require('net').createServer().listen(0,'127.0.0.1',function(){console.log(this.address().port)})"],{stdio:['ignore','pipe','ignore']});
  const child=launch(), other=launch();
  try{
    const [[msg],[msg2]]=await Promise.all([once(child.stdout,'data'),once(other.stdout,'data')]);
    if(process.platform==='darwin'){
      const seen=execFileSync('/usr/sbin/lsof',['-nP',`-iTCP:${Number(msg)}`,'-sTCP:LISTEN','-Fpn'],{encoding:'utf8'});
      assert.ok(ownsListener(child,Number(msg),seen));assert.ok(!ownsListener(other,Number(msg),seen));
    }
    assert.notEqual(Number(msg),Number(msg2));const stopped=once(child,'exit');assert.ok(releaseChild(child));await stopped;
    assert.equal(releaseChild(child),false);assert.equal(other.kill(0),true);
  }finally{for(const p of [other,child]) if(p.exitCode===null&&p.signalCode===null)p.kill('SIGTERM')}
});
test('Daily receipts must come from the visible check-in panel, never chats, promos or ambiguous buttons',()=>{
 const node=(innerText,disabled=false,visible=true)=>({innerText,disabled,getClientRects:()=>visible?[1]:[],getAttribute:()=>null});
 const status=(kind,panels,buttons)=>rendered(readDaily,'https://example.invalid','今日已签到\nClaimed today\n领取',[kind],{
  querySelectorAll:q=>q==='.daily-checkin'||q==='.mavis-popover'?panels:buttons
 });
 for(const [kind,action] of [['mini','签到'],['work','领取积分']]){
  assert.equal(status(kind,[],[]).checked,false);
  assert.equal(status(kind,[node('今日已签到',false,false)],[]).checked,false);
  assert.equal(status(kind,[node('今日已签到')],[]).checked,true);
  assert.equal(status(kind,[],[node(action)]).claimable,true);
  assert.equal(status(kind,[],[node(action,true)]).claimable,false);
  assert.equal(status(kind,[],[node('购买后领取')]).claimable,false);
  assert.equal(status(kind,[node('今日已签到')],[node(action)]),null);
  assert.equal(status(kind,[],[node(action),node(action)]),null);
 }
 assert.equal(status('mini',[node('本轮已连续签到 5 天')],[node('签到')]).streak,'5');
 assert.equal(status('work',[],[node('已领取',true)]).checked,true);
});
test('Only unambiguous, explicitly labelled rewards; reject paid and conditional actions',()=>{
  const check=(kind,labels,context='')=>{
    let count=0;const document={querySelectorAll:()=>labels.map(innerText=>({innerText,getClientRects:()=>[1],getAttribute:()=>null,closest:()=>null,parentElement:{innerText:context},click(){count++}}))};
    runInNewContext(`(${clickBonus.toString()})(${JSON.stringify(kind)})`,{document,getComputedStyle:()=>({visibility:'visible'}),location:{origin:'https://zcode.z.ai',pathname:'/cn/rewards'}});return count;
  };
  assert.equal(check('mini',['每日签到']),1);assert.equal(check('work',['领取积分']),1);assert.equal(check('zcode',['领取奖励']),1);
  assert.equal(check('mini',['领取']),0);assert.equal(check('work',['购买后领取']),0);assert.equal(check('zcode',['领取','领取']),0);
  assert.equal(check('zcode',['领取'],'同意条款并绑定'),0);assert.equal(check('zcode',['Claim'],'Start trial'),0);
});
import assert from 'node:assert/strict';
import {inspect,needsSignIn,parseWeb,parseCodex,parseKimi,parseAgy,parsePanel,workSummary,discover,matchingSite,parseGrokCLI,parseGrokDashboard,mediaRows,parseChatGPTUsage,inspectChatGPTUsage} from './quota.mjs';
import {describeBenefits,inspectBenefits,playPage,dollars,portals} from './benefits.mjs';
import {inspectGrants,parseGrants} from './grants.mjs';
const dateForTest=new Date(2032,11,18,12);
const monthly={kind:'gdp-monthly',status:'Available',left:'$12.00',total:'$16.00',start:'December 1, 2032',end:'November 6, 2033'};
test('OpenAI Platform Received/State/Balance/Expires rows remain visible when Inactive',()=>{
 const rows=[
  {kind:'chatgpt',balance:'$0.00 / $80.00',status:'Inactive',start:'Dec 02, 2032',end:'-'},
  {kind:'chatgpt',balance:'$0.00 / $80.00',status:'Inactive',start:'Nov 09, 2032',end:'-'},
  {kind:'chatgpt',balance:'$0.00 / $8.00',status:'Inactive',start:'Oct 15, 2032',end:'-'}
 ];
 const a=parseGrants({grants:rows},'openaiAPI',dateForTest);
 assert.equal(a.rows.length,3);assert.deepEqual(a.rows.map(r=>r.label),['12/02 赠金','11/09 赠金','10/15 赠金']);
 assert.equal(a.rows[0].value,'$0.00 / $80.00');assert.equal(a.rows[0].percent,0);assert.equal(a.rows[0].grantStatus,'Inactive');assert.equal(a.rows[0].unavailable,true);assert.equal(a.rows[0].spent,undefined);assert.equal(a.rows[0].endDate,undefined);
 assert.equal(a.note,'所列赠金均已停用');
 const active={kind:'chatgpt',balance:'$20.00 / $80.00',status:'Active',start:'Dec 02, 2032',end:'Jan 04, 2033'};
 const b=parseGrants({grants:[active,...rows]},'openaiAPI',dateForTest);assert.equal(b.rows[0].percent,25);assert.equal(b.rows[0].spent,'$60.00');assert.equal(b.note,'停用批次不计入可用赠金');
 assert.equal(parseGrants({grants:[active]},'openaiAPI',dateForTest).note,'');
});
test('ChatGPT web uses explicit left percentage and labels shared Codex allowance',()=>{
 const a=parseChatGPTUsage({windows:[{key:'weekly',percent:0,relativeResetSeconds:266400},{key:'5h',percent:26,relativeResetSeconds:3600}],plan:'ChatGPT Pro 50',shared:true,creditsRemaining:'0'},1986940800);
 assert.deepEqual(a.rows,[{label:'每周共享',percent:0,reset:1987207200,estimated:true},{label:'5 小时',percent:26,reset:1986944400,estimated:true},{label:'网页点数',value:'0 点'}]);
 assert.equal(a.sub,'Pro 50 · 与 Codex 共用');assert.equal(a.note,'');
 assert.throws(()=>parseChatGPTUsage({login:true},1),/未登录/);assert.throws(()=>parseChatGPTUsage({challenge:true},1),/完成验证/);assert.throws(()=>parseChatGPTUsage({windows:[]},1));
 assert.deepEqual(parseChatGPTUsage({windows:[{key:'weekly',percent:100}],plan:'ChatGPT Plus',shared:false},1).rows,[{label:'每周',percent:100,reset:undefined}]);
});
test('Google grants show only monthly developer credits, not expired, annual or Gemini-specific promos',()=>{
 const r=parseGrants({grants:[monthly,{...monthly,kind:'annual'},{...monthly,kind:'gemini'},{...monthly,status:'Expired'},{...monthly,status:'Pending'},{...monthly,end:'2032-12-17'},{...monthly,start:'2032-12-19'}]},'geminiAPI',dateForTest);
 assert.equal(r.rows.length,1);const m=r.rows[0];assert.equal(m.value,'$12.00 / $16.00');assert.equal(m.percent,75);assert.equal(m.spent,'$4.00');assert.equal(m.endDate,'2033-11-06');assert.equal(m.startDate,'2032-12-01');assert.equal(m.reset,undefined);
});
test('OpenAI subscription grants are not Codex credits, full plan, first-period estimates or purchased credits',()=>{
 const pro={kind:'chatgpt',total:'US$81.31',used:'$0.13',end:'Dec 30, 2032'};
 const a=parseGrants({grants:[pro,{...pro,kind:'purchased'},monthly]},'openaiAPI',dateForTest);
 assert.equal(a.rows.length,1);assert.equal(a.rows[0].value,'$81.18 / $81.31');assert.equal(a.rows[0].spent,'$0.13');assert.equal(a.rows[0].endDate,'2032-12-30');
 assert.throws(()=>parseGrants({grants:[{...pro,total:'$100',used:''}]},'openaiAPI',dateForTest));
});
test('Never present a missing, conflicting, invalid currency, or past grant as a spendable amount',()=>{
 for(const data of [{login:true},{multiple:true},{challenge:true},{permission:true},{noMonthly:true},{grants:[]}])assert.throws(()=>parseGrants(data,'geminiAPI',dateForTest));
 for(const change of [{left:'€12.00'},{left:'$16.01'},{total:'$0'},{used:'$4.01'},{end:'Nov 31, 2032'},{end:'2032-12-17'},{left:'37'},{status:'Expired'},{left:'$1,2.40'}])assert.throws(()=>parseGrants({grants:[{...monthly,...change}]},'geminiAPI',dateForTest));
 const r=parseGrants({grants:[{...monthly,left:'$0.00',status:'Used'}]},'geminiAPI',dateForTest);assert.equal(r.rows[0].percent,0);assert.equal(r.rows[0].spent,'$16.00');
});
test('Codex reset vouchers are not dollar grants or automatic resets',()=>{
 const base={rateLimits:{primary:{usedPercent:61,windowDurationMins:10080},credits:{hasCredits:false,balance:'0'}}};
 const c={resetType:'codexRateLimits',status:'available',expiresAt:Math.floor(Date.now()/1000)+86400};
 const a=parseCodex({...base,rateLimitResetCredits:{availableCount:1,credits:[c]}});
 assert.equal(a.rows.length,2);assert.equal(a.rows[1].value,'1 次');assert.equal(a.rows[1].expires,c.expiresAt);assert.equal(a.rows[1].reset,undefined);
 assert.equal(parseCodex({...base,rateLimitResetCredits:{availableCount:0,credits:[]}}).rows.length,1);
 assert.equal(parseCodex({...base,rateLimitResetCredits:{availableCount:1,credits:[{...c,expiresAt:1}]}}).rows.length,1);
});
test('Unified Grok CLI has a weekly reset and never infers free quota from an empty wallet',()=>{
 const config={isUnifiedBillingUser:true,creditUsagePercent:58,currentPeriod:{type:'USAGE_PERIOD_TYPE_WEEKLY',end:'2032-12-19T00:00:00.000+00:00'},prepaidBalance:{val:0}};
 const a=parseGrokCLI({config});assert.deepEqual(a.rows,[{label:'每周共享额度',percent:42,reset:1987027200}]);
 delete config.creditUsagePercent;assert.throws(()=>parseGrokCLI({config}));
});
test('Dashboard isolates shared consumption, not 39 percent remaining media quota',()=>{
 const g={label:'Weekly included usage',used:58,breakdown:['Imagine 39%','Chat 15%','Grok Build 2%','API 2%']};
 const a=parseGrokDashboard(g);assert.equal(a.rows.length,1);assert.equal(a.rows[0].percent,42);assert.equal(a.parts.length,4);assert.deepEqual(a.parts[0],{label:'生图与视频',value:'39%'});
 assert.equal(parseGrokDashboard({...g,breakdown:['Imagine 39%']}).parts,undefined);
 assert.throws(()=>parseGrokDashboard({...g,used:null}));assert.throws(()=>parseGrokDashboard({...g,label:'Additional usage'}));
});
test('Separate product attribution is still usage, independent caps are separate remaining rows',()=>{
 const g={label:'Weekly included usage',used:30,breakdown:['Images 10%','Videos 20%']};
 const a=parseWeb({grok:g,media:['12 images remaining','2 videos left']},'grokWeb');assert.deepEqual(a.parts.map(p=>p.label),['生图','视频']);assert.deepEqual(a.rows.map(m=>m.display||m.value||m.percent),[70,'12 次','2 次']);
 assert.deepEqual(mediaRows(['Images 10%','Video 15%','生成视频和图片共剩余 5 次','Imagine 39%']),[]);
 assert.deepEqual(mediaRows(['图片剩余 6 张','视频还可生成 0 次']).map(r=>r.value),['6 次','0 次']);
 assert.equal(mediaRows(['图片剩余 6 张','图片剩余 2 张']).length,0);
});
test('The two explicit media limit meters do not consume a general counter',()=>{
 const media=[{kind:'meter',text:'Image quota 70% used'},{kind:'meter',text:'Video limit 8% remaining'}];
 const g=parseWeb({media,groups:['Current usage\n3% used']},'gemini');assert.deepEqual(g.rows.map(m=>m.percent),[97,30,8]);
});
test('Media requires a clear measurement, no guest data or merged balances',()=>{
 assert.throws(()=>parseWeb({login:true,mediaOnly:true,media:['5 images left']},'chatgpt'));
 assert.throws(()=>parseWeb({mediaOnly:true,media:['Images and videos: 8 images remaining']},'chatgpt'));
 assert.deepEqual(mediaRows(['2/5 images left','2 of 4 videos remaining','1.5 videos remaining']),[]);
 assert.deepEqual(parseWeb({mediaOnly:true,media:['剩余 5 张图片','视频次数已用完']},'chatgpt').rows.map(r=>r.value),['5 次','已达上限']);
});
test('Discovery checks literal installed app paths and separates membership from installation',()=>{
 assert.equal(discover('minimax',p=>p==='/Applications/MiniMax Code.app/Contents/Info.plist'),'MiniMax Code');
 assert.equal(discover('workbuddy',()=>false),'');assert.equal(discover('kimiWeb',p=>p.endsWith('/Kimi.app/Contents/Info.plist')),'Kimi');
 assert.equal(discover('grokWeb',()=>true),'');
 assert.ok(matchingSite('workbuddy',{type:'page',url:'https://www.workbuddy.cn/profile/plans-usage'}));
 for(const url of ['https://www.workbuddy.cn.other.test/','https://attacker.invalid/','file:///a','http://www.workbuddy.cn/']) assert.ok(!matchingSite('workbuddy',{type:'page',url}));
});
test('WorkBuddy counts only credit packages once, preserves zero and rollover and rejects missing values',()=>{
 const a=workSummary([{unit:'credits',total:'100',left:'23'},{unit:'credits',total:'50',left:'7'},{unit:'tokens',total:600,left:400}]);
 assert.equal(a.rows[0].percent,20);assert.equal(a.rows[1].value,'30 / 150');assert.equal(workSummary([{unit:'credits',total:100,left:0}]).rows[0].percent,0);
 assert.equal(workSummary([{unit:'credits',total:0,left:'9'}]).rows[0].value,'9');assert.throws(()=>workSummary([{unit:'credits',total:20,left:null}]));assert.throws(()=>workSummary([]));
});
test('Explicit directional quota labels required for a usage panel',()=>{
 assert.deepEqual(parsePanel(['5 小时用量','已使用 32%','每周限额','剩余 24%'],'minimax').rows.map(r=>r.percent),[68,24]);
 assert.deepEqual(parseWeb({lines:['Weekly credits','17% used']},'grokWeb').rows.map(r=>r.percent),[83]);
 assert.throws(()=>parsePanel(['总使用量','92%'],'kimiWeb'));assert.throws(()=>parsePanel(['积分','已用 130%'],'minimax'));
 assert.throws(()=>parsePanel(['积分','已用 10%','积分','已用 30%'],'minimax'));
});
test('Guest and link states never create a zero-balance row',()=>{
 assert.throws(()=>parseWeb({login:true,value:'0'},'grokWeb'),/未登录/);assert.throws(()=>parseWeb({signed:true},'grokWeb'),/未显示用量/);
});
test('Codex weekly primary, no invented 5-hour quota',()=>{
 const a=parseCodex({rateLimits:{primary:{usedPercent:63,windowDurationMins:10080,resetsAt:1987113600}},account:{email:'example' + '@' + 'example.invalid'}});
 assert.deepEqual(a.rows,[{label:'每周共享',percent:37,reset:1987113600}]);assert.ok(!a.sub.includes('example@'));
});
test('Codex no duplicates and no malformed percentages',()=>{
 const r={primary:{usedPercent:100,windowDurationMins:300},secondary:{usedPercent:null,windowDurationMins:10080}};
 const d=parseCodex({rateLimits:r,rateLimitsByLimitId:{codex:r}});assert.equal(d.rows.length,1);assert.equal(d.rows[0].percent,0);
 assert.throws(()=>parseCodex({rateLimits:{primary:{}}}));
});
test('AGY remaining fractions do not get inverted or rounded to false zero',()=>{
 const a=parseAgy({status:'SUCCESS',command:{name:'usage',data:{groups:[{name:'Gemini Models',buckets:[{remaining_fraction:0.26,window:'weekly'},{remaining_fraction:0.001,window:'5h'}]}]}}});
 assert.deepEqual(a.rows.map(m=>m.percent),[0.1,26]);assert.equal(a.rows[0].reset,undefined);
 assert.throws(()=>parseAgy({status:'FAILED'}));
});
test('Google web clock stays a clock, not assumed to reset today',()=>{
 const a=parseWeb({groups:['Current usage\ninfo\n0% used\nResets at 10:45 PM','Weekly limit\nResets Dec 22 at 9:45 PM\n3% used'],updated:'Updated yesterday'},'gemini');
 assert.equal(a.stale,true);assert.deepEqual(a.rows.map(r=>[r.percent,r.resetText]),[[100,'22:45'],[97,'12/22 21:45']]);
 assert.throws(()=>parseWeb({login:true},'gemini'));assert.throws(()=>parseWeb({groups:['No data']},'gemini'));
});
test('Chinese labels and unknown quotas',()=>{assert.equal(parseWeb({groups:['每周限额\n已使用 27%']},'gemini').rows[0].percent,73);assert.throws(()=>parseWeb({groups:['Current usage\n200% used']},'gemini'))});
test('Kimi monthly total is not duplicated with its Code share',()=>{
 const a=parseKimi({usages:{limit_month_total:{used_ratio:0.9},limit_month_code:{used_ratio:0.3},limit_7d:{used_ratio:0.4}}});assert.equal(a.rows.length,2);assert.equal(a.rows[0].percent,60);
 assert.throws(()=>parseKimi({usage:{limit:200}}));
});
import {runInNewContext} from 'node:vm';
function rendered(fn,url,innerText,args=[],dom={}){
 const document={title:'',body:{innerText},querySelector:()=>null,querySelectorAll:()=>[],...dom};
 return runInNewContext(`(${fn.toString()})(...args)`,{document,location:new URL(url),URL,args,performance:{now:()=>12000},getComputedStyle:()=>({visibility:'visible'})});
}
test('Translated Platform headings, inactive state and suffixed 美元 are recognized without treating lifetime progress as cash',()=>{
 const el=innerText=>({innerText});
 const tr={querySelectorAll:()=>['2032年12月2日','已停用','0.00 美元 / 80.00 美元','-'].map(el)};
 const table={querySelectorAll:s=>s.startsWith('th')?['已接收','州','平衡','过期'].map(el):[tr]};
 const root={innerText:'168.00 美元/ 168.00 美元',querySelectorAll:s=>s.startsWith('table')?[table]:[]};
 const data=rendered(inspectGrants,'https://platform.openai.com/settings/organization/billing/credit-grants',root.innerText,['openaiAPI',false],{querySelector:()=>root});
 const a=parseGrants(data,'openaiAPI',dateForTest);assert.equal(a.rows[0].amountTotal,'$80.00');assert.equal(a.rows[0].unavailable,true);assert.equal(a.rows[0].spent,undefined);assert.equal(a.sub,'Platform 赠金');assert.ok(!a.note.includes('168'));
});
test('Incomplete grants and pagination never imply full spendable balance',()=>{
 const x={kind:'platform',status:'已停用',balance:'0.00 美元 / 80.00 美元',start:'2032年12月2日',end:'-'};
 assert.match(parseGrants({grants:[x,{...x,status:'unknown'}]},'openaiAPI',dateForTest).note,/不推算/);
 assert.match(parseGrants({grants:[x],paged:true},'openaiAPI',dateForTest).note,/不推算/);
 for(const change of [{start:'not a date'},{balance:'0 元 / 100 元'},{status:''}])assert.throws(()=>parseGrants({grants:[{...x,...change}]},'openaiAPI',dateForTest));
});
test('Chinese ChatGPT plan block: independent windows, shared only when marked; ignore extensions and discounts',()=>{
 const lines=['ChatGPT Plus','套餐限额','ChatGPT 和 Codex 共用此额度','5 小时限额','5小时1分钟后重置','剩余 100%','每周限额','7天0小时后重置','剩余 100%','使用限额重置','剩余额度：0','最高可享 40% 折扣','5 小时限额','已用 13%'];
 const d=rendered(inspectChatGPTUsage,'https://chatgpt.com/settings/usage',lines.join('\n'));
 assert.equal(d.plan,'ChatGPT Plus');assert.equal(d.shared,true);assert.equal(d.windows[0].relativeResetSeconds,18060);assert.equal(d.windows[1].relativeResetSeconds,604800);assert.equal(d.creditsRemaining,'0');assert.equal(d.windows.length,2);
 assert.equal(rendered(inspectChatGPTUsage,'https://chatgpt.com/',lines.join('\n')),null);
});
test('English ChatGPT status and regressions: an absent percentage never borrows from another window',()=>{
 const d=rendered(inspectChatGPTUsage,'https://chatgpt.com/settings/usage','ChatGPT Pro 50\nPlan limits\nShared across all of ChatGPT and Codex\n5-hour limit\nWeekly limit\nResets in 3d 2h\n0% left\nCredits\n1,234 credits remaining');
 assert.equal(d.windows.length,1);assert.equal(d.windows[0].key,'weekly');assert.equal(d.windows[0].percent,0);assert.equal(d.creditsRemaining,'1234');assert.equal(d.windows[0].relativeResetSeconds,266400);
 assert.equal(rendered(inspectChatGPTUsage,'https://chatgpt.com/settings/usage','Plan limits\nWeekly limit\n100% left 25% used'),null);
});
test('AI Studio: an explicit eligible balance is not a cap, promotion, spend or a claim',()=>{
 const parse=s=>rendered(inspectBenefits,portals.studio,'Gemini API Billing\n'+s,['studio',portals.studio]);
 assert.equal(parse('$500 Billing Account Tier Cap\nCost\n$4.00'),null);
 const d=parse('$12 eligible GCP credits\n· $500 Billing Account Tier Cap\nSwitch to prepay');assert.equal(d.eligible,'12');assert.equal(d.offer,false);
 assert.equal(parse('$0 eligible GCP credits').eligible,'0');assert.equal(parse('$3 eligible GCP credits\n$7 eligible GCP credits'),null);
 assert.equal(dollars('0'),'$0.00');assert.equal(dollars('3.113'),null);assert.equal(dollars('1,3'),null);
});
test('Only a visible, enabled monthly action can trigger a Google claim notice',()=>{
 function detect(label,disabled){const btn={innerText:label,disabled,getClientRects:()=>[1],getAttribute:()=>null,closest:()=>null};return rendered(inspectBenefits,portals.studio,'Gemini API Billing\n$0 eligible GCP credits',['studio',portals.studio],{querySelectorAll:()=>[btn]}).offer}
 assert.equal(detect('Claim monthly credits',false),true);assert.equal(detect('Claim monthly credits',true),false);assert.equal(detect('Upgrade to claim monthly credits',false),false);
});
test('Google One points are not Flow uses, marketing prices are not balance',()=>{
 const d=rendered(inspectBenefits,portals.points,'AI credits activity\nAI credits\n0\nAdd\nNo recent activity',['points',portals.points]);assert.equal(d.points,'0');
 assert.equal(rendered(inspectBenefits,'https://one.google.com/ai/credits','Get AI credits\n500 credits',['points',portals.points]),null);
 const a=describeBenefits({points:d,dev:{monthly:[{month:"October '32",total:'16',balance:'12.00',offer:false}],cert:true}});assert.equal(a.rows[0].value,'剩余 $12.00 / $16.00');assert.ok(!a.rows.some(x=>x.offer));assert.ok(!a.rows.find(x=>x.label==='Flow').value.includes('0'));
});
test('Google claim links allow only the official offer page, never arbitrary URL or payment',()=>{
 for(const s of ['https://evil.invalid','//evil.invalid','/benefits/../../billing','/benefits/123?activate=true','/ai/credits'])assert.equal(playPage(s),portals.perks);
 const path='/benefits/'+'a'.repeat(32);assert.equal(playPage(path),'https://one.google.com'+path);
});
import {pickAnchor,routeProfiles} from './profiles.mjs';
test('OpenAI net is signed; wallet, entitlement, promo and credit grants do not fill a missing net',()=>{
 const from=s=>rendered(inspectBenefits,portals.overview,s,['overview',portals.overview]);
 const x=from('API credit balance\n-US$1.75\nChatGPT subscription linked\nWallet balance\nUS$0.00');
 assert.equal(x.negative,true);assert.equal(x.net,'1.75');assert.equal(x.linked,true);
 assert.equal(from('Wallet balance\nUS$0.00'),null);assert.equal(from('API credit balance\nAdd payment details\nWallet balance\nUS$0.00'),null);
 const plan=rendered(inspectBenefits,portals.openaiPlan,'API subscription benefit\n$80 in API credits each month with Pro\nYour API org “Example” is connected.\nActive',['openaiPlan',portals.openaiPlan]);assert.equal(plan.active,true);assert.equal(plan.monthly,'80');assert.equal(plan.linked,true);
});
test('Multiple Chrome profiles: billing anchors win over unrelated pages; ambiguity fails closed',()=>{
 const tab=(url,browserContextId)=>({url,browserContextId,type:'page'});
 const tabs=[tab('https://chatgpt.com/','A'),tab('https://platform.openai.com/settings/organization/billing/credit-grants','B'),tab('https://console.cloud.google.com/billing','A'),tab('https://gemini.google.com/usage','B')];
 assert.equal(pickAnchor(tabs,'openai').browserContextId,'B');assert.equal(pickAnchor(tabs,'google').browserContextId,'A');
 assert.throws(()=>pickAnchor([...tabs,tab(portals.overview,'C')],'openai'),/多个/);assert.equal(pickAnchor([tab('https://platform.openai.com.evil.invalid/','B')],'openai'),null);
});
test('No background window activation or navigation in a mismatched profile; only owned hidden targets close',async()=>{
 const calls=[];const tab={type:'page',targetId:'user',browserContextId:'B',url:portals.overview};
 let seq=0;
 const c={close(){},async call(m,p){calls.push([m,p]);if(m==='Target.getTargets')return {targetInfos:[tab]};if(m==='Target.createTarget')return {targetId:'helper'+(++seq)};if(m==='Target.getTargetInfo')return {targetInfo:{targetId:p.targetId,browserContextId:'A'}}}};
 const r=await routeProfiles(c,['chatgpt'],false);assert.throws(()=>r.client('openai'),/窗口不同/);await r.close();
 assert.ok(!calls.some(([m])=>m==='Page.navigate'||m==='Target.activateTarget'));
 assert.deepEqual(calls.filter(([m])=>m==='Target.closeTarget').map(([,p])=>p.targetId),['helper1','helper2']);
});
test('A supported Chrome profile can sync without activation, with every blank verified',async()=>{
 const calls=[],contexts=new Map(),closed=[];
 const c={close(){},async call(m,p){calls.push(m);
  if(m==='Target.getTargets')return {targetInfos:[{type:'page',targetId:'user',browserContextId:'B',url:portals.overview}]};
  if(m==='Target.createTarget'){assert.equal(p.url,'about:blank');assert.ok(p.hidden&&p.background);const targetId='hidden'+contexts.size;contexts.set(targetId,p.browserContextId||'A');return {targetId}}
  if(m==='Target.getTargetInfo')return {targetInfo:{targetId:p.targetId,browserContextId:contexts.get(p.targetId)}};
  if(m==='Target.closeTarget')closed.push(p.targetId);
 }};
 const route=await routeProfiles(c,['chatgpt','openaiAPI']);
 const client=route.client('openai');for(let i=0;i<2;i++){
  const t=await client.call('Target.createTarget',{url:'about:blank',hidden:true,background:true});assert.equal(contexts.get(t.targetId),'B');
 }
 await route.close();assert.ok(!calls.includes('Target.activateTarget'));assert.deepEqual(closed,[...contexts.keys()]);
});
import {benefitPage,summarizeAccounts} from './benefits.mjs';
import {chooseProfile,slotExpression,accountSlot,accountURL} from './profiles.mjs';
test('Offer list is not a claim; details require an enabled button',()=>{
 const path='/benefits/'+'b'.repeat(32);
 const dom={querySelectorAll:()=>['Google Store rewards','Google Flow Benefit','Google Calendar Appointments Scheduling features','redirect'].map((label,i)=>({origin:i===3?'https://elsewhere.invalid':'https://one.google.com',pathname:[path,'/benefits/'+'e'.repeat(32),'/benefits/calendar_appointments_user_benefit','/benefits/'+'f'.repeat(32)][i],getAttribute:()=> 'View details for '+label,getClientRects:()=>[1]}))};
 const perks=rendered(inspectBenefits,portals.perks,'Your current benefits\n3 available',['perks',portals.perks],dom);
 assert.equal(perks.items.length,3);assert.equal(perks.items[0].id,'store');
 const btn={innerText:'Claim benefit',disabled:false,getClientRects:()=>[1],getAttribute:()=>null,closest:()=>null};
 const probe=text=>rendered(inspectBenefits,benefitPage(path),'Google Store\nAvailable now\n'+text,['store',benefitPage(path)],{querySelectorAll:()=>[btn]});
 const a=describeBenefits({perks,store:probe('Get 5% back in Store credit')});
 assert.equal(a.detailsRead,3);assert.equal(a.rows.filter(r=>r.offer).length,1);assert.match(a.rows.find(r=>r.offer).value,/5%/);
 assert.equal(probe('Already claimed').claimable,false);btn.disabled=true;assert.equal(probe('Claim benefit').claimable,false);
 assert.equal(benefitPage('/benefits/calendar_appointments_user_benefit'),'https://one.google.com/benefits/calendar_appointments_user_benefit');
 for(const p of ['https://elsewhere.invalid',path+'?redirect=x',path+'/claim',path+'#activate',undefined,'/benefits/../checkout'])assert.equal(benefitPage(p),portals.perks);
});
test('Prior cohort is not replaced by calendar month',()=>{
 const dev={monthly:[{month:"May '32",balance:'15',total:'20'}],nvidia:true};
 const prev=describeBenefits({dev,now:new Date(2032,5,12)});assert.match(prev.periodNote,/6 月批次未列出/);assert.ok(!prev.rows.some(r=>r.offer));assert.match(prev.rows[0].label,/2032 年 5 月/);
 assert.equal(describeBenefits({dev,now:new Date(2032,4,12)}).periodNote,null);
});
test('Count visible signed-in entries, not duplicates or hidden addresses',()=>{
 const users=['alpha','alpha','beta','gamma','delta'].map((x,i)=>({innerText:x+'@'+'example.invalid'+(i===3?' signed out':''),getClientRects:()=>i===4?[]:[1],closest:()=>null,getAttribute:()=>null,href:i===2?'https://accounts.google.com/?authuser=1':''}));
 const r=rendered(summarizeAccounts,'https://ogs.google.com/','Sign out of all accounts',[],{querySelectorAll:()=>users});assert.equal(r.visible,2);assert.equal(r.slots[0],1);assert.doesNotMatch(JSON.stringify(r),/@|alpha|beta|gamma/);
 assert.equal(rendered(summarizeAccounts,'https://other.invalid/','Sign out',[],{querySelectorAll:()=>users}),null);
});
test('Closed profile and conflicting slots never fall back silently',()=>{
 const tab=(browserContextId,url)=>({type:'page',url,browserContextId});const t=[tab('A',portals.one),tab('B',portals.perks),tab('B','https://gemini.google.com/u/2/usage')];
 assert.match(chooseProfile(t,'google','A').error,/多个/);assert.match(chooseProfile(t,'google','A',{google:'B'}).error,/账号/);
 const b=chooseProfile(t,'google','A',{google:'B',slot:2});assert.equal(b.expected,'B');assert.deepEqual(b.slots,[0,2]);assert.equal(b.error,undefined);
 assert.match(chooseProfile(t,'google','A',{google:'C'}).error,/关闭/);
 assert.equal(chooseProfile([tab('A',portals.overview),tab('B',portals.overview)],'openai','A',{openai:'B'}).expected,'B');
});
test('Secondary account redirects and inconsistent frames rejected',()=>{
 assert.equal(accountSlot(portals.one+'?authuser=2'),2);assert.equal(accountSlot(portals.one+'u/2/benefits?authuser=3'),-1);
 assert.equal(accountSlot(portals.one+'?authuser=other'),-1);assert.equal(accountURL(portals.one,0),portals.one);assert.equal(accountURL(portals.dev,2),portals.dev+'?authuser=2');
 assert.throws(()=>accountURL('https://elsewhere.invalid/',1));assert.throws(()=>accountURL(portals.one,-1));
 const probe=(url,frames=[])=>runInNewContext(slotExpression('true',2),{location:new URL(url),URL,document:{querySelectorAll:()=>frames}});
 assert.equal(probe(portals.one),null);assert.equal(probe(portals.one+'?authuser=2'),true);assert.equal(probe(portals.one+'?authuser=2',[{src:'https://ogs.google.com/a?authuser=0'}]),null);
});
test('Missing detail paths do not imply claimable rewards',()=>{
 const d=describeBenefits({perks:{count:'7',items:[]}});assert.equal(d.detailsRead,0);assert.match(d.note,/明细未读全/);assert.equal(d.rows.some(x=>x.offer),false);
});
test('Portal calendar, not the shell time zone, determines the month',()=>{
 const dev={monthly:[{month:"Feb '32",balance:'11',total:'15'}]};const now=new Date('2032-01-31T22:30:00Z');
 assert.equal(describeBenefits({one:{zone:'Asia/Shanghai'},dev,now}).periodNote,null);
 assert.match(describeBenefits({one:{zone:'UTC'},dev,now}).periodNote,/1 月批次/);
});

import {requestFor,sessionPath,loginObserver,syncAccount} from './accounts.mjs';
test('No Google membership signals: never count default navigation links as a verified account',()=>{
 const r=describeBenefits({one:null,dev:null,perks:null,points:null});
 assert.equal(r.stale,true);assert.match(r.error,/未读到/);assert.deepEqual(r.rows,[]);
});
test('New login profiles require a UUID and a known service; no names or paths as input',()=>{
 const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002';
 assert.notEqual(sessionPath('/example','openai',a),sessionPath('/example','google',a));
 assert.notEqual(sessionPath('/example','google',a),sessionPath('/example','google',b));
 for(const v of ['','../../profile','default',a+'/extra',null])assert.throws(()=>sessionPath('/example','google',v));
 assert.throws(()=>sessionPath('/example','../',b));
});
test('Manual account pipe permits only its own sources, never arbitrary URLs, CLI or claims',()=>{
 const job='10000000-0000-4000-8000-000000000003';
 assert.equal(requestFor('google',{action:'login',url:'https://other.invalid/'}).login,'https://gemini.google.com/');
 assert.equal(requestFor('openai',{action:'login'}).login,'https://chatgpt.com/');
 assert.deepEqual(requestFor('openai',{action:'read',job,ids:['openaiAPI','chatgpt']}).args,['--menu','openaiAPI','chatgpt']);
 for(const ids of [[],['codex'],['gemini','chatgpt'],['deepseek'],['claim'],['--align']])assert.equal(requestFor('google',{action:'read',job,ids}),null);
 for(const req of [{action:'open',key:'googleBenefits'},{action:'open',key:'https://other.invalid/'},{action:'read',ids:['chatgpt']},{action:'eval'},{action:'open',key:'studio'}])assert.equal(requestFor('openai',req),null);
 assert.equal(requestFor('google',{action:'open',key:'openaiAPI'}),null);
});

import {epoch,windowEnd,resetHint} from './deadlines.mjs';
test('Grok billing DOM selects the weekly reset, not renewal or monthly spend; no invented hour',async()=>{
 const origin='https://grok.com';
 const extract=async text=>{
  const attrs={'aria-label':'Weekly included usage','aria-valuenow':'32','aria-valuemax':'100','aria-valuetext':'32% used'};
  const bar={getAttribute:k=>attrs[k],parentElement:{innerText:'32% used',parentElement:{innerText:text,parentElement:{innerText:text+'\nResets Mar 1, 2032 (UTC) · Set monthly limit'}}}};
  const data=await rendered(inspect,origin+'/dashboard/billing','',[ 'grokWeb',origin,true],{querySelectorAll:s=>s==='[aria-valuenow][aria-label]'?[bar]:[]});
  return parseWeb(data,'grokWeb').rows[0];
 };
 const row=await extract('Renews May 10, 2033\nResets Mar 3, 2032 (UTC)\nWeekly included usage');
 assert.equal(row.resetDate,'2032-03-03');assert.equal(row.resetZone,'UTC');assert.equal(row.reset,undefined);assert.equal(row.percent,68);
 assert.equal((await extract('每周用量\n将于 2032年3月3日 重置')).resetDate,'2032-03-03');
 for(const text of ['Renews Mar 12, 2032','Resets Mar 2, 2032\nResets Mar 4, 2032','Resets Feb 31, 2032'])assert.equal((await extract(text)).resetDate,undefined);
});
test('Window timestamps accept provider seconds, milliseconds and ISO but reject malformed instants',()=>{
 for(const n of ['1987027200','1987027200000',{seconds:'1987027200'},1987027200000,'2032-12-19T08:00:00+08:00'])assert.equal(epoch(n),1987027200);
 for(const n of ['2032-02-31T01:00:00Z','2032-12-19','01/03','Jan 5','not a time',null,0,-1,Infinity])assert.equal(epoch(n),undefined);
 assert.deepEqual(windowEnd('2032-12-19'),{resetDate:'2032-12-19'});
 const config={currentPeriod:{type:'USAGE_PERIOD_TYPE_WEEKLY'},creditUsagePercent:0,billingPeriodEnd:'2033-01-01T00:00:00Z'};
 assert.equal(parseGrokCLI({config}).rows[0].reset,undefined);
 config.currentPeriod.end={seconds:'1987027200'};assert.equal(parseGrokCLI({config}).rows[0].reset,1987027200);
});
test('Provider date hints preserve precision, scope and time zone; relative estimates use capture time',()=>{
 assert.deepEqual(resetHint(['Resets in 1 day 3 hours 5 minutes'],100),{reset:97600,estimated:true});
 assert.deepEqual(resetHint(['重置时间：2032年12月19日17:00']),{resetDate:'2032-12-19',resetText:'17:00'});
 assert.deepEqual(resetHint(['2032年12月19日重置']),{resetDate:'2032-12-19'});
 assert.deepEqual(resetHint(['Resets Dec 19, 2032 at 12:00 AM (UTC)']),{reset:1987027200});
 assert.deepEqual(resetHint(['Resets at 7:45 PM']),{resetText:'19:45'});
 assert.deepEqual(resetHint(['Resets Feb 30, 2034','Renews Jan 1, 2031','Resets at 22:65']),{});
 const p=parsePanel(['Weekly limit','17% used','5 小时用量','重置时间：2032-12-20','已使用 50%'],'kimiWeb');
 assert.equal(p.rows[0].resetDate,undefined);assert.equal(p.rows[1].resetDate,'2032-12-20');
 const rows=workSummary([{unit:'credits',total:20,left:1,cycleEnd:'2032-12-19'},{unit:'credits',total:30,left:2,cycleEnd:'2033-01-01'}]).rows;
 assert.deepEqual(rows.map(r=>r.resetDate),['2032-12-19','2032-12-19','2033-01-01','2033-01-01']);
});
test('Absolute ChatGPT resets and media deadlines stay with the right window',()=>{
 const d=rendered(inspectChatGPTUsage,'https://chatgpt.com/settings/usage','Plan limits\n5-hour limit\n12% left\nWeekly limit\nResets Jan 2, 2033 (UTC)\n62% left\nCredits\nResets Jan 3, 2033');
 const rows=parseChatGPTUsage(d).rows;
 assert.equal(rows[0].resetDate,undefined);assert.equal(rows[1].resetDate,'2033-01-02');assert.equal(rows[1].resetZone,'UTC');
 const media=mediaRows(['5 videos remaining\nResets Dec 20, 2032','图片剩余 2 张\n重置：2032-12-19']);
 assert.deepEqual(media.map(x=>x.resetDate),['2032-12-19','2032-12-20']);
 assert.ok(mediaRows(['5 videos remaining\n2 images remaining\nResets Jan 1, 2033']).every(x=>!x.resetDate));
 assert.deepEqual(resetHint(['将于2033年1月1日','Renews Dec 20, 2032']),{});
 assert.equal(mediaRows(['5 videos remaining\nResets Dec 20, 2032','5 videos remaining\nResets Dec 19, 2032'])[0].resetDate,undefined);
 const relative=rendered(inspectChatGPTUsage,'https://chatgpt.com/settings/usage','Plan limits\nWeekly limit\nResets in 1 day 3 hours 5 minutes\n62% left');
 assert.deepEqual(parseChatGPTUsage(relative,100).rows[0],{label:'每周',percent:62,reset:97600,estimated:true});
});
test('A Google grant expiry belongs to its own card, not the cohort or an unrelated promotion',()=>{
 const card={innerText:"October '32\nRemaining balance: $12.00\nExpires on Dec 20, 2032",querySelectorAll:()=>[]};
 const title={innerText:'$16 monthly Gen AI & Cloud credits',getClientRects:()=>[1],closest:()=>card};
 const dev=rendered(inspectBenefits,portals.dev,'Offer expires Jan 1, 2035',['dev',portals.dev],{querySelectorAll:()=>[title]});
 const points=rendered(inspectBenefits,portals.points,'AI credits activity\nAI credits\n1,500\nResets Jan 2, 2033',['points',portals.points]);
 const a=describeBenefits({dev,points});
 assert.equal(a.rows[0].endDate,'2032-12-20');assert.equal(a.rows.find(x=>x.target==='points').resetDate,'2033-01-02');
 assert.equal(describeBenefits({dev:{monthly:[{total:'16',balance:'12',month:"October '32"}]}}).rows[0].endDate,undefined);
});
test('WorkBuddy server login denial is definitive and is not polled away by the SPA grace period',async()=>{
 let calls=0;
 const ctx={location:new URL('https://www.workbuddy.cn/profile/plans-usage'),URL,AbortSignal,window:{},
  document:{title:'',readyState:'complete',body:{innerText:'WorkBuddy plans and usage'},querySelectorAll:()=>[]},
  fetch:async()=>{calls++;return {status:401,ok:false}}};
 const read=()=>runInNewContext(`(${inspect.toString()})('workbuddy',location.origin,true)`,ctx);
 const denial=await read();assert.equal(denial.definitive,true);assert.throws(()=>parseWeb(denial,'workbuddy'),/未登录/);
 await read();assert.equal(calls,1);
});
test('Distinct grant expiry, unknown expiry and reset passes keep independent deadlines',()=>{
 const base={kind:'platform',start:'Dec 02, 2032',status:'Active',balance:'$2.00 / $3.00'};
 const r=parseGrants({grants:[{...base,end:'Never'},{...base,end:'-'}]},'openaiAPI',dateForTest);
 assert.equal(r.rows[0].noExpiry,true);assert.equal(r.rows[1].noExpiry,undefined);
 const expiresAt=Math.floor(Date.now()/1000)+86400;
 const pass={resetType:'codexRateLimits',status:'available',expiresAt};
 const rows=parseCodex({rateLimitResetCredits:{availableCount:4,credits:[pass,pass,{...pass,expiresAt:expiresAt+50}]}}).rows;
 assert.deepEqual(rows.map(x=>[x.value,x.expires]),[['2 次',expiresAt],['1 次',expiresAt+50],['1 次',undefined]]);
 const calendar=parseCodex({rateLimitResetCredits:{availableCount:1,credits:[{...pass,expiresAt:'2099-01-01'}]}}).rows[0];
 assert.equal(calendar.endDate,'2099-01-01');assert.equal(calendar.expires,undefined);
});
test('Only definitive login and verification failures pause background checks',()=>{
 for(const error of ['请在账单页完成浏览器验证','此 Chrome 未登录','CLI 未授权 · 已配置代理','凭据已过期','需重新登录','浏览器会话未确认'])assert.ok(needsSignIn({error}));
 for(const error of ['已登录，需在用量页查看','未连接 Chrome 9222','读取受限，稍后再试','查询超时','页面未返回额度'])assert.ok(!needsSignIn({error}));
 assert.ok(needsSignIn({stale:true,authRequired:true}));
});
test('Only a tracked sign-in return can trigger one refresh. Background requests cannot open web links or other sources',async()=>{
 let signals=0;const w=loginObserver('google',()=>signals++);
 w.track({targetId:'owned',url:'https://gemini.google.com/'});
 for(const url of ['https://accounts.google.com/signin','https://gemini.google.com/'])w.observe({targetId:'hidden',url});
 w.observe({targetId:'owned',url:'https://accounts.google.com/signin'});
 for(const url of ['https://gemini.google.com.evil.invalid/','http://gemini.google.com/','https://chatgpt.com/'])w.observe({targetId:'owned',url});
 assert.equal(signals,0);
 for(let n=0;n<2;n++)w.observe({targetId:'owned',url:'https://gemini.google.com/app'});
 assert.equal(signals,1);
 w.track({targetId:'billing',url:'about:blank'});
 w.observe({targetId:'billing',url:'https://accounts.google.com/signin'});
 w.observe({targetId:'billing',url:'https://console.cloud.google.com/billing'});
 assert.equal(signals,2);
 for(const ids of [['open'],['claim'],['--align'],['gemini','chatgpt']])await assert.rejects(syncAccount('openai','10000000-0000-4000-8000-000000000003',ids,()=>assert.fail('ran')),/invalid sources/);
});
