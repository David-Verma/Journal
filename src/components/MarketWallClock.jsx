import React, { useEffect, useState } from 'react';
import './market-wall-clock.css';

function indiaClockParts(date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return { hour: Number(values.hour), minute: Number(values.minute), second: Number(values.second), text: `${values.hour}:${values.minute}:${values.second}` };
}

export default function MarketWallClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 100);
    return () => window.clearInterval(timer);
  }, []);

  const { hour, minute, second, text } = indiaClockParts(now);
  const smoothSeconds = second + now.getMilliseconds() / 1000;
  const hourAngle = (hour % 12) * 30 + minute * 0.5 + smoothSeconds / 120;
  const minuteAngle = minute * 6 + smoothSeconds * 0.1;
  const secondAngle = smoothSeconds * 6;

  return <div className="market-wall-clock" title="Indian Standard Time · NSE market session 09:15–15:30" aria-label={`India time ${text}. NSE market hours 09:15 to 15:30.`}>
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
    <span className="market-clock-copy"><b>{text}</b><small>IST · NSE 09:15–15:30</small></span>
  </div>;
}
