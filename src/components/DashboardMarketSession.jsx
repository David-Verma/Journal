import React,{useEffect,useMemo,useState} from 'react';
import {CalendarDays} from 'lucide-react';
import {ChevronLeft,ChevronRight,Clock3,X} from 'lucide-react';
import {api} from '../services/api.js';
import './dashboard-market-session.css';
import {isNseHoliday} from '../utils/nseMarketCalendar.js';

const OPEN=9*3600+15*60,CLOSE=15*3600+30*60,DAY=86400000;
const dateKey=(y,m,d)=>new Date(Date.UTC(y,m,d)).toISOString().slice(0,10);
const weekday=key=>{const [y,m,d]=key.split('-').map(Number);return new Date(Date.UTC(y,m-1,d)).getUTCDay();};
const indiaParts=now=>Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit',weekday:'long',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now).map(p=>[p.type,p.value]));
const indiaStamp=(key,seconds)=>{const [y,m,d]=key.split('-').map(Number);return Date.UTC(y,m-1,d,Math.floor(seconds/3600)-5,Math.floor(seconds%3600/60)-30,seconds%60);};
const countdown=ms=>{const n=Math.max(0,Math.floor(ms/1000));return [Math.floor(n/3600),Math.floor(n%3600/60),n%60].map(v=>String(v).padStart(2,'0')).join(':');};

export default function DashboardMarketSession({classic=false}){
 const [now,setNow]=useState(()=>new Date()),[holidays,setHolidays]=useState(new Set()),[showCalendar,setShowCalendar]=useState(false),[month,setMonth]=useState(()=>{const p=indiaParts(new Date());return new Date(Date.UTC(Number(p.year),Number(p.month)-1,1));}),[saving,setSaving]=useState('');
 const loadHolidays=async()=>{try{const r=await api('/market-days');setHolidays(new Set((r.days||[]).filter(x=>x.isHoliday&&isNseHoliday(x.date,r.days)).map(x=>x.date)));}catch{}};
 useEffect(()=>{const timer=setInterval(()=>setNow(new Date()),1000);return()=>clearInterval(timer);},[]);
 useEffect(()=>{loadHolidays();window.addEventListener('record:market-days-refresh',loadHolidays);return()=>window.removeEventListener('record:market-days-refresh',loadHolidays);},[]);
 const p=indiaParts(now),today=p.year+'-'+p.month+'-'+p.day,seconds=Number(p.hour)*3600+Number(p.minute)*60+Number(p.second),day=weekday(today),weekend=day===0||day===6,holiday=isNseHoliday(today,holidays),marketOpen=!weekend&&!holiday&&seconds>=OPEN&&seconds<CLOSE;
 const nextTrading=useMemo(()=>{let cursor=Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day)+1);for(let i=0;i<370;i++,cursor+=DAY){const key=new Date(cursor).toISOString().slice(0,10);if(![0,6].includes(weekday(key))&&!isNseHoliday(key,holidays))return key;}return today;},[p.year,p.month,p.day,holidays]);
 const status=marketOpen?'NSE MARKET OPEN':weekend?'NSE MARKET CLOSED':holiday?'NSE MARKET HOLIDAY':seconds<OPEN?'NSE MARKET NOT OPEN YET':'NSE MARKET CLOSED';
 const left=marketOpen?countdown(indiaStamp(today,CLOSE)-now.getTime()):seconds<OPEN&&!weekend&&!holiday?countdown(indiaStamp(today,OPEN)-now.getTime()):countdown(indiaStamp(nextTrading,OPEN)-now.getTime());
 const first=Date.UTC(month.getUTCFullYear(),month.getUTCMonth(),1),offset=(new Date(first).getUTCDay()+6)%7,total=new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,0)).getUTCDate();
 const days=Array.from({length:Math.ceil((offset+total)/7)*7},(_,i)=>{const n=i-offset+1;return n>0&&n<=total?dateKey(month.getUTCFullYear(),month.getUTCMonth(),n):null;});
 async function toggleHoliday(key){if(!key||[0,6].includes(weekday(key)))return;const was=holidays.has(key);setSaving(key);try{await api('/market-days/'+key,{method:'PUT',body:JSON.stringify({isHoliday:!was,note:!was?'Special trading holiday':''})});setHolidays(old=>{const next=new Set(old);was?next.delete(key):next.add(key);return next;});window.dispatchEvent(new Event('record:market-days-refresh'));}catch{}finally{setSaving('');}}
 const monthTitle=new Intl.DateTimeFormat('en-IN',{month:'long',year:'numeric',timeZone:'UTC'}).format(month);
 if(classic){
  const sessionKind=marketOpen?'open':holiday?'holiday':weekend?'weekend':'closed';
  const dateLabel=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(now);
  const countdownLabel=marketOpen?'MARKET CLOSES IN':seconds<OPEN&&!weekend&&!holiday?'MARKET OPENS IN':'NEXT TRADING SESSION IN';
  const detail=weekend?'Weekend · NSE closed':holiday?'Exchange holiday · NSE closed':marketOpen?'Live NSE trading session':seconds<OPEN?'Trading day · NSE opens at 09:15':'Trading session ended · NSE opens next session';
  return <section className={`dashboard-session-strip market-session-${sessionKind}`} aria-label="NSE market session">
   <div className="dashboard-session-main"><i className="dashboard-session-indicator"/><div className="dashboard-session-copy"><b>{status}</b><small><CalendarDays size={13}/>{dateLabel} · {detail}</small></div></div>
   <div className="dashboard-session-counts"><div><span>{countdownLabel}</span><b>{left}</b></div><div><span>LIVE IST CLOCK</span><b>{p.hour}:{p.minute}:{p.second}</b></div></div>
  </section>;
 }
 return <section className={`dashboard-session-strip premium-session-strip ${marketOpen?'open':'closed'}`} aria-label="NSE market session">
  <div className={`premium-session-flip ${showCalendar?'show-calendar':''}`}>
   <div className="premium-session-face premium-session-front">
    <button type="button" className="premium-session-tap" onClick={()=>setShowCalendar(true)} aria-label="Open trading calendar">
     <span className="premium-session-date"><b>{Number(p.day)}</b><small>{p.weekday.slice(0,3).toUpperCase()}</small></span>
     <span className="premium-session-copy"><b><i className={`premium-session-dot ${marketOpen?'is-open':''}`}/>{status}</b><span>{p.weekday}, {Number(p.day)} {new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',month:'long'}).format(now)}</span><small>{weekend?'Weekend':holiday?'Exchange holiday':marketOpen?'Live trading session':'NSE trading session'}</small></span>
     <span className="premium-session-open-calendar">VIEW CALENDAR <ChevronRight size={14}/></span>
    </button>
    <div className="premium-session-counts"><div><span><Clock3 size={14}/>{marketOpen?'MARKET CLOSES IN':seconds<OPEN&&!weekend&&!holiday?'MARKET OPENS IN':'NEXT TRADING SESSION IN'}</span><b>{left}</b></div><div><span>LIVE IST CLOCK</span><strong>{p.hour}:{p.minute}:{p.second}</strong></div></div>
   </div>
   <div className="premium-session-face premium-session-back">
    <header><button type="button" onClick={()=>setMonth(new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()-1,1)))} aria-label="Previous month"><ChevronLeft size={17}/></button><b>{monthTitle}</b><button type="button" onClick={()=>setMonth(new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,1)))} aria-label="Next month"><ChevronRight size={17}/></button><button type="button" className="premium-calendar-close" onClick={()=>setShowCalendar(false)} aria-label="Close calendar"><X size={16}/></button></header>
    <div className="premium-calendar-grid">{['MON','TUE','WED','THU','FRI','SAT','SUN'].map(x=><span className="calendar-weekday" key={x}>{x}</span>)}{days.map((key,i)=>{if(!key)return <i key={'empty-'+i}/>;const wd=weekday(key),isWeekend=wd===0||wd===6,isHoliday=isNseHoliday(key,holidays);return <button key={key} type="button" disabled={isWeekend||saving===key} onClick={()=>toggleHoliday(key)} className={`calendar-day ${isWeekend?'weekend':isHoliday?'holiday':'trading'} ${key===today?'today':''}`} title={isWeekend?'Weekend':isHoliday?'Tap to remove holiday':'Tap weekday to mark as holiday'}>{Number(key.slice(-2))}</button>;})}</div>
    <footer><span><i className="legend-trading"/> Trading day</span><span><i className="legend-holiday"/> Weekend / holiday</span><small>Tap any weekday to mark or unmark a holiday.</small></footer>
   </div>
  </div>
 </section>;
}
