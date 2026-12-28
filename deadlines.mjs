// Quota windows are not subscription renewals. Keep a calendar date (and its
// provider zone) distinct from an instant: a date alone never means midnight.
import {civilDate} from './grants.mjs';

export function epoch(value){
 if(value && typeof value==='object')value=value.seconds;
 if(typeof value==='string'){
  value=value.trim();
  if(/^\d{10}(?:\d{3})?$/.test(value))value=Number(value);
  else {
   const iso=value.match(/^(\d{4}-\d\d-\d\d)T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)$/i);
   if(!iso||!civilDate(iso[1]))return undefined;
   value=Date.parse(value)/1000;
  }
 }
 if(!Number.isFinite(value)||value<=0)return undefined;
 const seconds=Math.floor(value>=1e12?value/1000:value);
 return seconds>0&&seconds<Date.UTC(2201,0,1)/1000?seconds:undefined;
}

export function windowEnd(value){
 const reset=epoch(value);
 if(reset)return {reset};
 if(typeof value==='string'){
  const resetDate=civilDate(value);
  if(resetDate)return {resetDate};
 }
 return {};
}

export function countdown(seconds,checkedAt){
 if(!Number.isSafeInteger(seconds)||seconds<=0||seconds>366*86400||!Number.isFinite(checkedAt))return {};
 return {reset:Math.floor(checkedAt)+seconds,estimated:true};
}

const months='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const pad=n=>String(n).padStart(2,'0');
function parseLine(raw,checkedAt){
 const line=raw.trim().replace(/\s+/g,' ');
 // Only explicitly labelled resets within the same meter are candidates.
 const match=line.match(/^(?:resets?\b(?: (?:on|at|in))?|(?:下次|额度)?重置(?:时间|日期)?(?:为|于)?|将于(?=.+重置$))\s*[:：]?\s*(.+?)\s*(?:后?重置)?$/i) ?? line.match(/^(.+?)\s*后?重置$/);
 if(!match)return {};
 let s=match[1].trim();
 const utc=/\s*\(?(?:UTC|GMT)\)?$/i.test(s);
 if(utc)s=s.replace(/\s*\(?(?:UTC|GMT)\)?$/i,'').trim();
 const units={d:86400,天:86400,h:3600,小时:3600,m:60,分钟:60,s:1,秒:1};
 const duration=s.toLowerCase().replace(/days?/g,'d').replace(/hours?|hrs?/g,'h').replace(/minutes?|mins?/g,'m').replace(/seconds?|secs?/g,'s');
 if(/^(?:\d{1,6}\s*(?:[dhms]|天|小时|分钟|秒)\s*)+$/.test(duration)){
  const seconds=[...duration.matchAll(/(\d+)\s*([dhms]|天|小时|分钟|秒)/g)].reduce((n,[,count,unit])=>n+Number(count)*units[unit],0);
  return countdown(seconds,checkedAt);
 }
 const instant=epoch(s);if(instant)return {reset:instant};
 const clock=s.match(/(?:^|(?:,? (?:at )?)|日(?=\d))([01]?\d|2[0-3]):([0-5]\d)\s*(am|pm)?$/i);
 let time='';
 if(clock){
  let h=Number(clock[1]);if(clock[3]){
   if(h<1||h>12)return {};
   h=h%12+(clock[3].toLowerCase()==='pm'?12:0);
  }
  time=pad(h)+':'+clock[2];s=s.slice(0,clock.index).trim();
 }
 const date=civilDate(s);
 if(date){
  if(time&&utc)return {reset:epoch(date+'T'+time+':00Z')};
  return {resetDate:date,...(utc?{resetZone:'UTC'}:{}),...(time?{resetText:time}:{})};
 }
 // Pages sometimes omit the year, or even the day. Never invent either.
 let short='';
 const en=s.match(/^([a-z]{3,9}) (\d{1,2})$/i),cn=s.match(/^(\d{1,2})[月/](\d{1,2})日?$/);
 if(en||cn){
  const month=en?months.indexOf(en[1].slice(0,3).toLowerCase())+1:Number(cn[1]);
  const day=Number((en||cn)[2]);if(!civilDate(`2000-${month}-${day}`))return {};
  short=month+'/'+day;
 }else if(/^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun|(?:星期|周)[一二三四五六日天])$/i.test(s))short=s;
 else if(s)return {};
 const text=[short,time,utc?'UTC':''].filter(Boolean).join(' ');
 return short||time?{resetText:text}:{};
}

export function resetHint(lines,checkedAt=Math.floor(Date.now()/1000)){
 const hints=new Map();
 for(const line of lines){
  if(typeof line!=='string'||line.length>80)continue;
  const parsed=parseLine(line,checkedAt);
  if(Object.keys(parsed).length)hints.set(JSON.stringify(parsed),parsed);
 }
 return hints.size===1?hints.values().next().value:{};
}
