import React, { useEffect, useState } from 'react';
import { api } from '../services/api.js';
import './market-wall-clock.css';
import { isNseHoliday } from '../utils/nseMarketCalendar.js';

function indiaClockParts(date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date);
  const calendar = Object.fromEntries(dateParts.map(part => [part.type, part.value]));
  return {
    hour: Number(values.hour), minute: Number(values.minute), second: Number(values.second),
    text: `${values.hour}:${values.minute}:${values.second}`,
    date: `${calendar.year}-${calendar.month}-${calendar.day}`
  };
}

const isTradingWeekday = date => {
  const [year, month, day] = date.split('-').map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday > 0 && weekday < 6;
};

function countdownLabel(seconds) {
  const remaining = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(remaining / 3600);
  const minutes = Math.floor((remaining % 3600) / 60);
  const secs = remaining % 60;
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m ${secs}s`;
}

function marketStatus(now, holidays) {
  const { hour, minute, second, date } = indiaClockParts(now);
  const secondsToday = hour * 3600 + minute * 60 + second;
  const openAt = 9 * 3600 + 15 * 60;
  const closeAt = 15 * 3600 + 30 * 60;
  if (isNseHoliday(date, holidays)) return 'Today is a market holiday';
  if (isTradingWeekday(date) && secondsToday >= openAt && secondsToday < closeAt) {
    return `Market closes in ${countdownLabel(closeAt - secondsToday)}`;
  }

  const [year, month, day] = date.split('-').map(Number);
  const todayUtc = Date.UTC(year, month - 1, day);
  let nextOpen = null;
  for (let offset = 0; offset < 370; offset += 1) {
    const candidate = new Date(todayUtc + offset * 86400000).toISOString().slice(0, 10);
    if (!isTradingWeekday(candidate) || isNseHoliday(candidate, holidays)) continue;
    if (offset === 0 && secondsToday >= openAt) continue;
    const [candidateYear, candidateMonth, candidateDay] = candidate.split('-').map(Number);
    nextOpen = Date.UTC(candidateYear, candidateMonth - 1, candidateDay, 3, 45, 0);
    break;
  }
  return nextOpen ? `Market opens in ${countdownLabel((nextOpen - now.getTime()) / 1000)}` : 'NSE market hours · 09:15–15:30 IST';
}

export default function MarketWallClock() {
  const [now, setNow] = useState(() => new Date());
  const [holidays, setHolidays] = useState(() => []);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 100);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    let active = true;
    const loadHolidays = async () => {
      try {
        const result = await api('/market-days');
        if (active) setHolidays((result.days || []).filter(day => day.isHoliday));
      } catch { /* Weekend and session countdowns still work without holiday data. */ }
    };
    loadHolidays();
    const refreshTimer = window.setInterval(loadHolidays, 5 * 60 * 1000);
    window.addEventListener('record:market-days-refresh', loadHolidays);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
      window.removeEventListener('record:market-days-refresh', loadHolidays);
    };
  }, []);

  const { hour, minute, second, text } = indiaClockParts(now);
  const status = marketStatus(now, holidays);
  const smoothSeconds = second + now.getMilliseconds() / 1000;
  const hourAngle = (hour % 12) * 30 + minute * 0.5 + smoothSeconds / 120;
  const minuteAngle = minute * 6 + smoothSeconds * 0.1;
  const secondAngle = smoothSeconds * 6;

  return <div className="market-wall-clock" title={`Indian Standard Time · ${status}`} aria-label={`India time ${text}. ${status}.`}>
    <svg className="market-wall-clock-face" viewBox="0 0 100 100" role="img" aria-hidden="true">
      <circle cx="50" cy="50" r="47" className="market-clock-rim"/>
      <circle cx="50" cy="50" r="42" className="market-clock-inner"/>
      {Array.from({ length: 60 }, (_, index) => <line key={index} x1="50" y1={index % 5 === 0 ? 10 : 7} x2="50" y2={index % 5 === 0 ? 16 : 10} transform={`rotate(${index * 6} 50 50)`} className={index % 5 === 0 ? 'market-clock-major-tick' : 'market-clock-minor-tick'}/>)}
      {[['12', 50, 25], ['3', 75, 53], ['6', 50, 79], ['9', 25, 53]].map(([label, x, y]) => <text key={label} x={x} y={y} className="market-clock-number">{label}</text>)}
      <line x1="50" y1="54" x2="50" y2="31" transform={`rotate(${hourAngle} 50 50)`} className="market-clock-hour-hand"/>
      <line x1="50" y1="56" x2="50" y2="19" transform={`rotate(${minuteAngle} 50 50)`} className="market-clock-minute-hand"/>
      <line x1="50" y1="62" x2="50" y2="14" transform={`rotate(${secondAngle} 50 50)`} className="market-clock-second-hand"/>
      <circle cx="50" cy="50" r="3.2" className="market-clock-pin"/>
    </svg>
    <span className="market-clock-copy"><b>{text}</b><small>IST · {status}</small></span>
  </div>;
}

export function WorkspaceMarketStatus() {
  const [now, setNow] = useState(() => new Date());
  const [holidays, setHolidays] = useState(() => new Set());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 100);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    let active = true;
    const loadHolidays = async () => {
      try {
        const result = await api('/market-days');
        if (active) setHolidays(new Set((result.days || []).filter(day => day.isHoliday).map(day => day.date)));
      } catch { /* Weekday and session checks still provide a live status. */ }
    };
    loadHolidays();
    const refreshTimer = window.setInterval(loadHolidays, 5 * 60 * 1000);
    window.addEventListener('record:market-days-refresh', loadHolidays);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
      window.removeEventListener('record:market-days-refresh', loadHolidays);
    };
  }, []);
  const { date } = indiaClockParts(now);
  const label = marketStatus(now, holidays);
  const isOpen = label.startsWith('Market closes in');
  const isHoliday = label.startsWith('Today is a market holiday');
  const state = isOpen ? 'open' : isHoliday ? 'holiday' : 'closed';
  return <div className={`workspace-market-status ${state}`} aria-label={`NSE ${isOpen ? 'market open' : isHoliday ? 'market holiday' : 'market closed'}. ${label}`} title={`${date} · ${label}`}>
    <span className="market-gate-scene" aria-hidden="true">
      <span className="market-gate-door left"/><span className="market-gate-door right"/>
      <span className="market-gate-lock"><i/></span>
      <span className="market-gate-candles"><i/><i/><i/><i/></span>
    </span>
    <span>{isOpen ? 'NSE Market Open' : isHoliday ? 'NSE Holiday' : 'NSE Market Closed'}</span>
  </div>;
}
