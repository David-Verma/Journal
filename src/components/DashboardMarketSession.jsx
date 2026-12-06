import React,{useEffect,useMemo,useState} from 'react';
import {CalendarDays,Clock3} from 'lucide-react';
import {api} from '../services/api.js';
const OPEN=33300,CLOSE=55800,DAY=86400000;
function parts(now){return Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));}
function weekday(key){const [y,m,d]=key.split('-').map(Number);const w=new Date(Date.UTC(y,m-1,d)).getUTCDay();return w>0&&w<6;}
function stamp(key,sec){const [y,m,d]=key.split('-').map(Number);return Date.UTC(y,m-1,d,Math.floor(sec/3600)-5,Math.floor(sec%3600/60)-30,sec%60);}
function fmt(ms){let n=Math.max(0,Math.floor(ms/1000));return [Math.floor(n/3600),Math.floor(n%3600/60),n%60].map(x=>String(x).padStart(2,'0')).join(':');}
function label(key){const [y,m,d]=key.split('-').map(Number);return new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',weekday:'short',day:'numeric',month:'short'}).format(new Date(Date.UTC(y,m-1,d,12)));}
export default function DashboardMarketSession(){
 const [now,setNow]=useState(()=>new Date()),[holidays,setHolidays]=useState(new Set());
 useEffect(()=>{const id=setInterval(()=>setNow(new Date()),1000);return()=>clearInterval(id);},[]);
 useEffect(()=>{let live=true;const load=async()=>{try{const r=await api('/market-days');if(live)setHolidays(new Set((r.days||[]).filter(x=>x.isHoliday).map(x=>x.date)));}catch{}};load();const id=setInterval(load,300000);window.addEventListener('record:market-days-refresh',load);return()=>{live=false;clearInterval(id);window.removeEventListener('record:market-days-refresh',load);};},[]);
 const v=useMemo(()=>{const p=parts(now),key=p.year+'-'+p.month+'-'+p.day,sec=+p.hour*3600 + +p.minute*60 + +p.second,holiday=holidays.has(key),day=weekday(key);
  if(day&&!holiday&&sec>=OPEN&&sec<CLOSE)return {kind:'open',title:'NSE MARKET OPEN',detail:'Trading session is live',open:'Opened · 09:15 IST',close:fmt(stamp(key,CLOSE)-now.getTime()),closeLabel:'MARKET CLOSES IN'};
  if(day&&!holiday&&sec<OPEN)return {kind:'trading',title:'TRADING DAY',detail:label(key),open:fmt(stamp(key,OPEN)-now.getTime()),close:'15:30 IST',closeLabel:'MARKET CLOSES AT'};
  let target=key;const [y,m,d]=key.split('-').map(Number);let t=Date.UTC(y,m-1,d)+(day&&!holiday&&sec>=CLOSE?DAY:DAY);
  for(let i=0;i<370;i++,t+=DAY){const k=new Date(t).toISOString().slice(0,10);if(weekday(k)&&!holidays.has(k)){target=k;break;}}
  return {kind:holiday?'holiday':'weekend',title:holiday?'NSE MARKET HOLIDAY':'WEEKEND · MARKET CLOSED',detail:(holiday?'Exchange holiday · ':'Next trading session · ')+label(target),open:fmt(stamp(target,OPEN)-now.getTime()),close:'09:15 IST',closeLabel:'NEXT SESSION STARTS AT'};
 },[now,holidays]);
 const dateText=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(now);
 return <section className={'dashboard-session-strip market-session-'+v.kind} aria-label={v.title+' '+v.detail}><div className="dashboard-session-main"><i className="dashboard-session-indicator"/><div className="dashboard-session-copy"><b>{v.title}</b><small><CalendarDays size={13}/>{dateText} · {v.detail}</small></div></div><div className="dashboard-session-counts"><div><span><Clock3 size={13}/>{v.kind==='open'?'TRADING SESSION':v.kind==='trading'?'MARKET OPENS IN':'MARKET OPENS IN'}</span><b>{v.open}</b></div><div><span><Clock3 size={13}/>{v.kind==='open'?'MARKET CLOSES IN':v.closeLabel}</span><b>{v.close}</b></div></div></section>;
}