import React,{useEffect,useMemo,useState} from 'react';
import {CalendarDays,ChevronLeft,ChevronRight,Clock3,RotateCcw} from 'lucide-react';
import {api} from '../services/api.js';
const OPEN=33300,CLOSE=55800,DAY=86400000;
function parts(now){return Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit',weekday:'long',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));}
function keyAt(y,m,d){return new Date(Date.UTC(y,m,d)).toISOString().slice(0,10);}
function wd(k){const [y,m,d]=k.split('-').map(Number);return new Date(Date.UTC(y,m-1,d)).getUTCDay();}
function stamp(k,s){const [y,m,d]=k.split('-').map(Number);return Date.UTC(y,m-1,d,Math.floor(s/3600)-5,Math.floor(s%3600/60)-30,s%60);}
function clock(ms){const n=Math.max(0,Math.floor(ms/1000));return [Math.floor(n/3600),Math.floor(n%3600/60),n%60].map(x=>String(x).padStart(2,'0')).join(':');}
export default function DashboardMarketSession(){
 const [now,setNow]=useState(()=>new Date()),[holidays,setHolidays]=useState(new Set()),[calendar,setCalendar]=useState(false),[month,setMonth]=useState(()=>{const p=parts(new Date());return new Date(Date.UTC(+p.year,+p.month-1,1));}),[saving,setSaving]=useState('');
 const load=async()=>{try{const r=await api('/market-days');setHolidays(new Set((r.days||[]).filter(x=>x.isHoliday).map(x=>x.date)));}catch{}};
 useEffect(()=>{const t=setInterval(()=>setNow(new Date()),250);return()=>clearInterval(t);},[]);
 useEffect(()=>{load();window.addEventListener('record:market-days-refresh',load);return()=>window.removeEventListener('record:market-days-refresh',load);},[]);
 const p=parts(now),today=p.year+'-'+p.month+'-'+p.day,sec=+p.hour*3600+ +p.minute*60+ +p.second,weekend=[0,6].includes(wd(today)),holiday=holidays.has(today),open=!weekend&&!holiday&&sec>=OPEN&&sec<CLOSE;
 const next=useMemo(()=>{let t=Date.UTC(+p.year,+p.month-1,+p.day+1);for(let i=0;i<370;i++,t+=DAY){const k=new Date(t).toISOString().slice(0,10);if(![0,6].includes(wd(k))&&!holidays.has(k))return k;}return today;},[p.year,p.month,p.day,holidays]);
 const status=open?'NSE MARKET OPEN':weekend?'NSE MARKET CLOSED':holiday?'NSE MARKET HOLIDAY':sec<OPEN?'MARKET NOT OPEN YET':'NSE MARKET CLOSED';
 const remaining=open?clock(stamp(today,CLOSE)-now.getTime()):sec<OPEN&&!weekend&&!holiday?clock(stamp(today,OPEN)-now.getTime()):clock(stamp(next,OPEN)-now.getTime());
 const monthStart=Date.UTC(month.getUTCFullYear(),month.getUTCMonth(),1),offset=(new Date(monthStart).getUTCDay()+6)%7,count=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,0)).getUTCDate();
 const cells=Array.from({length:Math.ceil((offset+count)/7)*7},(_,i)=>{const d=i-offset+1;return d>0&&d<=count?keyAt(month.getUTCFullYear(),month.getUTCMonth(),d):null;});
 async function toggle(k){if(!k||[0,6].includes(wd(k)))return;const was=holidays.has(k);setSaving(k);try{await api('/market-days/'+k,{method:'PUT',body:JSON.stringify({isHoliday:!was,note:!was?'Manually marked holiday':''})});setHolidays(old=>{const n=new Set(old);was?n.delete(k):n.add(k);return n;});window.dispatchEvent(new Event('record:market-days-refresh'));}catch{}finally{setSaving('');}}
 return <section className={'dashboard-session-strip premium-session-strip '+(open?'open':'closed')+(calendar?' calendar-open':'')} aria-label="NSE market status">
 <div className="premium-session-flip">
 <div className={'premium-session-face premium-session-front '+(calendar?'is-hidden':'')}>
 <button type="button" className="premium-session-main premium-session-tap" onClick={()=>setCalendar(true)} aria-label="Open trading calendar"><span className="premium-session-art"><b>{+p.day}</b></span><span className="premium-session-copy"><b><i className="premium-session-dot"/>{status}</b><span>{p.weekday} · {+p.day} {new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',month:'short'}).format(now)}</span><small>{open?'Live trading session':weekend?'Weekend · No trading session':holiday?'Marked exchange holiday':'Market session status'}</small></span></button>
 <div className="premium-session-counts"><div><span><Clock3 size={15}/>{open?'MARKET CLOSES IN':sec<OPEN&&!weekend&&!holiday?'MARKET OPENS IN':'NEXT SESSION IN'}</span><b>{remaining}</b></div><div><span>INDIA STANDARD TIME</span><strong className="premium-session-live-clock">{p.hour}:{p.minute}:{p.second}</strong></div></div>
 </div>
 <div className={'premium-session-face premium-session-calendar '+(calendar?'is-visible':'')}>
 <header><button type="button" onClick={()=>setMonth(new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()-1,1)))} aria-label="Previous month"><ChevronLeft/></button><b>{new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'UTC'}).format(month)}</b><button type="button" onClick={()=>setMonth(new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,1)))} aria-label="Next month"><ChevronRight/></button><button className="calendar-close" type="button" onClick={()=>setCalendar(false)} aria-label="Close calendar"><RotateCcw size={16}/></button></header>
 <div className="premium-calendar-grid">{['MON','TUE','WED','THU','FRI','SAT','SUN'].map(x=><span className="calendar-weekday" key={x}>{x}</span>)}{cells.map((k,i)=>{if(!k)return <i key={'empty'+i}/>;const w=wd(k),we=w===0||w===6,ho=holidays.has(k);return <button key={k} type="button" disabled={we||saving===k} onClick={()=>toggle(k)} className={'calendar-day '+(we?'weekend':ho?'holiday':'working')+(k===today?' today':'')}>{+k.slice(-2)}{saving===k?'…':''}</button>;})}</div>
 <footer><span><i className="legend-weekend"/> Weekend</span><span><i className="legend-working"/> Trading day</span><span><i className="legend-holiday"/> Holiday · tap weekday to toggle</span></footer>
 </div></div></section>;
}
