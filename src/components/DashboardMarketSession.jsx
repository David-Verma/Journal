import React,{useEffect,useMemo,useState} from 'react';
import {CalendarDays,Clock3} from 'lucide-react';
import {api} from '../services/api.js';

const OPEN=9*3600+15*60;
const CLOSE=15*3600+30*60;
const DAY=86400000;

function parts(now){
 return Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit',weekday:'long',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));
}
function isWeekday(key){
 const [y,m,d]=key.split('-').map(Number);
 const day=new Date(Date.UTC(y,m-1,d)).getUTCDay();
 return day>0&&day<6;
}
function indiaTimestamp(key,seconds){
 const [y,m,d]=key.split('-').map(Number);
 return Date.UTC(y,m-1,d,Math.floor(seconds/3600)-5,Math.floor(seconds%3600/60)-30,seconds%60);
}
function countdown(ms){
 const total=Math.max(0,Math.floor(ms/1000));
 return [Math.floor(total/3600),Math.floor(total%3600/60),total%60].map(n=>String(n).padStart(2,'0')).join(':');
}
function dateLabel(key){
 const [y,m,d]=key.split('-').map(Number);
 return new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',weekday:'long',day:'numeric',month:'long'}).format(new Date(Date.UTC(y,m-1,d,12)));
}
function nextSession(key,holidays){
 const [y,m,d]=key.split('-').map(Number);
 let cursor=Date.UTC(y,m-1,d)+DAY;
 for(let i=0;i<370;i++,cursor+=DAY){
  const candidate=new Date(cursor).toISOString().slice(0,10);
  if(isWeekday(candidate)&&!holidays.has(candidate))return candidate;
 }
 return key;
}

export default function DashboardMarketSession(){
 const [now,setNow]=useState(()=>new Date());
 const [holidays,setHolidays]=useState(new Set());
 useEffect(()=>{
  const id=setInterval(()=>setNow(new Date()),1000);
  return()=>clearInterval(id);
 },[]);
 useEffect(()=>{
  let active=true;
  const load=async()=>{
   try{
    const result=await api('/market-days');
    if(active)setHolidays(new Set((result.days||[]).filter(day=>day.isHoliday).map(day=>day.date)));
   }catch{/* Weekends still work when exchange holiday data is unavailable. */}
  };
  load();
  const id=setInterval(load,300000);
  window.addEventListener('record:market-days-refresh',load);
  return()=>{
   active=false;
   clearInterval(id);
   window.removeEventListener('record:market-days-refresh',load);
  };
 },[]);

 const session=useMemo(()=>{
  const p=parts(now);
  const key=p.year+'-'+p.month+'-'+p.day;
  const seconds=Number(p.hour)*3600+Number(p.minute)*60+Number(p.second);
  const weekend=!isWeekday(key);
  const exchangeHoliday=holidays.has(key);
  const todayLabel=dateLabel(key);

  if(!weekend&&!exchangeHoliday&&seconds>=OPEN&&seconds<CLOSE){
   return {
    kind:'open',
    title:'NSE MARKET OPEN',
    date:todayLabel,
    subtitle:'Live trading session',
    primaryLabel:'MARKET CLOSES IN',
    primary:countdown(indiaTimestamp(key,CLOSE)-now.getTime()),
    secondaryLabel:'TRADING HOURS',
    secondary:'09:15 — 15:30 IST'
   };
  }

  if(!weekend&&!exchangeHoliday&&seconds<OPEN){
   return {
    kind:'preopen',
    title:'TRADING DAY',
    date:todayLabel,
    subtitle:'Market has not opened yet',
    primaryLabel:'MARKET OPENS IN',
    primary:countdown(indiaTimestamp(key,OPEN)-now.getTime()),
    secondaryLabel:'MARKET CLOSES AT',
    secondary:'15:30 IST'
   };
  }

  const next=nextSession(key,holidays);
  const nextDate=dateLabel(next);
  const dayName=p.weekday.toUpperCase();
  const title=weekend?dayName+' · MARKET CLOSED':'NSE MARKET HOLIDAY';
  const subtitle=weekend?'Weekend · Next trading session '+nextDate:'Exchange holiday · Next trading session '+nextDate;

  return {
   kind:weekend?'weekend':'holiday',
   title,
   date:todayLabel,
   subtitle,
   primaryLabel:'NEXT TRADING SESSION IN',
   primary:countdown(indiaTimestamp(next,OPEN)-now.getTime()),
   secondaryLabel:'MARKET OPENS AT',
   secondary:'09:15 IST'
  };
 },[now,holidays]);

 return (
  <section className={`dashboard-session-strip premium-session-strip ${session.kind}`} aria-label={session.title+' '+session.subtitle}>
   <div className="premium-session-main"><span className="premium-session-art" aria-hidden="true"><CalendarDays size={33}/><i>×</i></span><div className="premium-session-copy"><b><i className="premium-session-dot"/>{session.title}</b><span>{session.date} · {session.kind==='weekend'?'Weekend':session.kind==='holiday'?'Exchange holiday':'Trading session'}</span><small>Next trading session: {session.subtitle.replace(/^.*Next trading session /,'')}</small></div></div>
   <div className="premium-session-counts"><div><span><Clock3 size={15}/>{session.primaryLabel}</span><b>{session.primary}</b></div><div><span>☼ &nbsp;{session.secondaryLabel}</span><strong>{session.secondary}</strong></div></div>
  </section>
 );
}
