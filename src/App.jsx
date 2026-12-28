import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutDashboard, ListPlus, CandlestickChart, History, CalendarDays, CalendarOff, ChartNoAxesCombined, BookOpen, Settings, Search, Plus, Download, Upload, Moon, Sun, Menu, X, ChevronDown, ChevronLeft, ChevronRight, Trash2, Pencil, Eye, TrendingUp, TrendingDown, Wallet, Target, ShieldCheck, CircleHelp, LogOut, FileSpreadsheet, Filter, Check, AlertTriangle, Bot, Send, LockKeyhole, ArrowUpRight, Clock3, Activity, Camera, KeyRound, Save, RefreshCw, Bookmark, Briefcase, Gavel, Bell, MoreHorizontal, Crown, Home, ArrowLeftRight } from 'lucide-react';
import { api } from './services/api.js';
import { validNseHolidayEntries } from './utils/nseMarketCalendar.js';
import { hideNativeSplash, isNativeAndroidApp, syncNativeStatusBar, RecordAppUpdater } from './native/androidShell.js';
import Modal from './components/Modal.jsx';
const StockAutocomplete = React.lazy(() => import('./components/StockAutocomplete.jsx'));
const InvestmentQuantityInput = React.lazy(() => import('./components/InvestmentQuantityInput.jsx'));
const AutomationSettings = React.lazy(() => import('./features/settings/AutomationSettings.jsx'));
import MobileDeviceLock, { MobileDeviceLockSettings } from './features/settings/MobileDeviceLock.jsx';
import { usePwa } from './pwa/usePwa.js';
import { notifyRecord } from './pwa/register.js';
const OutcomeEntryForm = React.lazy(() => import('./features/watchlist/components/OutcomeEntryForm.jsx'));
const TradeModal = React.lazy(() => import('./features/trading/TradeModal.jsx'));
const FyersMarketDataSettings = React.lazy(() => import('./features/settings/FyersMarketDataSettings.jsx'));
import useLiveQuotes, { refreshQuoteGroupsNow } from './hooks/useLiveQuotes.js';
import LivePrice from './components/LivePrice.jsx';
import MarketWallClock, { WorkspaceMarketStatus } from './components/MarketWallClock.jsx';
import DashboardMarketSession from './components/DashboardMarketSession.jsx';
import DashboardMarketData from './components/DashboardMarketData.jsx';
import { DashboardOverview } from './components/DashboardOverview.jsx';
import { fetchFyersQuote } from './services/fyers.js';
import { grossPnl, indiaDate, indiaTime, money, nextTradingDate as nextMarketDate, pnl } from './utils/trading.js';
import { calculateDailyPerformance, calculateRecordedStockPnl, calculateSheetAverageExitPrice, calculateSheetRealizedPnl, shiftCalendarMonth, summarizeMonth, summarizeWeek, weekStartForDate } from './utils/calendarPerformance.js';
import './styles/colorful-workspace.css';
import './styles/native-premium-dashboard.css';
import './styles/native-dashboard-reference.css';
import './styles/fyers-refresh-indicator.css';

const WatchlistDashboard = React.lazy(() => import('./features/watchlist/WatchlistDashboard.jsx'));
const WeeklyTradePage = React.lazy(() => import('./features/weekly/WeeklyTradePage.jsx'));
const SheetsPage = React.lazy(() => import('./features/sheets/SheetsPage.jsx'));
const StockLibraryPage = React.lazy(() => import('./features/watchlist/StockLibraryPage.jsx'));
const LiveMarketPage = React.lazy(() => import('./features/market/LiveMarketPage.jsx'));
const OptionsPage = React.lazy(() => import('./features/options/OptionsPage.jsx'));
const MarketChartModal = React.lazy(() => import('./features/market/MarketChartModal.jsx'));

const today = () => indiaDate();
const displayIndiaDate = value => new Intl.DateTimeFormat('en-IN', { timeZone:'Asia/Kolkata', weekday:'long', day:'numeric', month:'long', year:'numeric' }).format(new Date(`${value}T12:00:00+05:30`));
const firstName = name => { const value=String(name||'Trader').trim().split(/\s+/)[0]; return value ? value[0].toUpperCase()+value.slice(1) : 'Trader'; };
const durationMinutesBetween = (entryTime, exitTime) => {
 const minutesFor = value => { const match=/^(\d{2}):(\d{2})$/.exec(String(value||'')); return match&&Number(match[2])<60 ? Number(match[1])*60+Number(match[2]) : null; };
 const entry=minutesFor(entryTime), exit=minutesFor(exitTime);
 if(entry===null||exit===null)return null;
 let minutes=exit-entry;
 if(minutes<0)minutes+=24*60;
 return minutes || null;
};
const durationLabel = minutes => {
 if(!minutes)return '';
 const hours=Math.floor(minutes/60), remainder=minutes%60;
 return [hours?`${hours}h`:null,remainder?`${remainder}m`:null].filter(Boolean).join(' ');
};
const openDurationLabel = (entryTime, exitTime) => durationLabel(durationMinutesBetween(entryTime, exitTime));
const id = () => crypto.randomUUID ? crypto.randomUUID() : String(Date.now()+Math.random());
const seed = {
  watchlists: [], trades: [], weeklyTrades: [], lotOverrides: {}, settings:{ theme:'dark', interfaceMode:'mobile' }, strategies: ['Breakout','Pullback','Reversal','Support / Resistance','Other'],
  profile: {name:'Trader', email:'local@record.app'}
};
function performanceRows(trades = [], stocks = [], sheets = [], options = [], weeklyTrades = []) {
  const rows = [];
  const closedTrades = trades.filter(trade => trade.status === 'Closed');
  for (const trade of closedTrades) {
     if (trade.recordedOutcome === 'No Trade') { rows.push({ date: trade.exitDate || trade.date, entryDate: trade.date, exitDate: trade.exitDate, symbol: trade.symbol, name: trade.stockName || trade.symbol, source: 'Stock', sourceGroup: 'Trades', pnl: 0, gross: 0, charges: 0, outcome: 'No Trade', entry: trade.entry, exit: trade.exit, quantity: trade.quantity, direction: directionLabel(trade) }); continue; }
    const hasPrices = Number(trade.entry) > 0 && Number(trade.exit) > 0 && Number(trade.quantity) > 0;
    const value = hasPrices ? pnl(trade) : null;
     rows.push({ date: trade.exitDate || trade.date, entryDate: trade.date, exitDate: trade.exitDate, symbol: trade.symbol, name: trade.stockName || trade.symbol, source: 'Stock', sourceGroup: 'Trades', pnl: value, gross: hasPrices ? grossPnl(trade) : null, charges: Number(trade.charges) || 0, outcome: value === null ? (trade.recordedOutcome || 'Unpriced') : value > 0 ? 'Win' : value < 0 ? 'Loss' : 'Neutral', entry: trade.entry, exit: trade.exit, quantity: trade.quantity, direction: directionLabel(trade) });
  }
  for (const stock of stocks) {
    const fills = Array.isArray(stock.actualExitFills) ? stock.actualExitFills : [];
    if ((!['Win', 'Loss', 'No Trade'].includes(stock.outcome) && !fills.length) || closedTrades.some(trade => planMatchesTrade(stock, trade))) continue;
    const value = stock.outcome === 'No Trade' ? 0 : calculateRecordedStockPnl(stock);
     const charges = Number(stock.actualCharges) || 0;
     rows.push({ date: fills.at(-1)?.date || stock.exitDate || stock.date || stock.tradingDate, entryDate: stock.date || stock.tradingDate, exitDate: stock.exitDate, symbol: stock.symbol, name: stock.stockName || stock.symbol, source: 'Stock', sourceGroup: 'Watchlist', pnl: value, gross: value === null ? null : value + charges, charges, outcome: stock.outcome === 'No Trade' ? 'No Trade' : value === null ? stock.outcome : value > 0 ? 'Win' : value < 0 ? 'Loss' : 'Neutral', entry: stock.actualEntry || stock.entry, exit: stock.actualAverageExitPrice || stock.actualExit || stock.exit, quantity: stock.actualQuantity || stock.quantity, direction: stock.position || stock.direction });
  }
  for (const entry of sheets) {
    const fills = Array.isArray(entry.exitFills) ? entry.exitFills : [];
    if (entry.result === 'Pending' && !fills.length) continue;
    if (entry.result === 'No Trade') {
       rows.push({ date: entry.exitDate || entry.date, entryDate: entry.date, exitDate: entry.exitDate, symbol: entry.symbol, name: entry.stockName || entry.symbol, source: 'Sheets', pnl: 0, gross: 0, charges: 0, outcome: 'No Trade', entry: entry.entry, exit: entry.exit, quantity: entry.quantity });
      continue;
    }
    const fillQuantity = fills.reduce((sum, fill) => sum + Number(fill.quantity || 0), 0);
    const quantity = fills.length ? fillQuantity : Number(entry.quantity);
    const value = calculateSheetRealizedPnl(entry);
    const exit = calculateSheetAverageExitPrice(entry) || fills.at(-1)?.price || entry.averageExitPrice || entry.exitPrice || (entry.result === 'TP Hit' ? entry.tp : entry.result === 'SL Hit' ? entry.sl : null);
    if (value !== null) rows.push({ date: fills.at(-1)?.date || entry.exitDate || entry.date, entryDate: entry.date, exitDate: entry.exitDate, symbol: entry.symbol, name: entry.stockName || entry.symbol, source: 'Sheets', pnl: value, gross: value, charges: 0, outcome: value > 0 ? 'Win' : value < 0 ? 'Loss' : 'Neutral', entry: entry.entry, exit, quantity });
  }
  for (const entry of weeklyTrades) {
    if (entry.result === 'Pending' || !Number.isFinite(Number(entry.realizedPnl))) continue;
    const value = Number(entry.realizedPnl);
    rows.push({ date: entry.resultDate || entry.exitDate || entry.date, entryDate: entry.date, exitDate: entry.resultDate || entry.exitDate, symbol: entry.symbol, name: entry.name || entry.symbol, source: 'Weekly', pnl: value, gross: value, charges: 0, outcome: value > 0 ? 'Win' : value < 0 ? 'Loss' : 'Neutral', entry: entry.entry, exit: entry.exitPrice, quantity: entry.quantity });
  }
  for (const entry of options) {
    if (entry.result === 'Pending') continue;
    if (entry.result === 'No Trade') {
       rows.push({ date: entry.exitDate || entry.date, entryDate: entry.date, exitDate: entry.exitDate, symbol: entry.symbol, name: entry.stockName || entry.symbol, source: 'Options', pnl: 0, gross: 0, charges: 0, outcome: 'No Trade', entry: entry.entry, exit: entry.exit, quantity: entry.quantity, contract: `${entry.strike} ${entry.optionType}`, action: entry.action });
      continue;
    }
    const exit = Number(entry.exit) || (entry.result === 'TP Hit' ? Number(entry.target) : entry.result === 'SL Hit' ? Number(entry.stopLoss) : 0);
    const quantity = Number(entry.quantity) || Number(entry.lots) * Number(entry.lotSize);
    if (!(exit > 0 && Number(entry.entry) > 0 && quantity > 0)) continue;
    const gross = (entry.action === 'Sell' ? Number(entry.entry) - exit : exit - Number(entry.entry)) * quantity;
    const chargesSynced = entry.chargesSynced === true;
    const charges = chargesSynced ? Number(entry.charges) || 0 : null;
    const value = chargesSynced ? gross - charges : null;
     rows.push({ date: entry.exitDate || entry.date, entryDate: entry.date, exitDate: entry.exitDate, symbol: entry.symbol, name: entry.stockName || entry.symbol, source: 'Options', pnl: value, gross, charges, outcome: value === null ? 'Charges not synced' : value > 0 ? 'Win' : value < 0 ? 'Loss' : 'Neutral', entry: entry.entry, exit, quantity, contract: `${entry.strike} ${entry.optionType}`, action: entry.action });
  }
  return rows.filter(row => row.date);
}
function planMatchesTrade(stock, trade) {
  if (stock._id && trade.watchlistItemId && String(stock._id) === String(trade.watchlistItemId)) return true;
  if (String(stock.symbol || '').toUpperCase() !== String(trade.symbol || '').toUpperCase()) return false;
  if (stock.watchlistId && trade.watchlistId && String(stock.watchlistId) !== String(trade.watchlistId)) return false;
  const date = stock.date || stock.tradingDate;
  return !date || trade.date === date || trade.exitDate === date;
}
const keyDate = date => new Date(`${date}T12:00:00.000Z`);
const dateKey = date => date.toISOString().slice(0, 10);
function periodRange(period, anchor) {
  const current = keyDate(anchor);
  if (period === 'month') {
    const start = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), 1, 12));
    const end = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 0, 12));
    return { start: dateKey(start), end: dateKey(end) };
  }
  const start = new Date(current);
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);
  return { start: dateKey(start), end: dateKey(end) };
}
function shiftPeriod(period, anchor, amount) {
  const next = keyDate(anchor);
  if (period === 'year') {
    next.setUTCFullYear(next.getUTCFullYear() + amount);
    return dateKey(next);
  }
  if (period === 'month') {
    const day = next.getUTCDate();
    next.setUTCDate(1);
    next.setUTCMonth(next.getUTCMonth() + amount);
    const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
    next.setUTCDate(Math.min(day, lastDay));
  } else next.setUTCDate(next.getUTCDate() + amount * 7);
  return dateKey(next);
}
function rangePerformance(rows, { start, end }) {
  const selected = rows.filter(row => row.date >= start && row.date <= end);
  const wins = selected.filter(row => row.outcome === 'Win').length;
  const losses = selected.filter(row => row.outcome === 'Loss').length;
  const neutral = selected.filter(row => row.outcome === 'Neutral').length;
  const noTrades = selected.filter(row => row.outcome === 'No Trade').length;
  const priced = selected.filter(row => Number.isFinite(row.pnl) && row.outcome !== 'No Trade');
  const net = priced.reduce((sum, row) => sum + row.pnl, 0);
  const daily = new Map();
  for (const row of priced) daily.set(row.date, (daily.get(row.date) || 0) + row.pnl);
  const days = [...daily.entries()].map(([date, value]) => ({ date, pnl: value })).sort((a, b) => b.pnl - a.pnl);
  const byStock = new Map();
  for (const row of priced) byStock.set(row.symbol, (byStock.get(row.symbol) || 0) + row.pnl);
  const stocks = [...byStock.entries()].map(([symbol, value]) => ({ symbol, pnl: value })).sort((a, b) => b.pnl - a.pnl);
  const totalTrades = wins + losses + neutral;
  return { totalTrades, wins, losses, neutral, noTrades, net, pricedCount: priced.length, winRate: totalTrades ? wins / totalTrades * 100 : 0, bestDay: days[0] || null, worstDay: days.at(-1) || null, bestStock: stocks[0] || null, worstStock: stocks.at(-1) || null, averageDay: days.length ? net / days.length : 0, sources: ['Stock', 'Sheet', 'Option', 'Weekly'].map(source => ({ source, net: priced.filter(row => source==='Stock' ? row.source==='Stock' : source==='Weekly' ? row.source==='Weekly' : row.source===`${source}s`).reduce((sum, row) => sum + row.pnl, 0), count: selected.filter(row => source==='Stock' ? row.source==='Stock' : source==='Weekly' ? row.source==='Weekly' : row.source===`${source}s`).length })) };
}
function load(){ try { const data=JSON.parse(localStorage.getItem('record-data')||'{}');const legacyTheme=localStorage.getItem('record-theme');const legacyMode=localStorage.getItem('record-interface-mode');const savedTheme=data.settings?.theme;const savedMode=data.settings?.interfaceMode;return {...seed,...data,settings:{...seed.settings,...(data.settings||{}),theme:['dark','light','black'].includes(savedTheme)?savedTheme:(['dark','light','black'].includes(legacyTheme)?legacyTheme:seed.settings.theme),interfaceMode:['mobile','laptop'].includes(savedMode)?savedMode:(legacyMode==='laptop'?'laptop':'mobile')}}; } catch { return seed; } }
function mergeRemoteWorkspace(data,profile){const localSettings=load().settings;const remoteSettings=data?.settings||{};return {...seed,...data,settings:{...localSettings,...remoteSettings,theme:['dark','light','black'].includes(remoteSettings.theme)?remoteSettings.theme:localSettings.theme,interfaceMode:['mobile','laptop'].includes(remoteSettings.interfaceMode)?remoteSettings.interfaceMode:localSettings.interfaceMode},lotOverrides:data?.lotOverrides||{},profile:{...data?.profile,...profile}};}
function loadCachedUser(){ try { return JSON.parse(localStorage.getItem('record-user')||'null'); } catch { return null; } }
function readRecordNotifications(){try{return JSON.parse(localStorage.getItem('record-notifications')||'[]')}catch{return []}}
function saveRecordNotification(item){const rows=readRecordNotifications();if(rows.some(x=>x.id===item.id))return rows;const next=[item,...rows].slice(0,200);try{localStorage.setItem('record-notifications',JSON.stringify(next))}catch{}return next;}
async function withTimeout(promise,milliseconds,message){let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(message)),milliseconds);})]);}finally{clearTimeout(timer);}}
async function fetchAndroidUpdateManifest(){
 const urls=[`${window.location.origin}/android-update.json?ts=${Date.now()}`,`https://raw.githubusercontent.com/David-Verma/Journal/main/android-update.json?ts=${Date.now()}`];
 let lastError;
 for(const url of urls){
  const controller=new AbortController();
  try{
   const response=await withTimeout(fetch(url,{cache:'no-store',signal:controller.signal}),8000,'The update server took too long to respond. Try again.');
   if(!response.ok)throw new Error('The update server returned an error.');
   return await withTimeout(response.json(),4000,'The update information could not be read.');
  }catch(error){lastError=error;}finally{controller.abort();}
 }
 throw lastError||new Error('Could not reach the RECORD update server. Please try again.');
}
const navGroups = [
  ['WORKSPACE', [['Dashboard',LayoutDashboard],['Notifications',Bell],['Watchlists',ListPlus],['Weekly Trade',TrendingUp],['Sheets',FileSpreadsheet],['Options',Target],['Live Market',Activity]]],
  ['TRADING', [['Open Trades',CandlestickChart],['Trade History',History],['Calendar',CalendarDays],['Holidays',CalendarOff]]]
];
const laptopNavItems=[['Dashboard',LayoutDashboard,'Dashboard'],['Watchlists',ListPlus,'Watchlists'],['Insights',ChartNoAxesCombined,'Insights'],['Tools',Briefcase,'Tools'],['Weekly Trade',TrendingUp,'Weekly Trade'],['Sheets',FileSpreadsheet,'Sheets'],['Options',Target,'Options'],['Live Market',Activity,'Live Market'],['Notifications',Bell,'Notifications'],['Settings',Settings,'Account Settings']];
const laptopMoreItems=[['Open Trades',CandlestickChart],['Trade History',History],['Calendar',CalendarDays],['Holidays',CalendarOff],['Stock Library',BookOpen]];
const mobileTabs = [['Sheets', FileSpreadsheet, 'Sheets'], ['Watchlists', ListPlus, 'Watchlists'], ['Dashboard', LayoutDashboard, 'Dashboard'], ['Weekly Trade', TrendingUp, 'Weekly'], ['Live Market', Activity, 'Market'], ['Options', Target, 'Options']];
const nativeMobileTabs = [['Watchlists', Bookmark, 'Watchlist'], ['Sheets', FileSpreadsheet, 'Sheets'], ['Dashboard', Home, 'Dashboard'], ['Weekly Trade', CalendarDays, 'Weekly'], ['More', MoreHorizontal, 'More']];
const nativeMoreItems = [['Open Trades',ArrowLeftRight,'Open Trades'],['Options',Target,'Options'],['Live Market',Activity,'Live Market'],['Stock Library',BookOpen,'Stock Library'],['Trade History',History,'Trade History'],['Calendar',CalendarDays,'Calendar'],['Holidays',CalendarOff,'Holidays'],['Notifications',Bell,'Notifications'],['Settings',Settings,'Account Settings']];
function LaptopPrimaryNav({page,onNavigate,onAddTrade,openTradeCount=0,visibleTabs}){const [moreOpen,setMoreOpen]=useState(false);const moreActive=laptopMoreItems.some(([label])=>label===page);const visible=Array.isArray(visibleTabs)?visibleTabs:['Dashboard','Watchlists','Insights','Tools','Weekly Trade','Sheets','Options','Live Market','Notifications','Settings'];return <div className="laptop-nav-wrap"><nav className="laptop-primary-nav" aria-label="Main navigation">{laptopNavItems.filter(([label])=>label==='Dashboard'||label==='Settings'||visible.includes(label)).map(([label,Icon,target])=><button key={target} type="button" className={page===target?'active':''} aria-current={page===target?'page':undefined} onClick={()=>{setMoreOpen(false);onNavigate(target);}}><Icon size={15}/><span>{label}</span></button>)}</nav><div className="laptop-nav-more"><button type="button" className={moreActive||moreOpen?'active':''} aria-expanded={moreOpen} aria-haspopup="menu" onClick={()=>setMoreOpen(value=>!value)}><MoreHorizontal size={15}/><span>More</span>{openTradeCount>0&&<i>{openTradeCount}</i>}</button>{moreOpen&&<div className="laptop-nav-more-menu" role="menu">{laptopMoreItems.map(([label,Icon])=><button type="button" role="menuitem" key={label} onClick={()=>{setMoreOpen(false);onNavigate(label);}}><Icon size={15}/><span>{label}</span>{label==='Open Trades'&&openTradeCount>0&&<i>{openTradeCount}</i>}</button>)}<button type="button" role="menuitem" onClick={()=>{setMoreOpen(false);onAddTrade?.();}}><Plus size={15}/><span>Add trade</span></button></div>}</div></div>;}
function LaptopPriceTicker({date,onOpenChart}){
 const [items,setItems]=useState([]),[enabled,setEnabled]=useState(()=>window.matchMedia('(min-width: 761px)').matches);
 useEffect(()=>{const media=window.matchMedia('(min-width: 761px)'),sync=()=>setEnabled(media.matches);media.addEventListener?.('change',sync);return()=>media.removeEventListener?.('change',sync);},[]);
 useEffect(()=>{if(!enabled)return undefined;let active=true,busy=false;const load=async()=>{if(busy)return;busy=true;try{const result=await api('/watchlist-backup');if(!active)return;const seen=new Set(),next=[];for(const list of result.watchlists||[]){if(list.tradingDate!==date)continue;for(const stock of list.items||[]){const symbol=String(stock.symbol||'').trim().toUpperCase();if(!symbol||seen.has(symbol))continue;seen.add(symbol);next.push({symbol,name:stock.stockName||stock.name||symbol});}}setItems(next);}catch{/* Keep the last dashboard ticker while the watchlist endpoint reconnects. */}finally{busy=false;}};load();const timer=window.setInterval(load,60000);window.addEventListener('record:watchlists-refresh',load);window.addEventListener('record:change-saved',load);return()=>{active=false;window.clearInterval(timer);window.removeEventListener('record:watchlists-refresh',load);window.removeEventListener('record:change-saved',load);};},[date,enabled]);
 const symbols=useMemo(()=>['NIFTY50','BANKNIFTY',...items.map(item=>item.symbol)],[items]);const quotes=useLiveQuotes(symbols,enabled);
 if(!enabled)return null;
 const entries=[{symbol:'NIFTY 50',quote:quotes.NIFTY50,chart:'NIFTY50',name:'NIFTY 50'}, {symbol:'BANK NIFTY',quote:quotes.BANKNIFTY,chart:'BANKNIFTY',name:'BANK NIFTY'},...items.map(item=>({symbol:item.symbol,name:item.name,quote:quotes[item.symbol],chart:item.symbol}))];
 const renderEntry=(item,index,interactive=true)=>{const quote=item.quote,change=Number(quote?.changePercent),priced=Number(quote?.price)>0,content=<><b>{item.symbol}</b><strong>{priced?money(Number(quote.price)):'—'}</strong><span className={priced?(change>=0?'positive':'negative'):''}>{priced&&Number.isFinite(change)?`${change>=0?'▲':'▼'} ${Math.abs(change).toFixed(2)}%`:'Waiting for FYERS'}</span></>;return interactive?<button type="button" key={`${item.chart}-${index}`} className="laptop-price-ticker-item" onClick={()=>onOpenChart?.({symbol:item.chart,name:item.name})} aria-label={`Open ${item.name} quote and chart`}>{content}</button>:<span key={`${item.chart}-copy-${index}`} className="laptop-price-ticker-item" aria-hidden="true">{content}</span>;};
 return <section className="laptop-price-ticker" aria-label="Live prices for indices and today’s watchlist"><div className="laptop-price-ticker-track"><div className="laptop-price-ticker-group">{entries.map((item,index)=>renderEntry(item,index))}</div><div className="laptop-price-ticker-group" aria-hidden="true">{entries.map((item,index)=>renderEntry(item,index,false))}</div></div></section>;
}
function App(){
 const cachedToken=localStorage.getItem('record-token')||'';
 const cachedUser=loadCachedUser();
 const hasCachedWorkspace=Boolean(cachedToken&&cachedUser&&localStorage.getItem('record-data'));
 const skipCloudSync=useRef(false);
 const [db,setDb]=useState(()=>load()), [notifications,setNotifications]=useState(()=>readRecordNotifications()), [availableAppUpdate,setAvailableAppUpdate]=useState(null), [page,setPage]=useState('Dashboard'), [query,setQuery]=useState(''), [nativeMoreOpen,setNativeMoreOpen]=useState(false), [theme,setTheme]=useState(()=>{const saved=load().settings.theme;return isNativeAndroidApp()?(saved==='light'?'light':'dark'):(['dark','light','black'].includes(saved)?saved:'dark');}), [interfaceMode,setInterfaceMode]=useState(()=>load().settings.interfaceMode), [mobile,setMobile]=useState(false), [modal,setModal]=useState(null), [chartSelection,setChartSelection]=useState(null), [editing,setEditing]=useState(null), [notice,setNotice]=useState(''), [exitPrompt,setExitPrompt]=useState(false), [watchlistAction,setWatchlistAction]=useState(null), [marketDate,setMarketDate]=useState(indiaDate()), [historyDate,setHistoryDate]=useState(indiaDate());
 const [logoFeedState,setLogoFeedState]=useState('checking');
 const logoRefreshLock=useRef(false);
 const updateWeeklyEntries=useCallback(entries=>setDb(current=>({...current,weeklyTrades:entries})),[]);
 const [month,setMonth]=useState(today().slice(0,7));
 const [openTradeEditRequest,setOpenTradeEditRequest]=useState(null);
 const [token,setToken]=useState(cachedToken),[authReady,setAuthReady]=useState(()=>!cachedToken||hasCachedWorkspace),[user,setUser]=useState(cachedUser),[syncError,setSyncError]=useState(''),[remoteReady,setRemoteReady]=useState(()=>!cachedToken);
 const pwa=usePwa();
 const mobileNavigation=useRef(null), allowPwaExit=useRef(false);
 mobileNavigation.current={page,modal,mobile,exitPrompt};
 useEffect(()=>{
  if(!token){setLogoFeedState('disconnected');return undefined;}
  let active=true;
  const check=async()=>{try{const status=await api('/fyers/status');if(active&&!logoRefreshLock.current)setLogoFeedState(status.connected&&status.reachable?'connected':'disconnected');}catch{if(active&&!logoRefreshLock.current)setLogoFeedState('disconnected');}};
  check();const timer=window.setInterval(check,30000);
  return()=>{active=false;window.clearInterval(timer);};
 },[token]);
 async function refreshAllPricesFromLogo(){
  if(logoRefreshLock.current)return;
  logoRefreshLock.current=true;setLogoFeedState('refreshing');
  try{
   const [statusResult,watchlistResult,sheetResult,optionResult]=await Promise.allSettled([api('/fyers/status'),api('/watchlist-backup'),api('/sheets'),api('/options')]);
   const status=statusResult.status==='fulfilled'?statusResult.value:null;
   if(!status?.connected||!status?.reachable){setLogoFeedState('disconnected');setNotice(status?.message||'FYERS is not connected. Connect it in Settings before refreshing prices.');return;}
   const sourceErrors=[];
   const watchlistItems=watchlistResult.status==='fulfilled'?(watchlistResult.value.watchlists||[]).flatMap(list=>list.items||[]):(sourceErrors.push('watchlists'),[]);
   const sheets=sheetResult.status==='fulfilled'?(sheetResult.value.entries||[]):(sourceErrors.push('Sheets'),[]);
   const options=optionResult.status==='fulfilled'?(optionResult.value.entries||[]):(sourceErrors.push('Options'),[]);
   const groups={auto:['NIFTY50','BANKNIFTY'],futures:[]};
   const add=(bucket,values)=>{for(const value of values){const symbol=String(value||'').trim().toUpperCase();if(symbol)groups[bucket].push(symbol);}};
   add('auto',db.trades.filter(trade=>trade.status==='Open').map(trade=>trade.symbol));
   add('auto',watchlistItems.filter(item=>!['Win','Loss','No Trade','Cancelled','Skipped'].includes(item.outcome)).map(item=>item.symbol));
   add('auto',sheets.filter(item=>(item.result||'Pending')==='Pending').map(item=>item.symbol));
   add('auto',options.filter(item=>(item.result||'Pending')==='Pending').map(item=>item.contractSymbol||item.symbol));
   add('futures',(db.weeklyTrades||[]).filter(item=>item.result==='Pending').map(item=>item.contractSymbol||item.symbol));
   groups.auto=[...new Set(groups.auto)];groups.futures=[...new Set(groups.futures)];
   const refreshed=await refreshQuoteGroupsNow(groups);
   if(!refreshed){setLogoFeedState('disconnected');setNotice('FYERS is connected, but it did not return fresh prices. Try again.');return;}
   setLogoFeedState('connected');
   setNotice(sourceErrors.length?`Prices refreshed. Could not load ${sourceErrors.join(', ')}.`:'Latest FYERS prices refreshed for NIFTY 50, Bank NIFTY, and all open positions.');
  }catch(error){setLogoFeedState('disconnected');setNotice(error.message||'Could not refresh FYERS prices.');}
  finally{logoRefreshLock.current=false;}
 }
 useEffect(()=>{
  const standalone=window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  const mobileTouch=window.matchMedia('(pointer: coarse)').matches&&(navigator.maxTouchPoints>0||'ontouchstart' in window);
  if(!pwa.installed||!standalone||!mobileTouch)return;
  const sentinel={recordMobileBackTrap:true};
  if(!window.history.state?.recordMobileBackTrap)window.history.pushState(sentinel,'',window.location.href);
  const onBack=()=>{
   if(allowPwaExit.current)return;
   window.history.pushState(sentinel,'',window.location.href);
   const current=mobileNavigation.current;
   if(current.exitPrompt){setExitPrompt(false);return;}
   if(current.modal){setModal(null);setEditing(null);return;}
   if(current.mobile){setMobile(false);return;}
   if(current.page!=='Dashboard'){setPage('Dashboard');return;}
   setExitPrompt(true);
  };
  window.addEventListener('popstate',onBack);
  return()=>window.removeEventListener('popstate',onBack);
 },[pwa.installed]);
 useEffect(()=>{
  const standalone=window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  if(!pwa.installed||!standalone||!window.matchMedia('(max-width: 767px)').matches||(navigator.maxTouchPoints===0&& !('ontouchstart' in window)))return;
  let timer;
  const updateKeyboardViewport=()=>{const height=window.visualViewport?.height||window.innerHeight;document.documentElement.style.setProperty('--record-suggestion-max-height',`${Math.max(132,Math.floor(height*.68))}px`);};
  const revealFocusedControl=()=>{
   const element=document.activeElement;
   if(!(element instanceof HTMLElement)||!element.matches('input,textarea,select,[contenteditable="true"]'))return;
   updateKeyboardViewport();
   window.clearTimeout(timer);
   timer=window.setTimeout(()=>{
    const viewport=window.visualViewport;
    const visibleBottom=viewport?viewport.offsetTop+viewport.height:window.innerHeight;
    const rect=element.getBoundingClientRect();
    if(rect.bottom+210>visibleBottom){const stickyHeight=document.querySelector('.topbar')?.getBoundingClientRect().height||0;window.scrollBy({top:rect.top-(viewport?.offsetTop||0)-stickyHeight-12,behavior:'smooth'});}
   },180);
  };
  document.addEventListener('focusin',revealFocusedControl);
  window.visualViewport?.addEventListener('resize',revealFocusedControl);
  return()=>{window.clearTimeout(timer);document.documentElement.style.removeProperty('--record-suggestion-max-height');document.removeEventListener('focusin',revealFocusedControl);window.visualViewport?.removeEventListener('resize',revealFocusedControl);};
 },[pwa.installed]);
 useEffect(()=>{
  const mobilePwa=window.matchMedia('(max-width: 767px) and (pointer: coarse)').matches;
  if(!authReady||!pwa.installed||!mobilePwa||localStorage.getItem('record-mobile-fullscreen')!=='true'||document.fullscreenElement||!document.documentElement.requestFullscreen)return;
  const resumeFullscreen=()=>{document.documentElement.requestFullscreen({navigationUI:'hide'}).catch(()=>{});};
  window.addEventListener('pointerdown',resumeFullscreen,{capture:true,once:true});
  return()=>window.removeEventListener('pointerdown',resumeFullscreen,{capture:true});
 },[authReady,pwa.installed]);
 useEffect(()=>{if(!authReady)return;hideNativeSplash();const splash=document.getElementById('record-boot-splash');if(!splash)return;requestAnimationFrame(()=>splash.classList.add('is-leaving'));const timer=window.setTimeout(()=>splash.remove(),190);return()=>window.clearTimeout(timer);},[authReady]);
 useEffect(()=>{let active=true;(async()=>{if(!token){setAuthReady(true);setRemoteReady(true);return;}try{const [me,remote]=await Promise.all([api('/me'),api('/data')]);if(!active)return;setUser(me.user);const {avatarDataUrl,...accountProfile}=me.user;const nextData=mergeRemoteWorkspace(remote.data,accountProfile);if(remote.data?.settings){skipCloudSync.current=true;setTheme(isNativeAndroidApp()?(nextData.settings.theme==='light'?'light':'dark'):nextData.settings.theme);setInterfaceMode(nextData.settings.interfaceMode);}setDb(nextData);try{localStorage.setItem('record-data',JSON.stringify(nextData));localStorage.setItem('record-user',JSON.stringify(me.user));}catch{}setSyncError('');setRemoteReady(true);setAuthReady(true);}catch(e){if(!active)return;if(e.status===401){localStorage.removeItem('record-token');setToken('');setUser(null);setRemoteReady(false);setAuthReady(true);return;}try{const cachedData=localStorage.getItem('record-data');const cachedUser=localStorage.getItem('record-user');if(cachedData&&cachedUser){setDb({...seed,...JSON.parse(cachedData)});setUser(JSON.parse(cachedUser));}}catch{}setSyncError((!navigator.onLine?'Offline mode · ':'Account server unavailable · ')+'Your sign-in is kept. Reconnecting automatically…');setRemoteReady(false);setAuthReady(true);}})();return()=>{active=false};},[token]);
 useEffect(()=>{if(!token||!authReady||remoteReady)return;let active=true,busy=false;const retry=async()=>{if(busy||!navigator.onLine)return;busy=true;try{const [me,remote]=await Promise.all([api('/me'),api('/data')]);if(!active)return;setUser(me.user);const {avatarDataUrl,...accountProfile}=me.user;const nextData=mergeRemoteWorkspace(remote.data,accountProfile);if(remote.data?.settings){skipCloudSync.current=true;setTheme(isNativeAndroidApp()?(nextData.settings.theme==='light'?'light':'dark'):nextData.settings.theme);setInterfaceMode(nextData.settings.interfaceMode);}setDb(nextData);try{localStorage.setItem('record-data',JSON.stringify(nextData));localStorage.setItem('record-user',JSON.stringify(me.user));}catch{}setSyncError('');setRemoteReady(true);}catch(e){if(active&&e.status===401){localStorage.removeItem('record-token');setToken('');setUser(null);setRemoteReady(false);setAuthReady(true);}}finally{busy=false;}};const timer=window.setInterval(retry,30000);return()=>{active=false;window.clearInterval(timer);};},[token,authReady,remoteReady]);
  useEffect(()=>{
   if(!token||!authReady||!remoteReady||!pwa.online)return;
   let active=true,busy=false;
   const capture=async()=>{
    if(busy)return;busy=true;
     try{const result=await api('/fyers/options-eod-marks',{method:'POST',body:'{}'});if(active&&result.updated?.length){window.dispatchEvent(new Event('record:options-refresh'));window.dispatchEvent(new CustomEvent('record:change-saved',{detail:{message:`Captured ${result.updated.length} pending option end-of-day mark${result.updated.length===1?'':'s'}. Mark-to-market only; realized P&L unchanged.`}}));}}
    catch{/* Live marks are optional when FYERS is disconnected or the service is unavailable. */}
    finally{busy=false;}
   };
   capture();const interval=window.setInterval(capture,5*60*1000);
   return()=>{active=false;window.clearInterval(interval);};
  },[token,authReady,remoteReady,pwa.online]);
 useEffect(()=>{const timer=window.setInterval(()=>{const next=indiaDate();setMarketDate(current=>current===next?current:next);},30000);return()=>window.clearInterval(timer);},[]);
 useEffect(()=>{const onSaved=event=>notifyRecord('RECORD updated',event.detail?.message||'A change was saved to your account.');window.addEventListener('record:change-saved',onSaved);return()=>window.removeEventListener('record:change-saved',onSaved);},[]);
 useEffect(()=>{const nativeTheme=isNativeAndroidApp()?(theme==='light'?'light':'dark'):theme;localStorage.setItem('record-theme',nativeTheme);document.documentElement.dataset.recordTheme=nativeTheme;document.documentElement.style.colorScheme=nativeTheme==='light'?'light':'dark';const themeColor=document.querySelector('meta[name="theme-color"]');if(themeColor)themeColor.content=nativeTheme==='black'?'#050505':nativeTheme==='light'?'#f5f7fa':'#080b10';syncNativeStatusBar(nativeTheme);},[theme]);
 useEffect(()=>setHistoryDate(marketDate),[marketDate]);
 useEffect(()=>{if(!token||!authReady)return;try{localStorage.setItem('record-data',JSON.stringify(db));localStorage.setItem('record-user',JSON.stringify(user||{}));}catch{setSyncError('Device storage is full. Your account remains saved in the cloud.');}},[db,token,authReady,user]);
 useEffect(()=>{if(!token||!authReady)return;const lots=db.lotOverrides||{};localStorage.setItem('record-lot-overrides',JSON.stringify(lots));window.dispatchEvent(new CustomEvent('record:lot-overrides',{detail:lots}));},[db.lotOverrides,token,authReady]);
 useEffect(()=>{if(!token||!authReady||!remoteReady||!pwa.online)return;if(skipCloudSync.current){skipCloudSync.current=false;return;}let cancelled=false;const t=setTimeout(()=>{api('/data',{method:'PUT',body:JSON.stringify({data:db})}).then(()=>{if(!cancelled){setSyncError('');localStorage.removeItem('record-sync-pending');}}).catch(e=>{if(!cancelled){setSyncError(e.message||'Sync queued');localStorage.setItem('record-sync-pending','true');}});},700);return()=>{cancelled=true;clearTimeout(t);};},[db,token,authReady,remoteReady,pwa.online]);
  useEffect(()=>{if(!token||!pwa.online||!localStorage.getItem('record-sync-pending'))return;api('/data',{method:'PUT',body:JSON.stringify({data:db})}).then(()=>{localStorage.removeItem('record-sync-pending');setSyncError('');}).catch(()=>{});},[pwa.online,token]);
  useEffect(()=>{if(!isNativeAndroidApp())return;let active=true;const checkUpdate=async()=>{try{const [latest,installed]=await Promise.all([fetchAndroidUpdateManifest(),withTimeout(RecordAppUpdater.getInstalledVersion(),6000,'Could not read the installed app version.')]);if(!active)return;if(Number(latest.versionCode)>Number(installed.versionCode)){setAvailableAppUpdate(latest);const key='update-'+latest.versionCode;const item={id:key,type:'update',title:'RECORD update available',body:'Version '+latest.versionName+' is ready. Tap Update now to install.',createdAt:new Date().toISOString(),read:false};setNotifications(saveRecordNotification(item));}else setAvailableAppUpdate(null);}catch(error){if(active)console.warn('RECORD update check failed',error);}};checkUpdate();const timer=setInterval(checkUpdate,30*60*1000);const onResume=()=>checkUpdate();document.addEventListener('visibilitychange',onResume);return()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',onResume);};},[]);
  useEffect(()=>{const weekly=(db.weeklyTrades||[]).filter(x=>x.autoDetected&&['TP Hit','SL Hit'].includes(x.result));for(const trade of weekly){const key='weekly-'+trade.id+'-'+trade.result;if(!readRecordNotifications().some(n=>n.id===key)){const item={id:key,type:'trade',title:trade.symbol+' · '+trade.result,body:'Automatic weekly trade result detected on '+(trade.resultDate||trade.date)+'.',createdAt:trade.resultDetectedAt||new Date().toISOString(),read:false};setNotifications(saveRecordNotification(item));}}},[db.weeklyTrades]);
  useEffect(()=>{const onSheetResult=event=>{const item=event.detail;if(item?.id)setNotifications(saveRecordNotification(item));};window.addEventListener('record:trade-result-notification',onSheetResult);return()=>window.removeEventListener('record:trade-result-notification',onSheetResult);},[]);
  useEffect(()=>{try{localStorage.setItem('record-notifications',JSON.stringify(notifications));}catch{}},[notifications]);
 useEffect(()=>{if(notice){const t=setTimeout(()=>setNotice(''),2600);return()=>clearTimeout(t)}},[notice]);
 function signOut(){localStorage.removeItem('record-token');localStorage.removeItem('record-data');localStorage.removeItem('record-user');localStorage.removeItem('record-lot-overrides');setToken('');setUser(null);setDb(seed);setPage('Dashboard');setRemoteReady(true);setAuthReady(true);}
 function onUserUpdated(updated){setUser(updated);const {avatarDataUrl,...accountProfile}=updated;setDb(current=>({...current,profile:{...current.profile,...accountProfile}}));}
 function onAuthenticated(result){localStorage.removeItem('record-data');localStorage.removeItem('record-user');localStorage.removeItem('record-lot-overrides');localStorage.setItem('record-token',result.token);setUser(result.user);setToken(result.token);setRemoteReady(false);setAuthReady(false);}
 if(!authReady)return <div className="auth-screen"><div className="auth-card"><div className="loading-brand"><span className="brand-mark">R</span><i className="loading-ring"/></div><h2>Loading your RECORD</h2><p>Preparing your trading workspace…</p></div></div>;
 if(!token)return <AuthScreen onAuthenticated={onAuthenticated}/>;
  const open=db.trades.filter(t=>t.status==='Open');
  const todayOpen=open.filter(trade=>tradeDate(trade)===marketDate), earlierOpen=open.filter(trade=>tradeDate(trade)!==marketDate);
 const update=(key,value)=>setDb(d=>({...d,[key]:value}));
 function changeTheme(value){const next=isNativeAndroidApp()?(value==='light'?'light':'dark'):value;setTheme(next);setDb(current=>({...current,settings:{...current.settings,theme:next}}));}
 function changeInterfaceMode(value){const next=value==='laptop'?'laptop':'mobile';setInterfaceMode(next);localStorage.setItem('record-interface-mode',next);setDb(current=>({...current,settings:{...current.settings,interfaceMode:next}}));}
 function addWatch(item){if(modal?.editId){update('watchlists',db.watchlists.map(w=>w.id===modal.editId?{...w,...item}:w));setNotice('Watchlist idea updated');}else{update('watchlists',[{...item,id:id(),createdAt:new Date().toISOString(),status:'Planned'},...db.watchlists]);setNotice('Stock saved for that date');}setModal(null);}
  function saveTrade(item){
    const now=new Date(),time=indiaTime(now),wasClosed=editing?.status==='Closed';
    const trade={...item,stockName:item.stockName||item.symbol,entryTime:item.entryTime||time,entryAt:editing?.entryAt||now.toISOString(),...(item.status==='Closed'?{exitDate:item.exitDate||marketDate,exitTime:item.exitTime||editing?.exitTime||(editing?'':time),exitAt:wasClosed?(editing?.exitAt||null):now.toISOString()}:{exit:'',exitTime:'',exitAt:null})};
    if(editing){update('trades',db.trades.map(t=>t.id===editing.id?{...t,...trade}:t));}
    else{update('trades',[{...trade,id:id(),createdAt:now.toISOString()},...db.trades]);}
    if(item.watchlistItemId&&item.watchlistId){
      api(`/watchlists/${item.watchlistId}/items/${item.watchlistItemId}`,{method:'PUT',body:JSON.stringify({status:'Trade Taken'})}).then(()=>window.dispatchEvent(new Event('record:watchlists-refresh'))).catch(e=>setNotice(`Trade saved; watchlist status could not sync: ${e.message}`));
      if(item.status==='Closed'&&trade.exitDate===marketDate){
        const net=pnl(trade),outcome=net>0?'Win':net<0?'Loss':'No Trade';
        const resultBody=outcome==='No Trade'?{outcome}:{outcome,actualEntry:Number(trade.entry),actualExit:Number(trade.exit),actualQuantity:Number(trade.quantity),actualDirection:trade.direction==='Short'?'Sell':'Buy',actualCharges:Number(trade.charges||0)};
        api(`/watchlists/${item.watchlistId}/items/${item.watchlistItemId}/outcome`,{method:'PUT',body:JSON.stringify(resultBody)})
          .then(()=>window.dispatchEvent(new Event('record:watchlists-refresh')))
          .catch(e=>setNotice(`Trade saved; daily stock result could not sync: ${e.message}`));
      }
    }else if(item.watchlistId){update('watchlists',db.watchlists.map(w=>w.id===item.watchlistId?{...w,status:'Executed'}:w));}
    setModal(null);setEditing(null);setNotice('Trade saved successfully');
  }
 function changeWatch(idv,patch){update('watchlists',db.watchlists.map(w=>w.id===idv?{...w,...patch}:w));}
 function openWatchlistAction(action){setWatchlistAction({action,requestId:id()});setPage('Watchlists');}
 function openMarketChart(item){if(!item?.symbol)return;setChartSelection({symbol:item.symbol,name:item.name||item.symbol,expiry:item.expiry||''});setMobile(false);}
 function removeWatch(idv){if(confirm('Delete this planned stock?'))update('watchlists',db.watchlists.filter(w=>w.id!==idv));}
 function removeTrade(idv){if(confirm('Delete this trade permanently?'))update('trades',db.trades.filter(t=>t.id!==idv));}
 function execute(w){setEditing(null);setModal({type:'trade',prefill:{...w,watchlistId:w.id,status:'Open'}});}
 function executeWatchlistItem(item,workspace){setEditing(null);setModal({type:'trade',prefill:{...item,sl:item.stopLoss,date:workspace.tradingDate,tradeType:workspace.tradingType,watchlistId:workspace._id,watchlistItemId:item._id,status:'Open'}});}
 async function exportJSON(){try{const backup=await api('/watchlist-backup');const payload={...db,watchlistWorkspaces:backup.watchlists,stockLibrary:backup.stocks};const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});download(blob,'record-backup-'+today()+'.json');}catch(e){setNotice(`Backup export failed: ${e.message}`);}}
 function exportCSV(){const rows=[['Date','Stock','Direction','Type','Entry','Exit','SL','Target','Quantity','Charges','Status','Net P&L','Strategy','Notes'],...db.trades.map(t=>[t.date,t.symbol,t.direction,t.tradeType,t.entry,t.exit,t.sl,t.target,t.quantity,t.charges,t.status,t.status==='Closed'?pnl(t):'',t.strategy,t.notes])];const csv=rows.map(r=>r.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\n');download(new Blob([csv],{type:'text/csv'}),'record-trades-'+today()+'.csv');}
 function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();URL.revokeObjectURL(a.href);}
 function importJSON(e){const f=e.target.files?.[0];if(!f)return;const r=new FileReader();r.onload=async()=>{try{const v=JSON.parse(String(r.result||''));if(!Array.isArray(v.watchlists)||!Array.isArray(v.trades))throw new Error('Invalid RECORD backup file');if(confirm('Replace current RECORD data with this backup? New workspace and library entries will be safely added without deleting existing cloud watchlists.')){const {watchlistWorkspaces,stockLibrary,...recordData}=v;setDb({...seed,...recordData});if(Array.isArray(watchlistWorkspaces)||Array.isArray(stockLibrary)){await api('/watchlist-backup/restore',{method:'POST',body:JSON.stringify({watchlists:Array.isArray(watchlistWorkspaces)?watchlistWorkspaces:[],stocks:Array.isArray(stockLibrary)?stockLibrary:[]})});setNotice('Backup restored; dated watchlists and library were added safely');}else setNotice('Backup restored');}}catch(error){setNotice(error instanceof Error?`Backup restore failed: ${error.message}`:'Invalid RECORD backup file');}};r.readAsText(f);e.target.value='';}
 const nativeApp=isNativeAndroidApp();
 return <div className={`app antialiased selection:bg-record-green/20 fyers-indicator-${logoFeedState} ${nativeApp?'native-android-app ':''}${(nativeApp?(theme==='light'?'light':'dark'):(theme==='black'?'true-dark':theme))}${page==='Dashboard'?' dashboard-workspace':''}${!nativeApp&&interfaceMode==='laptop'?' interface-laptop':''}`}>
  <aside className={'sidebar '+(mobile?'show':'')}>
   <div className="brand"><button type="button" className="brand-home" aria-label="Refresh FYERS prices for all open positions" title="Refresh all FYERS prices" onClick={refreshAllPricesFromLogo}><span className="brand-mark">R</span><span><b>RECORD</b><small>TRADING JOURNAL</small></span></button><button className="icon-btn close-nav" onClick={()=>setMobile(false)}><X size={18}/></button></div>
   <div className="workspace"><UserAvatar user={user}/><div><b>{user?.name||'Personal Workspace'}</b><small>Trading account</small><WorkspaceMarketStatus/></div><ShieldCheck size={15}/></div>
   <nav>{navGroups.map(([groupLabel,items]) => <div className="nav-group" key={groupLabel}>
     <div className="nav-label">{groupLabel}</div>
      {items.map(([label,Icon,pageKey]) => {
        const key = pageKey || label;
        return <button key={label} className={page===key?'nav-item active':'nav-item'} onClick={()=>{setPage(key);setMobile(false)}}><Icon size={18}/><span>{label}</span>{label==='Open Trades'&&todayOpen.length>0&&<em>{todayOpen.length}</em>}</button>;
      })}
   </div>)}</nav>
   <div className="sidebar-bottom"><div className="sidebar-account"><div className="nav-label">ACCOUNT</div><button className={page==='Account Settings'?'nav-item active':'nav-item'} type="button" onClick={()=>{setPage('Account Settings');setMobile(false);}}><Settings size={18}/><span>Settings</span></button></div><div className="profile"><UserAvatar user={user}/><div><b>{user?.name||'Trader'}</b><small>{user?.email}</small></div><button className="icon-btn" title="Sign out" onClick={signOut}><LogOut size={17}/></button></div></div>
  </aside>
  {mobile&&<div className="scrim" onClick={()=>setMobile(false)}></div>}
  <main className="main">
  <header className="topbar"><div className="top-left"><button className="icon-btn menu-btn" onClick={()=>setMobile(true)} aria-label="Open navigation"><Menu/></button><div className="portfolio-heading"><button className="portfolio-logo-button" type="button" aria-label="Refresh FYERS prices for all open positions" title="Refresh all FYERS prices" onClick={refreshAllPricesFromLogo}><span className="portfolio-logo">R</span></button><div><b>{nativeApp?<>RECORD <span className="native-pro-pill"><Crown size={12}/> Pro</span></>:<><span className="desktop-record-word">RECORD</span><span className="desktop-user-label"><span className="portfolio-title-emoji">💀</span>{firstName(user?.name)}<span className="portfolio-title-emoji">🦥</span></span></>}</b><small>{nativeApp?(page==='Dashboard'?'Trading Workspace':page):(page==='Dashboard'?'Your trading overview':page)}</small></div></div></div>{!nativeApp&&<LaptopPrimaryNav page={page} onNavigate={target=>{setPage(target);setMobile(false);}} onAddTrade={()=>{setEditing(null);setModal({type:'trade'});}} openTradeCount={todayOpen.length} visibleTabs={db.settings?.desktopTabs}/>} {!nativeApp&&<div className="laptop-market-meta"><WorkspaceMarketStatus/></div>}<div className="top-actions">{nativeApp?<><button className="icon-btn native-header-action" type="button" onClick={()=>{setPage('Stock Library');setMobile(false);}} aria-label="Search stocks" title="Search"><Search size={21}/></button><button className="icon-btn native-header-action native-notification-action" type="button" onClick={()=>setPage('Notifications')} aria-label="Notifications" title="Notifications"><Bell size={20}/><i/></button><button className="icon-btn quick-settings native-header-action" type="button" onClick={()=>setPage('Account Settings')} aria-label="Open settings" title="Settings"><Settings size={21}/></button></>:<><button className="icon-btn quick-settings" type="button" onClick={()=>setPage('Account Settings')} aria-label="Open settings" title="Settings"><Settings size={18}/></button><ThemePicker theme={theme} onThemeChange={changeTheme}/><button className="btn subtle signout-btn" onClick={signOut}><LogOut size={15}/> Sign out</button><UserAvatar user={user} className="top-avatar"/></>}</div></header>
   {!nativeApp&&page==='Dashboard'&&<LaptopPriceTicker date={marketDate} onOpenChart={openMarketChart}/>}
   {availableAppUpdate&&<div className="pwa-global-banner update" role="alert"><span>RECORD {availableAppUpdate.versionName} is available. Installed version is older.</span><button className="btn subtle" type="button" onClick={()=>setPage('Account Settings')}>Update now <ArrowUpRight size={14}/></button></div>}
   {!pwa.online&&<div className="pwa-global-banner offline" role="status"><span>Offline mode · showing your last synced journal. Reconnect before editing so every screen can sync.</span></div>}
   {pwa.updateAvailable&&<div className="pwa-global-banner update" role="status"><span>A RECORD update is ready to install.</span><button className="btn subtle" type="button" onClick={pwa.applyUpdate}><RefreshCw size={14}/> Update now</button></div>}
   <div className="content">
    <React.Suspense fallback={<div className="panel page-loading" role="status"><span className="loading-ring"/>Loading {page}…</div>}>
    {page==='Notifications'&&<NotificationsPage notifications={notifications} onChange={setNotifications}/>}
    {page==='Insights'&&<LaptopInsightsPage trades={db.trades} weeklyTrades={db.weeklyTrades||[]}/>}
    {page==='Tools'&&<LaptopToolsPage/>}
    {page==='Dashboard'&&<Dashboard trades={db.trades} weeklyTrades={db.weeklyTrades||[]} nativeApp={isNativeAndroidApp()} userName={user?.name} date={marketDate} recentTradeLimit={db.settings?.recentTradeLimit??5} onRecentTradeLimitChange={value=>update('settings',{...db.settings,recentTradeLimit:value})} onWatchlistAction={openWatchlistAction} onManageHolidays={()=>setPage('Holidays')} onOpenSettings={()=>setPage('Account Settings')} onOpenChart={openMarketChart} onAddTrade={()=>{setEditing(null);setModal({type:'trade'});}} onOpenSheets={()=>setPage('Sheets')} onOpenHistory={()=>setPage('Trade History')} onOpenMarket={()=>setPage('Live Market')} onOpenWeekly={()=>setPage('Weekly Trade')} onOpenMore={()=>setNativeMoreOpen(true)} onOpenTrades={()=>{setPage('Open Trades');setNativeMoreOpen(false);setMobile(false);}} onOpenCalendar={()=>{setMonth(marketDate.slice(0,7));setPage('Calendar');}}/>}
    {page==='Watchlists'&&<WatchlistDashboard pro={true} strategies={db.strategies||[]} trades={db.trades} onRecordTrade={executeWatchlistItem} onOpenLibrary={()=>setPage('Stock Library')} initialAction={watchlistAction} onActionHandled={()=>setWatchlistAction(null)}/>}
    {page==='Weekly Trade'&&<WeeklyTradePage entries={db.weeklyTrades||[]} onEntriesChange={updateWeeklyEntries}/>}
    {page==='Sheets'&&<SheetsPage initialEditId={openTradeEditRequest?.type==='sheet'?openTradeEditRequest.id:''} onInitialEditHandled={()=>setOpenTradeEditRequest(null)}/>}
    {page==='Options'&&<OptionsPage initialEditId={openTradeEditRequest?.type==='option'?openTradeEditRequest.id:''} onInitialEditHandled={()=>setOpenTradeEditRequest(null)}/>}
    {page==='Live Market'&&<LiveMarketPage onOpenChart={openMarketChart}/>}
    {page==='Stock Library'&&<StockLibraryPage pro={true}/>}
    </React.Suspense>
    {page==='Open Trades'&&<OpenTradesPage date={marketDate} onNavigate={setPage} onEditPosition={(type,id)=>{setOpenTradeEditRequest({type,id});setPage(type==='option'?'Options':'Sheets');}}/>}
    {page==='Trade History'&&<HistoryPage allRows={db.trades} date={historyDate} setDate={setHistoryDate} query={query} setQuery={setQuery} setEditing={setEditing} setModal={setModal}/>}
    {page==='Calendar'&&<CalendarPage db={db} month={month} setMonth={setMonth} basic={false}/>}
    {page==='Holidays'&&<HolidayCalendarPage/>}
    {page==='Account Settings'&&<AccountSettingsPage user={user} onUserUpdated={onUserUpdated} lotOverrides={db.lotOverrides||{}} onLotOverridesChange={lotOverrides=>update('lotOverrides',lotOverrides)} pwa={pwa} theme={theme} onThemeChange={changeTheme} interfaceMode={interfaceMode} onInterfaceModeChange={changeInterfaceMode} visibleDesktopTabs={db.settings?.desktopTabs} onDesktopTabsChange={tabs=>update('settings',{...db.settings,desktopTabs:tabs})}/>}
   </div>
    <footer>RECORD <span>•</span> Private trading journal <span>•</span> {syncError?`Save issue: ${syncError}`:'Your account is up to date'}</footer>
  </main>
  <nav className={`mobile-bottom-nav${nativeApp?' native-nav':''}`} aria-label="Main navigation">
  {(nativeApp?nativeMobileTabs:mobileTabs).map(([key,Icon,label])=>{
   const moreActive=key==='More'&&nativeMoreItems.some(([, ,target])=>target===page);
   return <button key={key} type="button" className={page===key||moreActive?'active':''} aria-current={page===key?'page':undefined} aria-expanded={key==='More'?nativeMoreOpen:undefined} onClick={()=>{if(nativeApp&&key==='More'){setNativeMoreOpen(value=>!value);return;}setNativeMoreOpen(false);setPage(key);setMobile(false);}}><Icon size={21}/><span>{label}</span></button>;
  })}
  {nativeApp&&nativeMoreOpen&&<><button className="native-more-dismiss" type="button" aria-label="Close More menu" onClick={()=>setNativeMoreOpen(false)}></button><section className="native-more-menu" aria-label="More features"><div className="native-more-heading"><b>More features</b><button type="button" onClick={()=>setNativeMoreOpen(false)} aria-label="Close menu"><X size={17}/></button></div><div className="native-more-grid">{nativeMoreItems.map(([label,Icon,target])=><button type="button" key={target} className={page===target?'active':''} onClick={()=>{setPage(target);setNativeMoreOpen(false);}}><Icon size={19}/><span>{label}</span></button>)}</div></section></>}
 </nav>
  {modal?.type==='watch'&&<React.Suspense fallback={<div className="panel page-loading" role="status"><span className="loading-ring"/>Loading stock form…</div>}><WatchModal onClose={()=>setModal(null)} onSave={addWatch} strategies={db.strategies} initial={modal.prefill}/></React.Suspense>}
  {modal?.type==='trade'&&<React.Suspense fallback={<div className="panel page-loading" role="status"><span className="loading-ring"/>Loading trade form…</div>}><TradeModal onClose={()=>{setModal(null);setEditing(null)}} onSave={saveTrade} initial={editing||modal.prefill||null} strategies={db.strategies}/></React.Suspense>}
  {chartSelection&&<React.Suspense fallback={null}><MarketChartModal item={chartSelection} onClose={()=>setChartSelection(null)}/></React.Suspense>}
  {notice&&<div className="toast"><Check size={17}/>{notice}</div>}
  {exitPrompt&&<div className="mobile-exit-backdrop" role="presentation"><section className="mobile-exit-card" role="dialog" aria-modal="true" aria-labelledby="mobile-exit-title"><span className="mobile-exit-mark">R</span><h2 id="mobile-exit-title">Leave RECORD?</h2><p>Your journal is saved. Would you like to exit the app?</p><div><button className="btn subtle" type="button" onClick={()=>setExitPrompt(false)}>Stay in app</button><button className="btn primary" type="button" onClick={()=>{setExitPrompt(false);allowPwaExit.current=true;window.history.go(-2);window.setTimeout(()=>{if(document.visibilityState==='visible')window.close();},180);}}>Exit app</button></div></section></div>}
  <MobileDeviceLock pwa={pwa} onSignOut={signOut}/>
 </div>
}
export default App;

function NotificationsPage({notifications,onChange}){
 const unread=notifications.filter(n=>!n.read).length;
 const markAll=()=>onChange(rows=>rows.map(n=>({...n,read:true})));
 const clearAll=()=>{if(window.confirm('Clear all notifications?'))onChange([])};
 return <section className="notifications-page">
  <div className="page-heading"><div><span className="eyebrow">ACTIVITY CENTRE</span><h1>Notifications</h1><p>{unread} unread · Trade alerts and app updates</p></div><div className="notification-actions"><button className="btn subtle" onClick={markAll} disabled={!unread}>Mark all read</button><button className="btn subtle" onClick={clearAll} disabled={!notifications.length}>Clear all</button></div></div>
  {!notifications.length?<div className="panel notification-empty"><Bell size={28}/><h3>You're all caught up</h3><p>Automatic TP/SL alerts and app updates will appear here.</p></div>:<div className="notification-list">{notifications.map(n=><article className={'panel notification-item '+(!n.read?'unread':'')} key={n.id}><span className="notification-icon">{n.type==='update'?<RefreshCw size={18}/>:<Bell size={18}/>}</span><div><b>{n.title}</b><p>{n.body}</p><small>{new Date(n.createdAt).toLocaleString('en-IN')}</small></div><button className="text-btn" onClick={()=>onChange(rows=>rows.map(x=>x.id===n.id?{...x,read:!x.read}:x))}>{n.read?'Mark unread':'Mark read'}</button></article>)}</div>}
 </section>
}

function UserAvatar({user,className='avatar'}){
 return <span className={className}>{user?.avatarDataUrl?<img src={user.avatarDataUrl} alt=""/>:(user?.name||'T').slice(0,1).toUpperCase()}</span>;
}
function NativeSettingsHub({children}) { return <div className="native-settings-grid">{children}</div>; }
function NativeSettingsTile({title,description,icon:Icon,onClick,active}) { return <button type="button" className={`native-settings-tile${active?' active':''}`} onClick={onClick} aria-pressed={active}><span className="native-settings-tile-icon"><Icon size={21}/></span><span className="native-settings-tile-copy"><b>{title}</b><small>{description}</small></span><ChevronRight size={18} className="native-settings-tile-arrow"/></button>; }
function NativeSettingsCard({title,description,icon:Icon,children,className=''}) {
 return <section className={`native-settings-card ${className}`}>
  <div className="native-settings-card-head"><span className="native-settings-card-icon"><Icon size={19}/></span><div><h2>{title}</h2><p>{description}</p></div></div>
  <div className="native-settings-card-body">{children}</div>
 </section>;
}

const desktopTabLabels=['Watchlists','Insights','Tools','Weekly Trade','Sheets','Options','Live Market','Notifications'];
function DesktopTabsSettings({visibleTabs,onChange}){const visible=Array.isArray(visibleTabs)?visibleTabs:desktopTabLabels;return <section className="panel desktop-tab-settings"><div className="settings-card-heading"><div><span className="eyebrow">LAPTOP NAVIGATION</span><h2>Choose visible tabs</h2><p>Dashboard and Settings always stay available. Your selection saves to your account.</p></div></div><div className="desktop-tab-options">{desktopTabLabels.map(label=><label key={label}><span>{label}</span><input type="checkbox" checked={visible.includes(label)} onChange={event=>{const next=event.target.checked?[...new Set([...visible,label])]:visible.filter(item=>item!==label);onChange(next);}}/></label>)}</div></section>;}
function AccountSettingsPage({user,onUserUpdated,lotOverrides,onLotOverridesChange,pwa,theme,onThemeChange,interfaceMode,onInterfaceModeChange,visibleDesktopTabs,onDesktopTabsChange}){
 const [name,setName]=useState(user?.name||'');
 const [photo,setPhoto]=useState(user?.avatarDataUrl||'');
 const [photoBusy,setPhotoBusy]=useState(false),[profileBusy,setProfileBusy]=useState(false),[passwordBusy,setPasswordBusy]=useState(false);
 const [currentPassword,setCurrentPassword]=useState(''),[newPassword,setNewPassword]=useState(''),[confirmPassword,setConfirmPassword]=useState('');
 const [error,setError]=useState(''),[message,setMessage]=useState('');
 const [nativeSettingsSection,setNativeSettingsSection]=useState('');
 const [desktopSettingsTab,setDesktopSettingsTab]=useState('Tabs');
 const [wideSettingsLayout,setWideSettingsLayout]=useState(()=>!isNativeAndroidApp()&&window.matchMedia('(min-width: 761px)').matches);
 useEffect(()=>{if(isNativeAndroidApp())return undefined;const media=window.matchMedia('(min-width: 761px)'),update=()=>setWideSettingsLayout(media.matches);update();media.addEventListener?.('change',update);return()=>media.removeEventListener?.('change',update);},[]);
 useEffect(()=>{setName(user?.name||'');setPhoto(user?.avatarDataUrl||'');},[user?.name,user?.avatarDataUrl]);
 async function choosePhoto(file){
  if(!file)return;
  setError('');setMessage('');
  if(!file.type.startsWith('image/')){setError('Choose an image file.');return;}
  if(file.size>10*1024*1024){setError('Choose an image smaller than 10 MB.');return;}
  setPhotoBusy(true);const url=URL.createObjectURL(file);
  try{
   const image=new Image();const loaded=new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('Could not read this photo.'));});image.src=url;if(image.decode)await image.decode();else await loaded;
   const scale=Math.min(1,512/Math.max(image.naturalWidth,image.naturalHeight));
   const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
   canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
   let data=canvas.toDataURL('image/webp',0.78);
   if(data.length>1150000)data=canvas.toDataURL('image/jpeg',0.62);
   if(data.length>1200000)throw new Error('This photo is too detailed to save. Choose a smaller image.');
   setPhoto(data);
  }catch(photoError){setError(photoError.message||'Could not read this photo.');}
  finally{URL.revokeObjectURL(url);setPhotoBusy(false);}
 }
 async function saveProfile(event){
  event.preventDefault();setProfileBusy(true);setError('');setMessage('');
  try{const result=await api('/me',{method:'PATCH',body:JSON.stringify({name,avatarDataUrl:photo})});onUserUpdated(result.user);setMessage('Profile updated.');}
  catch(saveError){setError(saveError.message||'Could not update your profile.');}
  finally{setProfileBusy(false);}
 }
 async function updatePassword(event){
  event.preventDefault();setError('');setMessage('');
  if(newPassword!==confirmPassword){setError('The new passwords do not match.');return;}
  setPasswordBusy(true);
  try{const result=await api('/me/password',{method:'POST',body:JSON.stringify({currentPassword,newPassword})});setCurrentPassword('');setNewPassword('');setConfirmPassword('');setMessage(result.message||'Password updated.');}
  catch(passwordError){setError(passwordError.message||'Could not update your password.');}
  finally{setPasswordBusy(false);}
 }
 return <div className="account-settings-page">
  <Header eyebrow="ACCOUNT" title="Settings" sub="Manage the profile details and sign-in security for your RECORD account."/>
  {error&&<div className="watchlist-error" role="alert">{error}</div>}{message&&<div className="settings-success" role="status">{message}</div>}
  {isNativeAndroidApp()?<>
   {!nativeSettingsSection&&<>
   <NativeSettingsHub>
    <NativeSettingsTile title="Appearance" description="Theme and app layout" icon={Moon} onClick={()=>setNativeSettingsSection('appearance')} active={nativeSettingsSection==='appearance'}/>
    <NativeSettingsTile title="Notifications & preferences" description="Alerts, display and app behaviour" icon={Bell} onClick={()=>setNativeSettingsSection('preferences')} active={nativeSettingsSection==='preferences'}/>
    <NativeSettingsTile title="Market connection" description="FYERS live market data and lots" icon={Activity} onClick={()=>setNativeSettingsSection('market')} active={nativeSettingsSection==='market'}/>
    <NativeSettingsTile title="App updates" description="Check for the latest RECORD version" icon={RefreshCw} onClick={()=>setNativeSettingsSection('updates')} active={nativeSettingsSection==='updates'}/>
    <NativeSettingsTile title="Security & app lock" description="Biometric unlock and password" icon={ShieldCheck} onClick={()=>setNativeSettingsSection('security')} active={nativeSettingsSection==='security'}/>
    <NativeSettingsTile title="Profile details" description="Name, photo and account ID" icon={Camera} onClick={()=>setNativeSettingsSection('profile')} active={nativeSettingsSection==='profile'}/>
   </NativeSettingsHub>
   </>}
   {nativeSettingsSection&&<div className="native-settings-detail">
    <button className="native-settings-back" type="button" onClick={()=>setNativeSettingsSection('')}><ChevronLeft size={17}/> All settings</button>
    {nativeSettingsSection==='appearance'&&<NativeSettingsCard title="Appearance" description="Choose how RECORD looks and how it fits your screen." icon={Moon}><ThemeSettings theme={theme} onThemeChange={onThemeChange}/><div className="native-settings-subsection"><InterfaceModeSettings mode={interfaceMode} onChange={onInterfaceModeChange}/></div></NativeSettingsCard>}
    {nativeSettingsSection==='preferences'&&<NativeSettingsCard title="Notifications & preferences" description="Manage notifications, install experience, full-screen mode and futures lot preferences." icon={Bell}><React.Suspense fallback={<div className="panel page-loading" role="status"><span className="loading-ring"/>Loading preferences…</div>}><AutomationSettings lotOverrides={lotOverrides} onLotOverridesChange={onLotOverridesChange} pwa={pwa}/></React.Suspense></NativeSettingsCard>}
    {nativeSettingsSection==='market'&&<NativeSettingsCard title="Market connection" description="Manage FYERS live market data." icon={Activity}><React.Suspense fallback={<div className="panel page-loading" role="status"><span className="loading-ring"/>Loading FYERS settings…</div>}><FyersMarketDataSettings/></React.Suspense></NativeSettingsCard>}
    {nativeSettingsSection==='updates'&&<NativeSettingsCard title="App updates" description="Check and install official RECORD Android updates." icon={RefreshCw}><NativeAppUpdateCard/></NativeSettingsCard>}
    {nativeSettingsSection==='security'&&<NativeSettingsCard title="Security & app lock" description="Protect access to RECORD." icon={ShieldCheck}><MobileDeviceLockSettings pwa={pwa}/><form className="panel settings-card account-password-card" onSubmit={updatePassword}><div className="account-password-fields"><label>Current password<input type="password" autoComplete="current-password" required value={currentPassword} onChange={event=>setCurrentPassword(event.target.value)}/></label><label>New password<input type="password" autoComplete="new-password" minLength="8" required value={newPassword} onChange={event=>setNewPassword(event.target.value)}/></label><label>Confirm new password<input type="password" autoComplete="new-password" minLength="8" required value={confirmPassword} onChange={event=>setConfirmPassword(event.target.value)}/></label></div><div className="settings-save-row"><span>Use at least 8 characters.</span><button className="btn primary" disabled={passwordBusy}><KeyRound size={16}/>{passwordBusy?'Updating…':'Update password'}</button></div></form></NativeSettingsCard>}
    {nativeSettingsSection==='profile'&&<NativeSettingsCard title="Profile details" description="Update your display name and profile photo." icon={Camera}><form className="panel settings-card account-profile-card" onSubmit={saveProfile}><div className="account-profile-layout"><div className="account-photo-control"><UserAvatar user={{...user,name,avatarDataUrl:photo}} className="account-photo-preview"/><label className="btn subtle account-photo-button"><Camera size={16}/>{photoBusy?'Preparing photo…':'Change photo'}<input type="file" accept="image/*" disabled={photoBusy} onChange={event=>{choosePhoto(event.target.files?.[0]);event.target.value='';}}/></label>{photo&&<button className="text-btn" type="button" onClick={()=>setPhoto('')}>Remove photo</button>}</div><div className="account-profile-fields"><label>Full name<input required maxLength="80" value={name} onChange={event=>setName(event.target.value)}/></label><label>Email address<input value={user?.email||''} readOnly/><small>Email address is read-only.</small></label><label>Account ID<input value={user?.accountNumber||'—'} readOnly/></label></div></div><div className="settings-save-row"><span>Your profile photo is resized before it is saved to your account.</span><button className="btn primary" disabled={profileBusy||photoBusy||!name.trim()}><Save size={16}/>{profileBusy?'Saving…':'Save profile'}</button></div></form></NativeSettingsCard>}
   </div>}
  </>:wideSettingsLayout?<>
   <nav className="desktop-settings-tabs" aria-label="Settings sections" role="tablist">{['Tabs','Appearance','Market data','Lot sizes','Account'].map(tab=><button key={tab} type="button" role="tab" aria-selected={desktopSettingsTab===tab} className={desktopSettingsTab===tab?'active':''} onClick={()=>setDesktopSettingsTab(tab)}>{tab}</button>)}</nav>
   <section className="desktop-settings-content" role="tabpanel">
    {desktopSettingsTab==='Tabs'&&<div className="desktop-tabs-settings"><InterfaceModeSettings mode={interfaceMode} onChange={onInterfaceModeChange}/><DesktopTabsSettings visibleTabs={visibleDesktopTabs} onChange={onDesktopTabsChange}/></div>}
    {desktopSettingsTab==='Appearance'&&<ThemeSettings theme={theme} onThemeChange={onThemeChange}/>}
    {desktopSettingsTab==='Market data'&&<React.Suspense fallback={<div className="panel page-loading" role="status"><span className="loading-ring"/>Loading FYERS settings…</div>}><FyersMarketDataSettings/></React.Suspense>}
    {desktopSettingsTab==='Lot sizes'&&<React.Suspense fallback={<div className="panel page-loading" role="status"><span className="loading-ring"/>Loading trading preferences…</div>}><AutomationSettings lotOverrides={lotOverrides} onLotOverridesChange={onLotOverridesChange} pwa={pwa}/></React.Suspense>}
    {desktopSettingsTab==='Account'&&<div className="desktop-account-settings-stack"><MobileDeviceLockSettings pwa={pwa}/><form className="panel settings-card account-profile-card" onSubmit={saveProfile}><div className="settings-card-heading"><div><span className="eyebrow">ACCOUNT PROFILE</span><h2>Profile details</h2><p>Update the name and photo shown in RECORD.</p></div></div><div className="account-profile-layout"><div className="account-photo-control"><UserAvatar user={{...user,name,avatarDataUrl:photo}} className="account-photo-preview"/><label className="btn subtle account-photo-button"><Camera size={16}/>{photoBusy?'Preparing photo…':'Change photo'}<input type="file" accept="image/*" disabled={photoBusy} onChange={event=>{choosePhoto(event.target.files?.[0]);event.target.value='';}}/></label>{photo&&<button className="text-btn" type="button" onClick={()=>setPhoto('')}>Remove photo</button>}</div><div className="account-profile-fields"><label>Full name<input required maxLength="80" value={name} onChange={event=>setName(event.target.value)}/></label><label>Email address<input value={user?.email||''} readOnly/><small>Email address is read-only.</small></label><label>Account ID<input value={user?.accountNumber||'—'} readOnly/></label></div></div><div className="settings-save-row"><span>Your profile photo is resized before it is saved to your account.</span><button className="btn primary" disabled={profileBusy||photoBusy||!name.trim()}><Save size={16}/>{profileBusy?'Saving…':'Save profile'}</button></div></form><form className="panel settings-card account-password-card" onSubmit={updatePassword}><div className="settings-card-heading"><div><span className="eyebrow">SECURITY</span><h2>Change password</h2></div></div><div className="account-password-fields"><label>Current password<input type="password" autoComplete="current-password" required value={currentPassword} onChange={event=>setCurrentPassword(event.target.value)}/></label><label>New password<input type="password" autoComplete="new-password" minLength="8" required value={newPassword} onChange={event=>setNewPassword(event.target.value)}/></label><label>Confirm new password<input type="password" autoComplete="new-password" minLength="8" required value={confirmPassword} onChange={event=>setConfirmPassword(event.target.value)}/></label></div><div className="settings-save-row"><span>Use at least 8 characters.</span><button className="btn primary" disabled={passwordBusy}><KeyRound size={16}/>{passwordBusy?'Updating…':'Update password'}</button></div></form></div>}
   </section>
  </>:<>
   <InterfaceModeSettings mode={interfaceMode} onChange={onInterfaceModeChange}/><ThemeSettings theme={theme} onThemeChange={onThemeChange}/><MobileDeviceLockSettings pwa={pwa}/>
   <React.Suspense fallback={<div className="panel page-loading" role="status"><span className="loading-ring"/>Loading market settings…</div>}><FyersMarketDataSettings/><AutomationSettings lotOverrides={lotOverrides} onLotOverridesChange={onLotOverridesChange} pwa={pwa}/></React.Suspense>
  </>}
 </div>;
}
function NativeAppUpdateCard(){
 const [state,setState]=useState({checking:false,installing:false,latest:null,error:'',done:false,message:''});
 const [installed,setInstalled]=useState({versionName:'1.14',versionCode:15});
 useEffect(()=>{
  let active=true;
  (async()=>{try{const {RecordAppUpdater}=await import('./native/androidShell.js');const version=await RecordAppUpdater.getInstalledVersion();if(active&&version?.versionCode)setInstalled({versionName:version.versionName||'Unknown',versionCode:Number(version.versionCode)});}catch{}})();
  return()=>{active=false;};
 },[]);
 if(!isNativeAndroidApp())return null;
 async function checkForUpdate(){
  setState({checking:true,installing:false,latest:null,error:'',done:false,message:''});
  try{
   const {RecordAppUpdater}=await import('./native/androidShell.js');
   let installedNow=installed;
   try{const actual=await withTimeout(RecordAppUpdater.getInstalledVersion(),6000,'Could not read the installed app version.');if(actual?.versionCode){installedNow={versionName:actual.versionName||installed.versionName,versionCode:Number(actual.versionCode)};setInstalled(installedNow);}}catch{}
   const latest=await fetchAndroidUpdateManifest();
   if(!Number.isFinite(Number(latest.versionCode))||!latest.versionName||!latest.apkUrl||!/^https:\/\/github\.com\//i.test(latest.apkUrl))throw new Error('The official update information is incomplete or invalid.');
   const available=Number(latest.versionCode)>installedNow.versionCode?latest:null;
   setState({checking:false,installing:false,latest:available,error:'',done:true,message:available?'':'You are using the latest RECORD version.'});
  }catch(error){setState({checking:false,installing:false,latest:null,error:error.message||'Update check failed.',done:false,message:''});}
 }
 async function downloadAndInstall(){
  if(!state.latest)return;
  setState(current=>({...current,installing:true,error:'',message:'Starting secure download inside RECORD…'}));
  try{
   const {RecordAppUpdater}=await import('./native/androidShell.js');
   const started=await RecordAppUpdater.downloadAndInstall({url:state.latest.apkUrl,fileName:'RECORD-'+state.latest.versionName+'.apk'});
   if(!started?.downloadId)throw new Error('Android did not start the APK download.');
   for(let attempt=0;attempt<360;attempt++){
    await new Promise(resolve=>setTimeout(resolve,1500));
    const progress=await RecordAppUpdater.checkDownloadStatus({downloadId:String(started.downloadId)});
    if(progress.status==='running'){
     setState(current=>({...current,installing:true,message:progress.progress>=0?'Downloading update inside RECORD… '+progress.progress+'%':'Downloading update inside RECORD…'}));
     continue;
    }
    if(progress.status==='failed')throw new Error('Android download failed (error '+progress.reason+'). Check your internet connection and try again.');
    if(progress.status==='permission_required')throw new Error('Allow RECORD to install unknown apps in Android settings, return to RECORD, then tap Download & Install again. The APK is already downloaded.');
    if(progress.status==='installer_opened'){
     setState(current=>({...current,installing:false,message:'Download complete. Android installer is open. Confirm Install, then tap Open.'}));
     return;
    }
   }
   throw new Error('The download is taking too long. Check the RECORD app update notification before retrying.');
  }catch(error){setState(current=>({...current,installing:false,error:error.message||'Could not complete the in-app update.',message:''}));}
 }
 return <section className="panel settings-card native-app-update-card" aria-labelledby="native-app-update-title">
  <div className="settings-card-heading"><div><span className="eyebrow">RECORD ANDROID</span><h2 id="native-app-update-title">App updates</h2><p>Check and install official RECORD updates inside the app.</p></div><span className="settings-security-icon"><RefreshCw size={19}/></span></div>
  <div className="native-app-version-row"><span>INSTALLED VERSION</span><strong>RECORD {installed.versionName} · CODE {installed.versionCode}</strong></div>
  {state.done&&!state.latest&&<p className="native-app-update-status" role="status">{state.message||'You are using the latest RECORD version.'}</p>}
  {state.latest&&<div className="native-update-release"><b>RECORD {state.latest.versionName} is available</b><p>{state.latest.changelog||'Performance and stability improvements.'}</p><button className="btn primary" type="button" onClick={downloadAndInstall} disabled={state.installing}><Download size={15}/>{state.installing?'Downloading…':'Download & Install'}</button><small>The APK downloads inside RECORD. Android will ask you to confirm installation.</small></div>}
  {state.message&&state.latest&&<p className="native-app-update-status" role="status">{state.message}</p>}
  {state.error&&<p className="native-app-update-status error" role="alert">{state.error}</p>}
  <div className="settings-save-row"><span>Updates apply to the Android app only; your website and PWA are not rebuilt.</span><button className="btn subtle" type="button" onClick={checkForUpdate} disabled={state.checking||state.installing}><RefreshCw size={15} className={state.checking?'spin':''}/>{state.checking?'Checking…':'Check for updates'}</button></div>
 </section>;
}
function InterfaceModeSettings({mode,onChange}){
 const options=[['mobile','Mobile interface','Keep the current phone layout and navigation.'],['laptop','Laptop interface','Use the denser laptop style, reshaped to fit your phone screen.']];
 return <section className="panel theme-settings interface-mode-settings"><div className="settings-card-heading"><div><span className="eyebrow">LAYOUT</span><h2>Switch UI</h2><p>Choose how RECORD is arranged on this device. Your choice is saved here.</p></div></div><div className="theme-choice-list interface-mode-list" role="group" aria-label="Switch user interface">{options.map(([value,label,description])=><button key={value} type="button" aria-pressed={mode===value} className={`theme-choice${mode===value?' selected':''}`} onClick={()=>onChange(value)}><span className="theme-choice-icon">{value==='laptop'?<LayoutDashboard size={17}/>:<Activity size={17}/>}</span><span><b>{label}</b><small>{description}</small></span><i aria-hidden="true">{mode===value?'✓':''}</i></button>)}</div></section>;
}
function ThemeSettings({theme,onThemeChange}){
 const options=isNativeAndroidApp()?[['dark','True black',Moon,'Pure black backgrounds inspired by Kite, with clear contrast and green market accents.'],['light','White',Sun,'Clean white background with dark text.']]:[['dark','Navy',Moon,'The demo palette: navy surfaces, amber controls, and green/red trading results.'],['black','Pure black',Moon,'The demo’s black palette with matching amber, green, and red colors.'],['light','Light',Sun,'The demo’s light palette with matching market colors.']];
 return <section className="panel theme-settings"><div className="settings-card-heading"><div><span className="eyebrow">APPEARANCE</span><h2>Color theme</h2><p>{isNativeAndroidApp()?'Your choice is saved on this device and applies across the RECORD app.':'Your choice is saved to your account and applies across website pages.'}</p></div></div><div className="theme-choice-list" role="group" aria-label="Color theme">{options.map(([value,label,Icon,description])=><button key={value} type="button" aria-pressed={theme===value} className={`theme-choice${theme===value?' selected':''}`} onClick={()=>onThemeChange(value)}><span className="theme-choice-icon"><Icon size={17}/></span><span><b>{label}</b><small>{description}</small></span><i aria-hidden="true">{theme===value?'✓':''}</i></button>)}</div></section>;
}
function AuthScreen({onAuthenticated}){
 const [mode,setMode]=useState('login'),[step,setStep]=useState('details'),[name,setName]=useState(''),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[code,setCode]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 async function submit(e){e.preventDefault();setBusy(true);setError('');setMessage('');try{
  if(step==='details'&&mode==='signup'){const r=await api('/auth/signup/request-otp',{method:'POST',body:JSON.stringify({name,email,password})});setMessage(r.message);setStep('otp');}
  else if(step==='details'&&mode==='login'){const r=await api('/auth/login',{method:'POST',body:JSON.stringify({email,password})});onAuthenticated(r);}
  else if(step==='details'&&mode==='forgot'){const r=await api('/auth/password/request-otp',{method:'POST',body:JSON.stringify({email})});setMessage(r.message);setStep('reset');}
  else if(step==='otp'&&mode==='signup'){const r=await api('/auth/signup/verify',{method:'POST',body:JSON.stringify({email,code})});onAuthenticated(r);}
  else if(step==='reset'){const r=await api('/auth/password/reset',{method:'POST',body:JSON.stringify({email,code,password})});setMessage(r.message);setMode('login');setStep('details');setCode('');setPassword('');}
 }catch(err){setError(err.message);}finally{setBusy(false);}}
 function changeMode(m){setMode(m);setStep('details');setError('');setMessage('');setCode('');}
 return <div className="auth-screen"><div className="auth-card"><div className="auth-brand"><div className="brand-mark">R</div><div><b>RECORD</b><small>YOUR PRIVATE TRADING JOURNAL</small></div></div><div className="auth-intro"><div className="eyebrow">SECURE WORKSPACE</div><h1>{mode==='signup'?'Create your account':mode==='forgot'?'Reset your password':step==='otp'?'Verify your email':'Welcome back'}</h1><p>{mode==='signup'?'Create a private space for your plans, trades and learning.':mode==='forgot'?'We will send a one-time code to your registered email.':step==='otp'?'Enter the 6-digit code sent to your email address.':'Sign in to access your personal trading records.'}</p></div>
 <form onSubmit={submit}>{step==='details'&&<>{mode==='signup'&&<label>Full name<input required value={name} onChange={e=>setName(e.target.value)} placeholder="Your name" maxLength="80"/></label>}<label>Email address<input required type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email"/></label>{mode!=='forgot'&&<label>Password<input required type="password" minLength="8" value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters" autoComplete={mode==='signup'?'new-password':'current-password'}/></label>}{mode==='login'&&<button type="button" className="auth-link forgot-link" onClick={()=>changeMode('forgot')}>Forgot password?</button>}</>}
 {step==='otp'&&<><label>Verification code<input required inputMode="numeric" pattern="[0-9]{6}" maxLength="6" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} placeholder="6-digit email code" autoFocus/></label><p className="auth-hint">Sent to <b>{email}</b>. The code expires in 10 minutes.</p></>}
 {step==='reset'&&<><label>Verification code<input required inputMode="numeric" pattern="[0-9]{6}" maxLength="6" value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} placeholder="6-digit email code"/></label><label>New password<input required type="password" minLength="8" value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"/></label></>}
 {error&&<div className="auth-error">{error}</div>}{message&&<div className="auth-success">{message}</div>}<button className="btn primary auth-submit" disabled={busy}>{busy?'Please wait…':step==='otp'?'Verify & continue':step==='reset'?'Update password':mode==='signup'?'Send verification code':mode==='forgot'?'Send reset code':'Log in'} <span>→</span></button></form>
 <div className="auth-bottom">{step!=='details'?<button className="auth-link" onClick={()=>{setStep('details');setCode('');setError('');}}>← Back</button>:mode==='login'?<span>New to RECORD? <button className="auth-link" onClick={()=>changeMode('signup')}>Create account</button></span>:<span>Already have an account? <button className="auth-link" onClick={()=>changeMode('login')}>Log in</button></span>}</div><div className="auth-secure"><LockKeyhole size={14}/> Passwords are securely hashed. Email OTP is required for new account verification.</div></div></div>
}
function ThemePicker({theme,onThemeChange}){
 const [open,setOpen]=useState(false);
 const rootRef=useRef(null);
 useEffect(()=>{
  if(!open)return undefined;
  const onPointerDown=event=>{if(!rootRef.current?.contains(event.target))setOpen(false);};
  const onKeyDown=event=>{if(event.key==='Escape')setOpen(false);};
  document.addEventListener('pointerdown',onPointerDown);
  document.addEventListener('keydown',onKeyDown);
  return()=>{document.removeEventListener('pointerdown',onPointerDown);document.removeEventListener('keydown',onKeyDown);};
 },[open]);
 const choices=[['light','Light theme','The demo’s light surfaces and market colors'],['black','Pure black theme','The demo’s black surfaces with amber accents'],['dark','Navy theme','The demo’s navy surfaces and amber accents']];
 return <div className="theme-picker" ref={rootRef}>
  <button className="icon-btn theme-toggle" type="button" aria-haspopup="menu" aria-expanded={open} onClick={()=>setOpen(value=>!value)} title="Choose theme" aria-label="Choose theme">{theme==='light'?<Moon size={18}/>:<Sun size={18}/>}</button>
  {open&&<div className="theme-picker-menu" role="menu" aria-label="Choose color theme">{choices.map(([value,label,description])=><button key={value} type="button" role="menuitemradio" aria-checked={theme===value} className={`theme-picker-option${theme===value?' selected':''}`} onClick={()=>{onThemeChange(value);setOpen(false);}}><i className={`theme-picker-swatch ${value}`}/><span><b>{label}</b><small>{description}</small></span>{theme===value&&<Check size={16}/>}</button>)}</div>}
 </div>;
}
function Header({eyebrow,title,sub,action}){return <div className="page-head"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{sub}</p></div>{action}</div>}
function Stat({label,value,sub,icon:Icon,tone='neutral',onClick}){const Tag=onClick?'button':'div';return <Tag className={`stat-card ${onClick?'interactive-stat':''}`} onClick={onClick} type={onClick?'button':undefined} aria-haspopup={onClick?'dialog':undefined}><div className="stat-top"><span>{label}</span><span className={'stat-icon '+tone}><Icon size={18}/></span></div><strong>{value}</strong><small>{sub}</small>{onClick&&<span className="stat-action-hint">View weekly & monthly results</span>}</Tag>}
function DashboardHeroCandles(){
 const [visibleCount,setVisibleCount]=useState(1);
 const candles=[
  {open:100,close:80,high:69,low:112,up:true},{open:78,close:91,high:70,low:103,up:false},
  {open:91,close:67,high:58,low:101,up:true},{open:65,close:76,high:53,low:91,up:false},
  {open:76,close:55,high:45,low:88,up:true},{open:52,close:64,high:40,low:73,up:false},
  {open:64,close:43,high:34,low:78,up:true},{open:41,close:51,high:28,low:61,up:false}
 ];
 useEffect(()=>{const timer=window.setInterval(()=>setVisibleCount(count=>count>=candles.length?1:count+1),5000);return()=>window.clearInterval(timer);},[]);
 const points=candles.slice(0,visibleCount).map((candle,index)=>`${45+index*56},${candle.close}`).join(' ');
 return <svg className="dashboard-hero-chart" viewBox="0 0 500 140" preserveAspectRatio="none" aria-hidden="true">
  <polyline points={points} className="dashboard-hero-price-line"/>
  {candles.map((candle,index)=>{const x=45+index*56, bodyTop=Math.min(candle.open,candle.close), bodyHeight=Math.max(8,Math.abs(candle.open-candle.close));return <g key={index} className={`dashboard-hero-candle ${candle.up?'up':'down'}`} style={{opacity:index<visibleCount?1:0,transform:index<visibleCount?'translateY(0)':'translateY(7px)'}}><line x1={x+7} y1={candle.high} x2={x+7} y2={candle.low} className="dashboard-hero-wick"/><rect x={x} y={bodyTop} width="14" height={bodyHeight} rx="2" className="dashboard-hero-body"/></g>;})}
 </svg>;
}
function LaptopRecentTrades({rows,onOpenHistory,limit=5,onLimitChange}){const safeLimit=Math.min(100,Math.max(1,Number(limit)||5));const recent=useMemo(()=>rows.filter(row=>row.outcome!=='No Trade'&&Number.isFinite(Number(row.pnl))).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))).slice(0,safeLimit),[rows,safeLimit]);return <section className="panel laptop-recent-panel"><div className="laptop-recent-heading"><h2>Recent trades</h2><label className="laptop-recent-limit">Show last <input aria-label="Number of recent trades to show" type="number" min="1" max="100" value={safeLimit} onChange={event=>onLimitChange?.(Math.min(100,Math.max(1,Number(event.target.value)||1)))}/></label><button type="button" className="laptop-text-action" onClick={onOpenHistory}>View history <ArrowUpRight size={14}/></button></div>{recent.length?<div className="laptop-recent-scroll"><table><thead><tr><th>Date</th><th>Stock</th><th>Source</th><th>P&amp;L</th></tr></thead><tbody>{recent.map((row,index)=><tr key={`${row.source}-${row.symbol}-${row.date}-${index}`}><td>{new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',day:'2-digit',month:'short'}).format(new Date(`${row.date}T12:00:00+05:30`))}</td><td><b>{row.symbol||row.name}</b></td><td>{row.source}</td><td className={Number(row.pnl)>0?'positive':Number(row.pnl)<0?'negative':''}>{money(Number(row.pnl))}</td></tr>)}</tbody></table></div>:<div className="laptop-recent-empty">Completed trades will appear here.</div>}</section>}
function LaptopInsightsPage({trades=[],weeklyTrades=[]}){
 const [stocks,setStocks]=useState([]),[sheets,setSheets]=useState([]),[options,setOptions]=useState([]),[source,setSource]=useState('All sources'),[from,setFrom]=useState(''),[to,setTo]=useState('');
 useEffect(()=>{let active=true;(async()=>{const [w,s,o]=await Promise.allSettled([api('/watchlist-backup'),api('/sheets'),api('/options')]);if(!active)return;if(w.status==='fulfilled')setStocks((w.value.watchlists||[]).flatMap(list=>(list.items||[]).map(item=>({...item,date:list.tradingDate||item.date}))));if(s.status==='fulfilled')setSheets(s.value.entries||[]);if(o.status==='fulfilled')setOptions(o.value.entries||[]);})();return()=>{active=false};},[]);
 const rows=useMemo(()=>performanceRows(trades,stocks,sheets,options,weeklyTrades).filter(row=>row.pnl!==null&&row.pnl!==undefined&&Number.isFinite(Number(row.pnl))&&row.outcome!=='No Trade'),[trades,stocks,sheets,options,weeklyTrades]);
 const selected=rows.filter(row=>(source==='All sources'||row.source===source)&&(!from||row.date>=from)&&(!to||row.date<=to));
 const profit=selected.reduce((sum,row)=>sum+Math.max(0,Number(row.pnl)||0),0),loss=selected.reduce((sum,row)=>sum+Math.max(0,-(Number(row.pnl)||0)),0),winners=selected.filter(row=>Number(row.pnl)>0),losers=selected.filter(row=>Number(row.pnl)<0);
 const best=[...selected].sort((a,b)=>Number(b.pnl)-Number(a.pnl))[0],worst=[...selected].sort((a,b)=>Number(a.pnl)-Number(b.pnl))[0];
 return <div className="laptop-insights-page"><Header eyebrow="" title="Insights" sub="Your trading performance, clearly organised."/><section className="laptop-insights-filters panel"><label>Source<select value={source} onChange={event=>setSource(event.target.value)}>{['All sources','Stock','Sheets','Options','Weekly'].map(value=><option key={value}>{value}</option>)}</select></label><label>From<input type="date" value={from} onChange={event=>setFrom(event.target.value)}/></label><label>To<input type="date" value={to} onChange={event=>setTo(event.target.value)}/></label><button type="button" onClick={()=>{setSource('All sources');setFrom('');setTo('');}}>Clear filters</button></section><div className="laptop-insights-tiles">{[['Total profit',money(profit),'positive',`${winners.length} profitable results`],['Total loss',money(loss),'negative',`${losers.length} loss results`],['Biggest profit',best&&Number(best.pnl)>0?money(best.pnl):money(0),'positive',best?.symbol||'No profitable result yet'],['Biggest loss',worst&&Number(worst.pnl)<0?money(Math.abs(worst.pnl)):money(0),'negative',worst?.symbol||'No loss result yet']].map(([label,value,tone,hint])=><article key={label} className="panel"><span>{label}</span><strong className={tone}>{value}</strong><small>{hint}</small></article>)}</div><DashboardOverview rows={selected} date={today()} view="chart" onOpenCalendar={()=>{}}/><section className="panel laptop-insights-table"><div className="laptop-recent-heading"><h2>Result details</h2><span>{selected.length} completed results</span></div>{selected.length?<div className="table-wrap"><table><thead><tr><th>Date</th><th>Stock</th><th>Source</th><th>Entry</th><th>Exit</th><th>Quantity</th><th>P&amp;L</th></tr></thead><tbody>{[...selected].sort((a,b)=>String(b.date).localeCompare(String(a.date))).map((row,index)=><tr key={`${row.source}-${row.symbol}-${row.date}-${index}`}><td>{displayIndiaDate(row.date)}</td><td><b>{row.symbol||row.name}</b></td><td>{row.source}</td><td>{row.entry?money(row.entry):'—'}</td><td>{row.exit?money(row.exit):'—'}</td><td>{row.quantity||'—'}</td><td className={row.pnl>=0?'positive':'negative'}>{money(row.pnl)}</td></tr>)}</tbody></table></div>:<div className="laptop-recent-empty">No completed results match these filters yet.</div>}</section></div>;
}
function LaptopToolsPage(){
 const [capital,setCapital]=useState(100000),[risk,setRisk]=useState(1),[entry,setEntry]=useState(500),[stop,setStop]=useState(490),[target,setTarget]=useState(530),[checks,setChecks]=useState({});
 const gap=Math.abs(Number(entry)-Number(stop)),quantity=gap>0&&Number(entry)>0?Math.min(Math.floor(Number(capital)*Number(risk)/100/gap),Math.floor(Number(capital)/Number(entry))):0,lossAtStop=quantity*gap,profitAtTarget=quantity*Math.abs(Number(target)-Number(entry));
 return <div className="laptop-tools-page"><Header eyebrow="" title="Trading tools" sub="Plan position size and review your checklist before recording a trade."/><div className="laptop-tools-grid"><section className="panel"><div className="laptop-recent-heading"><h2>Position size calculator</h2><span>Cash trade · before charges</span></div><div className="laptop-tools-fields">{[['capital','Capital (₹)',capital,setCapital],['risk','Risk per trade (%)',risk,setRisk],['entry','Entry price',entry,setEntry],['stop','Stop loss',stop,setStop],['target','Target price',target,setTarget]].map(([key,label,value,setter])=><label key={key}>{label}<input type="number" min="0" step="any" value={value} onChange={event=>setter(event.target.value)}/></label>)}</div><div className="laptop-tools-result"><strong>{quantity.toLocaleString('en-IN')} shares</strong><div><span>Loss at stop</span><b className="negative">{money(lossAtStop)}</b></div><div><span>Gain at target</span><b className="positive">{money(profitAtTarget)}</b></div><div><span>Reward to risk</span><b>{gap?(Math.abs(Number(target)-Number(entry))/gap).toFixed(2):'—'}</b></div></div></section><section className="panel"><h2>Before you trade</h2><div className="laptop-tools-checklist">{['Stop loss is decided','Risk is within my limit','Trade is on my watchlist','I am not chasing a loss'].map((label,index)=><label key={label}><span><b>{label}</b><small>Check this item when you have reviewed it.</small></span><input type="checkbox" checked={Boolean(checks[index])} onChange={event=>setChecks(current=>({...current,[index]:event.target.checked}))}/></label>)}</div></section></div></div>;
}
function LaptopDashboard({pnlRows,lifetime,historyLoading,historyError,date,marketHolidays,userName,todayCounts,nextSession,recentTradeLimit,onRecentTradeLimitChange,onWatchlistAction,onManageHolidays,onOpenSettings,onOpenChart,onAddTrade,onOpenSheets,onOpenHistory,onOpenMarket,onOpenCalendar,onOpenTrades,onShowLifetime,onShowToday}){
 const hour=Number(new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',hourCycle:'h23'}).format(new Date()));
 const greeting=hour<12?'morning':hour<17?'afternoon':'evening';
 const monthLabel=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',month:'long',year:'numeric'}).format(new Date(`${date}T12:00:00+05:30`));
 const todayPnl=pnlRows.filter(row=>row.date===date&&row.pnl!==null&&row.pnl!==undefined&&Number.isFinite(Number(row.pnl))).reduce((sum,row)=>sum+Number(row.pnl),0);
 const bestTrade=pnlRows.filter(row=>Number.isFinite(Number(row.pnl))&&Number(row.pnl)>0).sort((a,b)=>Number(b.pnl)-Number(a.pnl))[0];
 return <div className="record-dashboard dashboard-home laptop-dashboard">
  <Header eyebrow="" title={`Good ${greeting}, ${firstName(userName||'Trader')}`} sub={`${monthLabel} performance`} action={<MarketWallClock/>}/>
  <section className="laptop-demo-tiles" aria-label="Today and market summary">
   <button type="button" className="panel laptop-demo-tile" onClick={onShowToday}><span>Today’s realised P&amp;L</span><strong className={todayPnl>=0?'positive':'negative'}>{money(todayPnl)}</strong><small>All recorded sources · {todayCounts.planned} stocks planned</small></button>
   <DashboardMarketData onOpenSettings={onOpenSettings} onOpenChart={onOpenChart} onOpenTrades={onOpenTrades} desktopCompact/>
  </section>
  <nav className="laptop-demo-actions" aria-label="Quick actions">
   <button type="button" onClick={()=>onWatchlistAction('today')}>Today’s stocks</button>
   <button type="button" className="primary" onClick={()=>onWatchlistAction('tomorrow')}>Add stock for {nextSession||displayIndiaDate(nextMarketDate(date))}</button>
  </nav>
  <section className="laptop-dashboard-hero">
   <article className="panel laptop-summary-panel">
    <div className="laptop-summary-label">All-time net realised P&amp;L</div>
    <button type="button" className={`laptop-summary-value ${lifetime.net>=0?'positive':'negative'}`} onClick={onShowLifetime}>{money(lifetime.net)}</button>
    <div className="laptop-summary-facts"><div><span>All-time win rate</span><b>{lifetime.winRate.toFixed(1)}%</b></div><div><span>Wins / losses</span><b>{lifetime.wins} / {lifetime.losses}</b></div><div><span>Best trade</span><b className="positive">{bestTrade?money(Number(bestTrade.pnl)):'—'}</b></div></div>
    <small className="laptop-summary-note">{historyError||(historyLoading?'Loading your complete trading history…':'Across trades, watchlists, Sheets, Options and Weekly Trade')}</small>
   </article>
   <DashboardOverview rows={pnlRows} date={date} holidays={marketHolidays} onOpenCalendar={onOpenCalendar} view="chart"/>
  </section>
  <section className="laptop-dashboard-two"><DashboardOverview rows={pnlRows} date={date} holidays={marketHolidays} onOpenCalendar={onOpenCalendar} view="calendar"/><LaptopRecentTrades rows={pnlRows} onOpenHistory={onOpenHistory} limit={recentTradeLimit} onLimitChange={onRecentTradeLimitChange}/></section>
 </div>
}
function Dashboard({trades,weeklyTrades=[],nativeApp=false,userName='',date,recentTradeLimit=5,onRecentTradeLimitChange,onWatchlistAction,onManageHolidays,onOpenSettings,onOpenChart,onAddTrade,onOpenSheets,onOpenHistory,onOpenMarket,onOpenCalendar,onOpenWeekly,onOpenMore,onOpenTrades}){
 const [todayCounts,setTodayCounts]=useState({planned:0,pending:0});
 const [nextSession,setNextSession]=useState('');
 const [marketHolidays,setMarketHolidays]=useState([]);
 const [plannedStocks,setPlannedStocks]=useState(()=>{try{return nativeApp?JSON.parse(localStorage.getItem('record-dashboard-cache')||'{}').plannedStocks||[]:[];}catch{return [];}});
 const [sheetEntries,setSheetEntries]=useState(()=>{try{return nativeApp?JSON.parse(localStorage.getItem('record-dashboard-cache')||'{}').sheetEntries||[]:[];}catch{return [];}}),[optionEntries,setOptionEntries]=useState(()=>{try{return nativeApp?JSON.parse(localStorage.getItem('record-dashboard-cache')||'{}').optionEntries||[]:[];}catch{return [];}});
 const [historyLoading,setHistoryLoading]=useState(()=>{try{return !(nativeApp&&localStorage.getItem('record-dashboard-cache'));}catch{return true;}});
 const [historyError,setHistoryError]=useState('');
 const [showPnlBreakdown,setShowPnlBreakdown]=useState(false);
 const [showTodayPnl,setShowTodayPnl]=useState(false);
 const [wideViewport,setWideViewport]=useState(()=>!nativeApp&&window.matchMedia('(min-width: 761px)').matches);
 useEffect(()=>{if(nativeApp)return undefined;const media=window.matchMedia('(min-width: 761px)');const update=()=>setWideViewport(media.matches);update();media.addEventListener?.('change',update);return()=>media.removeEventListener?.('change',update);},[nativeApp]);
 const pnlRows=useMemo(()=>performanceRows(trades,plannedStocks,sheetEntries,optionEntries,weeklyTrades),[trades,plannedStocks,sheetEntries,optionEntries,weeklyTrades]);
 useEffect(()=>{if(!nativeApp)return;try{localStorage.setItem('record-dashboard-cache',JSON.stringify({plannedStocks,sheetEntries,optionEntries,savedAt:Date.now()}));}catch{/* Keep the latest in-memory dashboard when device storage is full. */}},[nativeApp,plannedStocks,sheetEntries,optionEntries]);
 const lifetime=useMemo(()=>rangePerformance(pnlRows,{start:'0000-01-01',end:'9999-12-31'}),[pnlRows]);
 const todayPerformance=useMemo(()=>rangePerformance(pnlRows,{start:date,end:date}),[pnlRows,date]);
 useEffect(()=>{
  let active=true;
  const loadHistory=async(initial=false)=>{
   if(initial)setHistoryLoading(true);
   const [watchlistResult,sheetResult,optionResult]=await Promise.allSettled([api('/watchlist-backup'),api('/sheets'),api('/options')]);
   if(!active)return;
   const issues=[];
   if(watchlistResult.status==='fulfilled'){
    const lists=watchlistResult.value.watchlists||[];
    const items=lists.flatMap(list=>(list.items||[]).map(item=>({...item,watchlistId:list._id,watchlistName:list.name,watchlistStatus:list.status,date:list.tradingDate,tradingDate:list.tradingDate})));
    setPlannedStocks(items);
    const todayItems=items.filter(item=>item.tradingDate===indiaDate());
    setTodayCounts({planned:todayItems.length,pending:todayItems.filter(item=>!item.outcome||item.outcome==='Pending').length});
   }else issues.push('Watchlists');
   if(sheetResult.status==='fulfilled')setSheetEntries(sheetResult.value.entries||[]);else issues.push('Sheets');
   if(optionResult.status==='fulfilled')setOptionEntries(optionResult.value.entries||[]);else issues.push('Options');
   setHistoryError(issues.length?`Could not load ${issues.join(', ')}. P&L may be incomplete.`:'');
   if(initial)setHistoryLoading(false);
  };
  loadHistory(true);
  const refresh=()=>loadHistory(false);
  const interval=window.setInterval(refresh,60000);
  window.addEventListener('record:watchlists-refresh',refresh);
  window.addEventListener('record:change-saved',refresh);
  return()=>{active=false;window.clearInterval(interval);window.removeEventListener('record:watchlists-refresh',refresh);window.removeEventListener('record:change-saved',refresh);};
 },[date,trades]);
 useEffect(()=>{
  let active=true;
  const loadNextSession=async()=>{
   let holidays=[];
   try{const result=await api('/market-days');holidays=validNseHolidayEntries(result.days||[]);setMarketHolidays(holidays); }catch{setMarketHolidays([]);}
   const next=nextMarketDate(date,holidays.map(day=>day.date));
   if(active)setNextSession(displayIndiaDate(next));
  };
  loadNextSession();
  window.addEventListener('record:market-days-refresh',loadNextSession);
  return()=>{active=false;window.removeEventListener('record:market-days-refresh',loadNextSession);};
 },[date]);
 if(isNativeAndroidApp()) return <div className="record-dashboard kite-native-dashboard record-premium-dashboard">
  <DashboardMarketSession/>
  <DashboardMarketData onOpenSettings={onOpenSettings} onOpenChart={onOpenChart} onOpenTrades={onOpenTrades} onOpenWinRate={()=>setShowPnlBreakdown(true)} nativePremium openTradesCount={trades.filter(trade=>trade.status!=='Closed').length+plannedStocks.filter(item=>(item.tradingDate||item.date||'')<=date&&!['Win','Loss','No Trade'].includes(item.outcome)).length+optionEntries.filter(item=>(item.result||'Pending')==='Pending').length+sheetEntries.filter(item=>(item.result||'Pending')==='Pending').length+weeklyTrades.filter(item=>item.result==='Pending').length} winRate={lifetime.winRate}>
   <section className="premium-dashboard-hero">
    <div className="premium-dashboard-hero-copy"><span className="kite-overline">YOUR ACCOUNT</span><h1>Dashboard</h1><p>Your trading performance, market activity and plans in one place.</p></div>
    <DashboardHeroCandles/>
   </section>
   <nav className="premium-dashboard-actions" aria-label="Dashboard shortcuts">
    <button type="button" className="action-add action-connection" onClick={onOpenSettings}><span><Activity size={22}/></span><b>Connection</b></button>
    <button type="button" className="action-watch" onClick={()=>onWatchlistAction('tomorrow')}><span><Bookmark size={22}/></span><b>Watchlist</b></button>
    <button type="button" className="action-weekly" onClick={onOpenWeekly}><span><CalendarDays size={22}/></span><b>Weekly</b></button>
    <button type="button" className="action-analytics" onClick={()=>setShowPnlBreakdown(true)}><span><ChartNoAxesCombined size={22}/></span><b>Analytics</b></button>
    <button type="button" className="action-more" onClick={onOpenMore}><span><MoreHorizontal size={22}/></span><b>More</b></button>
   </nav>
  </DashboardMarketData>
  <section className="native-dashboard-details">
   <section className="kite-portfolio-card"><div className="kite-card-top"><span>NET REALIZED P&amp;L <i>ALL TIME</i></span><button type="button" onClick={()=>setShowPnlBreakdown(true)}>Details <ArrowUpRight size={14}/></button></div><strong className={lifetime.net>=0?'positive':'negative'}>{money(lifetime.net)}</strong><div className="kite-portfolio-foot"><span>{historyLoading?'Syncing account…':historyError||'Across trades, watchlists, Sheets & Options'}</span><span>{lifetime.totalTrades} closed trades</span></div></section>
   <section className="kite-metric-grid"><button type="button" onClick={()=>setShowPnlBreakdown(true)}><span>Win rate</span><b>{lifetime.winRate.toFixed(1)}%</b><small>{lifetime.wins} wins · {lifetime.losses} losses</small></button><button type="button" onClick={()=>setShowTodayPnl(true)}><span>Today's P&amp;L</span><b className={todayPerformance.net>=0?'positive':'negative'}>{money(todayPerformance.net)}</b><small>{todayPerformance.totalTrades} completed · {todayPerformance.noTrades} no trade</small></button></section>
   <section className="kite-section-heading"><div><span className="kite-overline">PERFORMANCE</span><h2>Trading overview</h2></div><button type="button" onClick={onOpenCalendar}>Calendar <ArrowUpRight size={14}/></button></section>
   <DashboardOverview rows={pnlRows} date={date} holidays={marketHolidays} onOpenCalendar={onOpenCalendar}/>
   <section className="kite-next-session"><div><span className="kite-overline">PLAN YOUR NEXT SESSION</span><h2>{nextSession||displayIndiaDate(nextMarketDate(date))}</h2><p>Prepare stocks before the market opens.</p></div><button type="button" onClick={()=>onWatchlistAction('tomorrow')}>Add stocks <ArrowUpRight size={16}/></button></section>
   <section className="kite-session-summary"><div><span>Today's watchlist</span><b>{todayCounts.planned}</b><small>{todayCounts.pending} pending</small></div><button type="button" onClick={()=>onWatchlistAction('today')}>View today's stocks <ArrowUpRight size={15}/></button></section>
   <section className="kite-holiday-row"><CalendarOff size={17}/><div><b>Market holidays</b><small>Maintain exchange holidays and session planning.</small></div><button type="button" onClick={onManageHolidays}>Manage</button></section>
  </section>
  {showPnlBreakdown&&<PnlPerformanceDialog rows={pnlRows} loading={historyLoading} onClose={()=>setShowPnlBreakdown(false)}/>}
  {showTodayPnl&&<PnlPerformanceDialog rows={pnlRows} loading={historyLoading} dailyDate={date} onClose={()=>setShowTodayPnl(false)}/>}
 </div>;
 if(wideViewport)return <><LaptopDashboard pnlRows={pnlRows} lifetime={lifetime} historyLoading={historyLoading} historyError={historyError} date={date} marketHolidays={marketHolidays} userName={userName} todayCounts={todayCounts} nextSession={nextSession} recentTradeLimit={recentTradeLimit} onRecentTradeLimitChange={onRecentTradeLimitChange} onWatchlistAction={onWatchlistAction} onManageHolidays={onManageHolidays} onOpenSettings={onOpenSettings} onOpenChart={onOpenChart} onAddTrade={onAddTrade} onOpenSheets={onOpenSheets} onOpenHistory={onOpenHistory} onOpenMarket={onOpenMarket} onOpenCalendar={onOpenCalendar} onOpenTrades={onOpenTrades} onShowLifetime={()=>setShowPnlBreakdown(true)} onShowToday={()=>setShowTodayPnl(true)}/>{showPnlBreakdown&&<PnlPerformanceDialog rows={pnlRows} loading={historyLoading} onClose={()=>setShowPnlBreakdown(false)}/>} {showTodayPnl&&<PnlPerformanceDialog rows={pnlRows} loading={historyLoading} dailyDate={date} onClose={()=>setShowTodayPnl(false)}/>}</>;
 return <div className="record-dashboard dashboard-home">
  <Header eyebrow="YOUR TRADING WORKSPACE" title="Dashboard" sub="A clear view of your performance, trades and plans for the trading day." action={<><DashboardHeroCandles/><MarketWallClock/></>}/>
  <DashboardMarketSession date={date} classic/>
  <DashboardMarketData onOpenSettings={onOpenSettings} onOpenChart={onOpenChart} onOpenTrades={onOpenTrades}/>
  <div className="stat-grid dashboard-stats"><Stat label="All-time net realized P&L" value={money(lifetime.net)} sub={historyError|| (historyLoading?'Loading complete account history…':`${lifetime.wins} wins · ${lifetime.losses} losses · trades, watchlists, Sheets & Options`)} icon={Wallet} tone={lifetime.net>=0?'green':'red'} onClick={()=>setShowPnlBreakdown(true)}/><Stat label="All-time win rate" value={lifetime.winRate.toFixed(1)+'%'} sub={historyError||`${lifetime.wins} wins · ${lifetime.losses} losses`} icon={Target} tone="blue"/><Stat label="Today realized P&L" value={money(todayPerformance.net)} sub={historyError|| (historyLoading?'Loading today’s results…':`${todayPerformance.totalTrades} completed · ${todayPerformance.noTrades} no trade`)} icon={CalendarDays} tone={todayPerformance.net>=0?'green':'red'} onClick={()=>setShowTodayPnl(true)}/></div>
  <DashboardOverview rows={pnlRows} date={date} holidays={marketHolidays} onOpenCalendar={onOpenCalendar}/>
  <nav className="dashboard-quick-actions" aria-label="Quick actions"><button type="button" className="quick-trade" onClick={onAddTrade}><span><Plus size={19}/></span><b>Add trade</b></button><button type="button" className="quick-watch" onClick={()=>onWatchlistAction('tomorrow')}><span><ListPlus size={19}/></span><b>Add to watchlist</b></button><button type="button" className="quick-today" onClick={()=>onWatchlistAction('today')}><span><CalendarDays size={19}/></span><b>Today’s stocks</b></button><button type="button" className="quick-sheets" onClick={onOpenSheets}><span><FileSpreadsheet size={19}/></span><b>Open Sheets</b></button><button type="button" className="quick-history" onClick={onOpenHistory}><span><History size={19}/></span><b>View history</b></button><button type="button" className="quick-market" onClick={onOpenMarket}><span><ChartNoAxesCombined size={19}/></span><b>Market overview</b></button></nav>
   <section className="dashboard-focus-grid" aria-label="Trading day shortcuts">
   <article className="dashboard-action-card plan-card"><div className="dashboard-card-icon"><CalendarDays size={25}/></div><div className="dashboard-card-copy"><span className="eyebrow">PLAN AHEAD</span><h2>Add Stock for Next Trading Day</h2><p>Build your watchlist and get tomorrow’s ideas ready before the market opens.</p><span className="next-session-date"><CalendarDays size={14}/> Next session · {nextSession||displayIndiaDate(nextMarketDate(date))}</span></div><button className="btn primary dashboard-card-button" onClick={()=>onWatchlistAction('tomorrow')}>Add Stocks <ArrowUpRight size={18}/></button></article>
    <article className="dashboard-action-card today-card"><div className="dashboard-card-icon today-icon"><CandlestickChart size={25}/></div><div className="dashboard-card-copy"><span className="eyebrow">TODAY’S SESSION</span><h2>Today’s Stocks</h2><p>Keep track of the stocks planned for today and the results you’ve recorded.</p></div><div className="today-counts"><div><strong>{todayCounts.planned}</strong><span>Planned</span></div><div><strong>{todayPerformance.totalTrades + todayPerformance.noTrades}</strong><span>Completed</span></div><div><strong>{todayCounts.pending}</strong><span>Pending</span></div></div><button className="btn subtle dashboard-card-button" onClick={()=>onWatchlistAction('today')}>View Today’s Stocks <ArrowUpRight size={18}/></button></article>
  </section>
  <section className="dashboard-holiday-shortcut"><div className="holiday-shortcut-icon"><CalendarOff size={18}/></div><div><b>Market holidays</b><span>Mark exchange holidays so next session planning stays accurate.</span></div><button className="btn subtle" type="button" onClick={onManageHolidays}>Manage holidays <ArrowUpRight size={16}/></button></section>
  {showPnlBreakdown&&<PnlPerformanceDialog rows={pnlRows} loading={historyLoading} onClose={()=>setShowPnlBreakdown(false)}/>}
  {showTodayPnl&&<PnlPerformanceDialog rows={pnlRows} loading={historyLoading} dailyDate={date} onClose={()=>setShowTodayPnl(false)}/>}
 </div>;
}
function PnlPerformanceDialog({rows,loading,onClose,dailyDate=''}){
  const [period,setPeriod]=useState('all'),[anchor,setAnchor]=useState(indiaDate()),[source,setSource]=useState('All');
  const [customStart,setCustomStart]=useState(''),[customEnd,setCustomEnd]=useState('');
  const range=useMemo(()=>{
    if(dailyDate)return {start:dailyDate,end:dailyDate};
    if(period==='all')return {start:'0000-01-01',end:'9999-12-31'};
    if(period==='custom')return {start:customStart||'0000-01-01',end:customEnd||'9999-12-31'};
    if(period==='month')return periodRange('month',anchor);
    if(period==='week')return periodRange('week',anchor);
    if(period==='previousMonth')return periodRange('month',shiftPeriod('month',anchor,-1));
    if(period==='year')return {start:`${anchor.slice(0,4)}-01-01`,end:`${anchor.slice(0,4)}-12-31`};
    return {start:anchor.slice(0,7)+'-01',end:anchor};
  },[dailyDate,period,anchor,customStart,customEnd]);
  const periodRows=useMemo(()=>rows.filter(row=>row.date>=range.start&&row.date<=range.end),[rows,range.start,range.end]);
  const groupFor=row=>row.sourceGroup||(row.source==='Stock'?'Watchlist':row.source==='Sheet'?'Sheets':row.source==='Option'?'Options':row.source);
  const matchesSource=row=>source==='All'||groupFor(row)===source;
  const selectedRows=periodRows.filter(matchesSource);
  const pricedRows=selectedRows.filter(row=>Number.isFinite(row.pnl)&&row.outcome!=='No Trade');
  const summary=rangePerformance(selectedRows,{start:range.start,end:range.end});
  const sourceNames=['Watchlist','Sheets','Weekly','Options','Trades'];
  const sourceCards=[{name:'All',rows:periodRows},...sourceNames.map(name=>({name,rows:periodRows.filter(row=>groupFor(row)===name)}))].map(item=>({name:item.name,rows:item.rows,net:item.rows.reduce((sum,row)=>sum+(Number.isFinite(row.pnl)&&row.outcome!=='No Trade'?row.pnl:0),0),count:item.rows.filter(row=>row.outcome!=='No Trade'&&Number.isFinite(row.pnl)).length}));
  const totalProfit=pricedRows.reduce((sum,row)=>sum+Math.max(0,row.pnl),0);
  const totalLoss=Math.abs(pricedRows.reduce((sum,row)=>sum+Math.min(0,row.pnl),0));
  const biggestProfit=pricedRows.filter(row=>row.pnl>0).sort((a,b)=>b.pnl-a.pnl)[0];
  const biggestLoss=pricedRows.filter(row=>row.pnl<0).sort((a,b)=>a.pnl-b.pnl)[0];
  const dailyRows=[...selectedRows].sort((a,b)=>b.date.localeCompare(a.date)||((Number(b.pnl)||0)-(Number(a.pnl)||0)));
  const label=dailyDate?displayIndiaDate(dailyDate):period==='all'?'All time':period==='custom'?`${customStart?displayIndiaDate(customStart):'Start'} – ${customEnd?displayIndiaDate(customEnd):'Today'}`:period==='month'||period==='previousMonth'?new Date(`${range.start}T12:00:00+05:30`).toLocaleDateString('en-IN',{timeZone:'Asia/Kolkata',month:'long',year:'numeric'}):period==='year'?anchor.slice(0,4):period==='week'?`${displayIndiaDate(range.start)} – ${displayIndiaDate(range.end)}`:`${displayIndiaDate(range.start)} – ${displayIndiaDate(range.end)}`;
  const metricCards=[{title:'Total profit',value:money(totalProfit),tone:'positive',detail:`${pricedRows.filter(row=>row.pnl>0).length} profitable results`},{title:'Total loss',value:money(totalLoss),tone:'negative',detail:`${pricedRows.filter(row=>row.pnl<0).length} loss results`},{title:'Biggest profit',value:biggestProfit?money(biggestProfit.pnl):money(0),tone:'positive',detail:biggestProfit?`${biggestProfit.symbol} · ${displayIndiaDate(biggestProfit.date)}`:'No profitable result yet'},{title:'Biggest loss',value:biggestLoss?money(Math.abs(biggestLoss.pnl)):money(0),tone:'negative',detail:biggestLoss?`${biggestLoss.symbol} · ${displayIndiaDate(biggestLoss.date)}`:'No loss result yet'}];
  return <Modal title={dailyDate?"Today's realized P&L":"All-time realized P&L"} subtitle={dailyDate?`${displayIndiaDate(dailyDate)} · Recorded results for the selected day.`:'Explore realized performance across your complete trading history. Use source and date filters to focus the totals.'} onClose={onClose} className="pnl-performance-modal">
    {loading?<div className="pnl-loading-state"><i className="loading-ring"/><span>Loading your complete trading history…</span></div>:<div className="pnl-period-dialog">
      <section className="pnl-range-toolbar" aria-label="P&L date range">
       {!dailyDate&&<label className="pnl-range-preset">Time period<select value={period} onChange={event=>setPeriod(event.target.value)}><option value="all">All time</option><option value="month">Current month</option><option value="previousMonth">Previous month</option><option value="year">Current year</option><option value="week">Current week</option><option value="custom">Custom range</option></select></label>}
       {period==='custom'&&!dailyDate&&<div className="pnl-custom-dates"><label>From<input type="date" value={customStart} max={customEnd||undefined} onChange={event=>setCustomStart(event.target.value)}/></label><label>To<input type="date" value={customEnd} min={customStart||undefined} onChange={event=>setCustomEnd(event.target.value)}/></label></div>}
       {(period==='month'||period==='previousMonth'||period==='week'||period==='year')&&!dailyDate&&<div className="pnl-range-navigation"><button className="icon-btn" type="button" aria-label="Previous period" onClick={()=>setAnchor(value=>shiftPeriod(period==='previousMonth'?'month':period,value,-1))}><ChevronLeft size={18}/></button><b>{label}</b><button className="icon-btn" type="button" aria-label="Next period" onClick={()=>setAnchor(value=>shiftPeriod(period==='previousMonth'?'month':period,value,1))}><ChevronRight size={18}/></button></div>}
       <span className="pnl-range-caption">{label}</span>
      </section>
      <div className="pnl-source-heading"><div><h3>Filter by source</h3><p>Select a card to update every metric and result below.</p></div><span>{summary.pricedCount} priced results</span></div>
      <div className="pnl-source-select" aria-label="Filter performance source">{sourceCards.map(item=><button key={item.name} type="button" aria-pressed={source===item.name} className={source===item.name?'active':''} onClick={()=>setSource(item.name)}><span>{item.name}</span><b className={item.net>0?'positive':item.net<0?'negative':''}>{money(item.net)}</b><small>{item.count} completed</small></button>)}</div>
      <div className="pnl-lifetime-cards">{metricCards.map(item=><article key={item.title} className={item.tone}><span>{item.title}</span><strong>{item.value}</strong><small>{item.detail}</small></article>)}</div>
      <div className={`pnl-period-net ${summary.net>0?'positive':summary.net<0?'negative':'neutral-value'}`}><span>Net realized P&amp;L · {source}</span><strong>{money(summary.net)}</strong></div>
      <div className="pnl-period-metrics"><div><span>Completed results</span><b>{summary.totalTrades}</b></div><div className="positive"><span>Wins</span><b>{summary.wins}</b></div><div className="negative"><span>Losses</span><b>{summary.losses}</b></div><div><span>Win rate</span><b>{summary.winRate.toFixed(1)}%</b></div></div>
      <section className="pnl-day-breakdown"><div className="pnl-records-heading"><div><h3>Result details</h3><p>{dailyRows.length} records · {label} · {source}</p></div></div>{dailyRows.length?<div>{dailyRows.map((row,index)=><article key={`${row.source}-${row.symbol}-${row.date}-${index}`}><span><b>{row.name||row.symbol}{row.contract?` · ${row.contract}`:''}</b><small>{displayIndiaDate(row.date)} · {groupFor(row)} · {row.outcome}{row.direction||row.action?` · ${row.direction||row.action}`:''}{row.quantity?` · Qty ${Number(row.quantity).toLocaleString('en-IN')}`:''}{row.entry?` · Entry ${money(row.entry)}`:''}{row.exit?` · Exit ${money(row.exit)}`:''}</small></span><strong className={row.pnl>0?'positive':row.pnl<0?'negative':''}>{Number.isFinite(row.pnl)?money(row.pnl):'Amount unavailable'}</strong></article>)}</div>:<p>No completed results in this range.</p>}</section>
    </div>}
  </Modal>;
}
function Empty({icon:Icon,title,text}){return <div className="empty"><span><Icon size={22}/></span><b>{title}</b><p>{text}</p></div>}
const tradeTime = (trade, field) => {
  const value = trade[field];
  if (value) return value;
  const timestamp = field === 'entryTime' ? trade.entryAt || trade.createdAt : trade.exitAt;
  return timestamp ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(timestamp)) : '—';
};
const tradeOutcome = trade => trade.recordedOutcome || (pnl(trade) > 0 ? 'Win' : pnl(trade) < 0 ? 'Loss' : 'Neutral');
const directionLabel = trade => trade.recordedOutcome === 'No Trade' ? '—' : trade.direction === 'Short' ? 'Sell' : 'Buy';
const tradeDate = trade => trade.date || (trade.createdAt ? indiaDate(new Date(trade.createdAt)) : '');

function OpenTradeRows({rows,showDate=false,setEditing,setModal,quotes={}}) {
 return <div className="table-wrap"><table className="journal-table"><thead><tr>{showDate&&<th>Trade date</th>}<th>Stock</th>{!showDate&&<th>Live price</th>}<th>Position</th><th>Entry</th><th>Quantity / lots</th><th>Stop loss</th><th>Target</th><th>Entry time</th><th>State</th><th>Action</th></tr></thead><tbody>{rows.map(trade=><tr key={trade.id}>{showDate&&<td>{tradeDate(trade)}</td>}<td><b>{trade.stockName||trade.symbol}</b><small className="trade-symbol">{trade.symbol}</small></td>{!showDate&&<td><LivePrice quote={quotes[String(trade.symbol||'').toUpperCase()]}/></td>}<td><span className={`position-chip ${directionLabel(trade).toLowerCase()}`}>{directionLabel(trade)}</span></td><td>{money(trade.entry)}</td><td>{trade.quantity||'—'}</td><td>{trade.sl ? money(trade.sl) : '—'}</td><td>{trade.target ? money(trade.target) : '—'}</td><td><span className="trade-time"><Clock3 size={13}/>{tradeTime(trade,'entryTime')}</span></td><td><span className="trade-state"><i/>Active · Pending exit</span></td><td><button className="mini-action success" onClick={()=>{setEditing(trade);setModal({type:'trade'});}}>Record exit</button></td></tr>)}</tbody></table></div>;
}

function OpenTradesPage({date,onNavigate,onEditPosition}) {
 const [planned,setPlanned]=useState([]),[options,setOptions]=useState([]),[sheets,setSheets]=useState([]),[loading,setLoading]=useState(true),[loadError,setLoadError]=useState('');
 const [outcomeEntry,setOutcomeEntry]=useState(null),[outcomeSaving,setOutcomeSaving]=useState(false),[source,setSource]=useState('all'),[selectedDate,setSelectedDate]=useState('');
 const load=async()=>{
   setLoading(true);setLoadError('');
   const [stocksResult,optionsResult,sheetsResult]=await Promise.allSettled([api('/watchlist-backup'),api('/options'),api('/sheets')]);
   const errors=[];
   if(stocksResult.status==='fulfilled')setPlanned((stocksResult.value.watchlists||[]).flatMap(list=>(list.items||[]).map(item=>({...item,date:list.tradingDate,watchlistId:list._id,watchlistName:list.name,tradingType:list.tradingType}))));else errors.push('stocks');
   if(optionsResult.status==='fulfilled')setOptions(optionsResult.value.entries||[]);else errors.push('options');
   if(sheetsResult.status==='fulfilled')setSheets(sheetsResult.value.entries||[]);else errors.push('sheets');
   if(errors.length)setLoadError(`Could not load ${errors.join(', ')} open trades.`);
   setLoading(false);
 };
 useEffect(()=>{load();},[]);
 const pendingStocks=planned.filter(item=>item.date<=date&&!['Win','Loss','No Trade'].includes(item.outcome));
 const pendingOptions=options.filter(item=>(item.result||'Pending')==='Pending');
 const pendingSheets=sheets.filter(item=>(item.result||'Pending')==='Pending');
 const sourceRows=source==='stocks'?pendingStocks.map(item=>({type:'stock',item,date:item.date})):source==='options'?pendingOptions.map(item=>({type:'option',item,date:item.date})):source==='sheets'?pendingSheets.map(item=>({type:'sheet',item,date:item.date})): [...pendingStocks.map(item=>({type:'stock',item,date:item.date})),...pendingOptions.map(item=>({type:'option',item,date:item.date})),...pendingSheets.map(item=>({type:'sheet',item,date:item.date}))];
 const dateGroups=Object.values(sourceRows.reduce((groups,row)=>{if(!row.date)return groups;groups[row.date]??={date:row.date,stocks:0,options:0,sheets:0,total:0};groups[row.date][`${row.type}s`]+=1;groups[row.date].total+=1;return groups;},{})).sort((a,b)=>b.date.localeCompare(a.date));
 const selectedRows=sourceRows.filter(row=>row.date===selectedDate);
 const liveQuotes=useLiveQuotes(pendingStocks.filter(item=>!selectedDate||item.date===selectedDate).map(item=>item.symbol));
 const optionQuotes=useLiveQuotes(pendingOptions.filter(item=>!selectedDate||item.date===selectedDate).map(item=>item.contractSymbol||item.symbol));
 const sheetQuotes=useLiveQuotes(pendingSheets.filter(item=>!selectedDate||item.date===selectedDate).map(item=>item.symbol));
 const executedResult=item=>{const realized=calculateRecordedStockPnl(item),duration=openDurationLabel(item.actualEntryTime,item.actualExitTime);return <span className={`result-badge ${(item.outcome||'Pending').toLowerCase().replaceAll(' ','-')}`}><span>{item.outcome}</span>{realized!==null&&item.outcome!=='No Trade'&&<b className="result-realized-amount">{realized>0?'+':'−'}{money(Math.abs(realized))}</b>}{duration&&<small className="result-time-open">· {duration}</small>}</span>;};
 function selectOutcome(item,outcome){
  const currentOutcome=item.outcome==='Traded'?'Pending':item.outcome||'Pending';
  if(outcome==='Pending'){
   if(currentOutcome==='Pending'&&outcomeEntry?.item._id===item._id){setOutcomeEntry(null);return;}
   const entryItem={...item,watchlistId:item.watchlistId};
   setOutcomeEntry({item:entryItem,outcome:'Pending',actualEntry:item.actualEntry??item.entry??'',actualExit:item.actualExit??'',actualQuantity:item.actualQuantity??item.quantity??'',actualDirection:item.actualDirection||'Buy',actualCharges:item.actualCharges??'0',actualEntryTime:item.actualEntryTime||item.entryTime||indiaTime(),actualExitTime:item.actualExitTime||indiaTime()});
   return;
  }
  if(currentOutcome===outcome&&outcome==='No Trade')return;
  setLoadError('');
  if(['Pending','No Trade'].includes(outcome)){
   setOutcomeEntry(null);
   setOutcomeSaving(true);
   api(`/watchlists/${item.watchlistId}/items/${item._id}/outcome`,{method:'PUT',body:JSON.stringify({outcome})})
    .then(result=>{setPlanned(current=>current.map(row=>row._id===item._id?{...row,...result.item}:row));})
    .catch(error=>setLoadError(error.message||'Could not save this result.'))
    .finally(()=>setOutcomeSaving(false));
   return;
  }
  setOutcomeEntry({item,outcome,actualEntry:item.actualEntry??item.entry??liveQuotes[String(item.symbol||'').toUpperCase()]?.price??'',actualExit:currentOutcome==='Pending'?'':item.actualExit??'',actualQuantity:item.actualQuantity??item.quantity??'',actualDirection:item.actualDirection||'Buy',actualCharges:item.actualCharges??'0',actualEntryTime:item.actualEntryTime||item.entryTime||indiaTime(),actualExitTime:item.actualExitTime||indiaTime()});
 }
 function updateOutcomeEntry(key,value){setOutcomeEntry(current=>current?{...current,[key]:value}:current);}
 async function submitOutcomeEntry(event){
  event.preventDefault();if(!outcomeEntry||outcomeSaving)return;
  setOutcomeSaving(true);setLoadError('');
  try{
   const {item,outcome,...values}=outcomeEntry;
   const result=await api(`/watchlists/${item.watchlistId}/items/${item._id}/outcome`,{method:'PUT',body:JSON.stringify({outcome,actualEntry:Number(values.actualEntry),actualExit:Number(values.actualExit),actualQuantity:Number(values.actualQuantity),actualDirection:values.actualDirection,actualCharges:Number(values.actualCharges||0),actualEntryTime:values.actualEntryTime,actualExitTime:values.actualExitTime})});
   setPlanned(current=>current.map(row=>row._id===item._id?{...row,...result.item}:row));setOutcomeEntry(null);
  }catch(error){setLoadError(error.message||'Could not save this result.');}
  finally{setOutcomeSaving(false);}
 }
  const stockRows=items=><div className="open-stock-list">{items.map(item=>{const outcome=item.outcome==='Traded'?'Pending':item.outcome||'Pending';const quote=liveQuotes[String(item.symbol||'').toUpperCase()];const entryPrice=Number(item.actualEntry||item.entry)||0;const quantity=Number(item.remainingQuantity??item.actualQuantity??item.quantity)||0;const openPnl=quote?.price>0&&entryPrice>0&&quantity>0?(quote.price-entryPrice)*quantity:null;return <div className="open-stock-item-wrap" key={item._id}><article className="open-stock-row pending"><div className="open-stock-symbol"><b>{item.stockName||item.symbol}</b><small>{item.symbol} · {item.tradingType||'Planned'} · {displayIndiaDate(item.date)}</small></div><div className="open-trades-stock-details"><div><small>Entry / live</small><b>{entryPrice?money(entryPrice):'—'} / {quote?.price>0?money(quote.price):'Waiting'}</b></div><div><small>Target / stop</small><b>{item.target?money(item.target):'—'} / {item.stopLoss?money(item.stopLoss):'—'}</b></div><div><small>Quantity / investment</small><b>{quantity.toLocaleString('en-IN')} / {money(entryPrice*quantity)}</b></div><div><small>Open P&amp;L</small><b className={openPnl===null?'':openPnl>0?'profit':openPnl<0?'loss':''}>{openPnl===null?'Waiting for quote':money(openPnl)}</b></div><div><small>Current result</small><b>{outcome}</b></div></div><div className="open-stock-result-actions">{['Pending','Win','Loss','No Trade'].map(value=><button key={value} type="button" disabled={outcomeSaving} className={`result-btn ${value.toLowerCase().replaceAll(' ','-')} ${outcome===value?'selected':''}`} onClick={()=>selectOutcome(item,value)}>{value}</button>)}<button type="button" className="btn subtle" disabled={outcomeSaving} onClick={()=>selectOutcome(item,'Pending')}>Edit trade / partial exit</button></div></article>{outcomeEntry?.item._id===item._id&&<React.Suspense fallback={<div className="panel page-loading" role="status">Loading result form…</div>}><OutcomeEntryForm entry={outcomeEntry} saving={outcomeSaving} onChange={updateOutcomeEntry} onCancel={()=>setOutcomeEntry(null)} onSubmit={submitOutcomeEntry}/></React.Suspense>}</div>})}</div>;
  const labels={all:'All open trades',stocks:'Stocks',options:'Options',sheets:'Sheets'};
  return <div className="trade-page open-trades-page">
   <Header eyebrow={`OPEN POSITIONS · ${date}`} title="Open Trades" sub="Choose Stocks, Options, or Sheets, then open a date to review its pending positions." action={<button className="btn subtle" type="button" onClick={load} disabled={loading}><RefreshCw size={15} className={loading?'spin':''}/> Refresh</button>}/>
   {loadError&&<div className="watchlist-error" role="alert">{loadError}</div>}
   <section className="open-trades-types" aria-label="Choose open trade type">{[['all','All',pendingStocks.length+pendingOptions.length+pendingSheets.length],['stocks','Stocks',pendingStocks.length],['options','Options',pendingOptions.length],['sheets','Sheets',pendingSheets.length]].map(([key,label,count])=><button key={key} type="button" className={`open-trades-type-card ${source===key?'selected':''}`} aria-pressed={source===key} onClick={()=>{setSource(key);setSelectedDate('');}}><span>{label}</span><b>{count}</b><small>pending {label==='All'?'positions':label.toLowerCase()}</small></button>)}</section>
   <section className="panel open-trades-dates"><div className="panel-head"><div><h2>{source==='all'?'Open positions by date':`${labels[source]} · dates`}</h2><p>Select a date card to open its pending positions.</p></div><span className="pill">{dateGroups.length} {dateGroups.length===1?'date':'dates'}</span></div>
    {loading?<p className="muted">Loading open positions…</p>:dateGroups.length?<div className="open-trades-date-grid">{dateGroups.map(group=><button key={group.date} type="button" className={`open-trades-date-card ${selectedDate===group.date?'selected':''}`} aria-pressed={selectedDate===group.date} onClick={()=>setSelectedDate(current=>current===group.date?'':group.date)}><span>{displayIndiaDate(group.date)}</span><b>{group.total} {group.total===1?'open trade':'open trades'}</b><small>{source==='all'?`${group.stocks} stocks · ${group.options} options · ${group.sheets} sheets`:labels[source]}</small><ChevronRight size={17}/></button>)}</div>:<Empty icon={CandlestickChart} title={`No pending ${source==='all'?'trades':labels[source].toLowerCase()}`} text="Pending positions will appear here grouped by trading date."/>}
   </section>
   {selectedDate&&<section className="panel open-trades-date-detail"><div className="panel-head"><div><span className="eyebrow">{displayIndiaDate(selectedDate)}</span><h2>{labels[source]} · Open positions</h2><p>{selectedRows.length} pending {selectedRows.length===1?'position':'positions'}</p></div><button className="icon-btn" type="button" aria-label="Close selected date" onClick={()=>setSelectedDate('')}><X size={17}/></button></div>
    {selectedRows.some(row=>row.type==='stock')&&<section className="open-trades-source-section"><h3>Stocks <span>{selectedRows.filter(row=>row.type==='stock').length}</span></h3>{stockRows(selectedRows.filter(row=>row.type==='stock').map(row=>row.item))}</section>}
    {selectedRows.some(row=>row.type==='option')&&<section className="open-trades-source-section"><h3>Options <span>{selectedRows.filter(row=>row.type==='option').length}</span></h3><div className="open-trades-position-grid">{selectedRows.filter(row=>row.type==='option').map(({item})=>{const quote=optionQuotes[String(item.contractSymbol||item.symbol).toUpperCase()];const livePnl=quote?.price>0?(item.action==='Sell'?(Number(item.entry)-quote.price):(quote.price-Number(item.entry)))*Number(item.quantity):null;return <article className="open-trades-position-card open-trades-full-card" key={item._id}><div className="open-trades-card-heading"><div><b>{item.stockName||item.symbol} · {Number(item.strike).toLocaleString('en-IN')} {item.optionType}</b><small>{item.contractSymbol||item.symbol}</small></div><span className="open-trades-pending-pill">Pending</span></div><div className="open-trades-card-fields"><div><small>Position</small><b>{item.action} · {item.optionType}</b></div><div><small>Expiry</small><b>{item.expiry||'—'}</b></div><div><small>Entry date / time</small><b>{displayIndiaDate(item.date)} · {item.entryTime||'—'} IST</b></div><div><small>Entry premium</small><b>{money(item.entry)}</b></div><div><small>Live premium</small><b>{quote?.price>0?money(quote.price):'Waiting for quote'}</b></div><div><small>Quantity / lots</small><b>{Number(item.quantity).toLocaleString('en-IN')} · {item.lots}</b></div><div><small>Target / stop premium</small><b>{item.target?money(item.target):'—'} / {item.stopLoss?money(item.stopLoss):'—'}</b></div><div><small>Underlying TP / SL</small><b>{item.underlyingTarget?money(item.underlyingTarget):'—'} / {item.underlyingStopLoss?money(item.underlyingStopLoss):'—'}</b></div><div><small>Premium amount</small><b>{money(item.investmentAmount||Number(item.entry)*Number(item.quantity))}</b></div><div><small>Margin required</small><b>{item.marginRequired?money(item.marginRequired):'Not recorded'}</b></div><div><small>Unrealized P&amp;L</small><b className={livePnl===null?'':livePnl>0?'profit':livePnl<0?'loss':''}>{livePnl===null?'Waiting for quote':money(livePnl)}</b></div></div><button type="button" className="btn primary" onClick={()=>onEditPosition('option',item._id)}><Pencil size={14}/> Edit this option</button></article>})}</div></section>}
    {selectedRows.some(row=>row.type==='sheet')&&<section className="open-trades-source-section"><h3>Sheets <span>{selectedRows.filter(row=>row.type==='sheet').length}</span></h3><div className="open-trades-position-grid">{selectedRows.filter(row=>row.type==='sheet').map(({item})=>{const quote=sheetQuotes[String(item.symbol).toUpperCase()];const quantity=Number(item.remainingQuantity??item.quantity)||0;const livePnl=quote?.price>0&&quantity>0?(quote.price-Number(item.entry))*quantity:null;const partialRealized=calculateSheetRealizedPnl(item)??0;return <article className="open-trades-position-card open-trades-full-card" key={item._id}><div className="open-trades-card-heading"><div><b>{item.symbol}</b><small>{item.dayContractSymbol||'Futures contract not recorded'}</small></div><span className="open-trades-pending-pill">Pending</span></div><div className="open-trades-card-fields"><div><small>Trading date</small><b>{displayIndiaDate(item.date)}</b></div><div><small>Entry</small><b>{money(item.entry)}</b></div><div><small>Live price</small><b>{quote?.price>0?money(quote.price):'Waiting for quote'}</b></div><div><small>High / low / close</small><b>{item.dayHigh?money(item.dayHigh):'—'} / {item.dayLow?money(item.dayLow):'—'} / {item.dayClose?money(item.dayClose):'—'}</b></div><div><small>Target / stop loss</small><b>{money(item.tp)} / {money(item.sl)}</b></div><div><small>Quantity remaining / total</small><b>{quantity.toLocaleString('en-IN')} / {Number(item.quantity).toLocaleString('en-IN')}</b></div><div><small>Invested amount</small><b>{money(item.investmentAmount||(Number(item.entry)*Number(item.quantity)))}</b></div><div><small>Partial realized P&amp;L</small><b className={partialRealized>0?'profit':partialRealized<0?'loss':''}>{partialRealized?money(partialRealized):'—'}</b></div><div><small>Unrealized P&amp;L</small><b className={livePnl===null?'':livePnl>0?'profit':livePnl<0?'loss':''}>{livePnl===null?'Waiting for quote':money(livePnl)}</b></div><div><small>Result</small><b>{item.result||'Pending'}</b></div></div><button type="button" className="btn primary" onClick={()=>onEditPosition('sheet',item._id)}><Pencil size={14}/> Edit this Sheet trade</button></article>})}</div></section>}
    {!selectedRows.length&&<Empty icon={CandlestickChart} title="No open positions for this date" text="Choose another date card to review pending positions."/>}
   </section>}
  </div>;
}

function HistoryPage({allRows,date,setDate,query,setQuery,setEditing,setModal}) {
 const [watchlistResults,setWatchlistResults]=useState([]),[resultsLoading,setResultsLoading]=useState(true),[resultsError,setResultsError]=useState('');
 useEffect(()=>{
  let active=true;
  const load=async()=>{setResultsLoading(true);try{const {watchlists=[]}=await api('/watchlist-backup');const results=watchlists.flatMap(list=>(list.items||[]).filter(item=>['Win','Loss','No Trade'].includes(item.outcome)).map(item=>({...item,watchlistId:list._id,watchlistDate:list.tradingDate,tradingType:list.tradingType})));if(active){setWatchlistResults(results);setResultsError('');}}catch(error){if(active)setResultsError(error.message||'Could not load recorded stock results.');}finally{if(active)setResultsLoading(false);}};
  load();window.addEventListener('record:watchlists-refresh',load);return()=>{active=false;window.removeEventListener('record:watchlists-refresh',load);};
 },[]);
 const closedTrades=allRows.filter(trade=>trade.status==='Closed'&&(trade.exitDate||trade.date)===date);
 const stockResults=watchlistResults.filter(item=>item.watchlistDate===date&&!allRows.some(trade=>trade.status==='Closed'&&planMatchesTrade({...item,date:item.watchlistDate},trade))).map(item=>({id:`watchlist-result-${item._id}`,symbol:item.symbol,stockName:item.stockName||item.symbol,date,exitDate:date,entry:item.actualEntry??'',exit:item.actualExit??'',quantity:item.actualQuantity??'',direction:item.actualDirection==='Sell'?'Short':'Long',charges:item.actualCharges||0,status:'Closed',recordedOutcome:item.outcome,watchlistId:item.watchlistId,watchlistItemId:item._id,tradeType:item.tradingType,entryTime:item.actualEntryTime||'',exitTime:item.actualExitTime||'',isWatchlistResult:true}));
 const dailyTrades=[...closedTrades,...stockResults];
 const rows=dailyTrades.filter(trade=>`${trade.symbol||''} ${trade.stockName||''} ${trade.strategy||''}`.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>tradeTime(b,'exitTime').localeCompare(tradeTime(a,'exitTime')));
 const wins=dailyTrades.filter(trade=>tradeOutcome(trade)==='Win'), losses=dailyTrades.filter(trade=>tradeOutcome(trade)==='Loss'), neutral=dailyTrades.filter(trade=>tradeOutcome(trade)==='Neutral'), noTrades=dailyTrades.filter(trade=>tradeOutcome(trade)==='No Trade');
 const totalProfit=wins.reduce((sum,trade)=>sum+pnl(trade),0), totalLoss=Math.abs(losses.reduce((sum,trade)=>sum+pnl(trade),0));
 const totalTrades=wins.length+losses.length+neutral.length;
 const net=dailyTrades.reduce((sum,trade)=>sum+pnl(trade),0), winRate=totalTrades?wins.length/totalTrades*100:0;
 const totalOpenMinutes=dailyTrades.reduce((sum,trade)=>sum+(durationMinutesBetween(tradeTime(trade,'entryTime'),tradeTime(trade,'exitTime'))||0),0);
 const metrics=[['Total trades',totalTrades,''],['Winning trades',wins.length,'green'],['Losing trades',losses.length,'red'],['Neutral trades',neutral.length,'neutral'],['No Trade results',noTrades.length,'neutral'],['Total profit',money(totalProfit),'green'],['Total loss',money(totalLoss),'red'],['Net realized P&L',money(net),net>0?'green':net<0?'red':'neutral'],['Daily win rate',`${winRate.toFixed(1)}%`,''],['Total time open',durationLabel(totalOpenMinutes)||'—','']];
 return <div className="trade-page">
  <Header eyebrow="DAILY RESULTS · ASIA/KOLKATA" title="Trade History" sub="Review completed trades and realized performance for the selected trading day." action={<div className="history-head-actions"><div className="trade-date-filter"><label htmlFor="history-date">Trading date</label><input id="history-date" type="date" value={date} onChange={event=>setDate(event.target.value)}/></div><button className="btn primary" onClick={()=>{setEditing(null);setModal({type:'trade'});}}><Plus size={16}/> Record trade</button></div>}/>
  {resultsError&&<div className="watchlist-error" role="alert">{resultsError}</div>}
  <section className="daily-performance-grid" aria-label="Daily performance summary">{metrics.map(([label,value,tone])=><div className={`daily-performance-card ${tone}`} key={label}><span>{label}</span><strong>{value}</strong></div>)}</section>
  <div className="history-toolbar"><div><h2>Executed results</h2><p>{totalTrades} trades · {noTrades.length} no-trade results on {date}</p></div><div className="searchbar"><Search size={16}/><input placeholder="Search stock or strategy" value={query} onChange={event=>setQuery(event.target.value)}/><span>{rows.length} shown</span></div></div>
  <section className="panel table-panel journal-table-panel">
   {resultsLoading&&!closedTrades.length?<p className="muted history-loading"><span className="loading-ring"/>Loading today’s recorded results…</p>:rows.length ? <div className="table-wrap"><table className="journal-table history-table"><thead><tr><th>Stock</th><th>Position</th><th>Entry</th><th>Exit</th><th>Qty</th><th>Gross P&amp;L</th><th>Charges</th><th>Net P&amp;L</th><th>Outcome</th><th>Entry time</th><th>Exit time</th><th>Time open</th><th>Action</th></tr></thead><tbody>{rows.map(trade=>{const outcome=tradeOutcome(trade),noTrade=outcome==='No Trade';return <tr key={trade.id}><td><b>{trade.stockName||trade.symbol}</b><small className="trade-symbol">{trade.symbol}</small></td><td><span className={`position-chip ${directionLabel(trade).toLowerCase()}`}>{directionLabel(trade)}</span></td><td>{trade.entry!==''&&trade.entry!==undefined?money(trade.entry):'—'}</td><td>{trade.exit!==''&&trade.exit!==undefined?money(trade.exit):'—'}</td><td>{trade.quantity||'—'}</td><td className={grossPnl(trade)>0?'positive':grossPnl(trade)<0?'negative':'neutral-value'}>{noTrade?'—':money(grossPnl(trade))}</td><td>{noTrade?'—':money(trade.charges||0)}</td><td className={pnl(trade)>0?'positive':pnl(trade)<0?'negative':'neutral-value'}>{noTrade?'—':money(pnl(trade))}</td><td><span className={`outcome-chip ${outcome.toLowerCase().replaceAll(' ','-')}`}>{outcome}</span></td><td>{tradeTime(trade,'entryTime')}</td><td>{tradeTime(trade,'exitTime')}</td><td>{durationLabel(durationMinutesBetween(tradeTime(trade,'entryTime'),tradeTime(trade,'exitTime'))) || '—'}</td><td>{trade.isWatchlistResult?<span className="muted">Result</span>:<button className="mini-action" title="Edit trade" onClick={()=>{setEditing(trade);setModal({type:'trade'});}}><Pencil size={14}/></button>}</td></tr>;})}</tbody></table></div> : dailyTrades.length ? <Empty icon={Search} title="No matching results" text="Try a different search term."/> : <Empty icon={History} title="No executed results for this date" text={date===indiaDate()?'Closed trades and marked stock outcomes from today will appear here. Choose another date above to review a previous session.':'Choose another date above or record a trade for this session.'}/>}
  </section>
 </div>;
}
function HolidayCalendarPage() {
 const [holidays,setHolidays]=useState([]), [month,setMonth]=useState(indiaDate().slice(0,7)), [selected,setSelected]=useState(indiaDate()), [note,setNote]=useState('Special trading holiday'), [loading,setLoading]=useState(true), [busy,setBusy]=useState(false), [error,setError]=useState('');
 useEffect(()=>{let active=true;api('/market-days').then(result=>{if(active)setHolidays(result.days||[]);}).catch(loadError=>{if(active)setError(loadError.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[]);
 const [year,monthNumber]=month.split('-').map(Number);
 const offset=(new Date(year,monthNumber-1,1).getDay()+6)%7;
 const daysInMonth=new Date(year,monthNumber,0).getDate();
 const cells=[...Array(offset).fill(null),...Array.from({length:daysInMonth},(_,index)=>index+1)];
 const validHolidayEntries=validNseHolidayEntries(holidays);
 const selectedHoliday=validHolidayEntries.find(day=>day.date===selected);
 const holidayDates=validHolidayEntries.map(day=>day.date);
 function shiftMonth(amount){const current=new Date(`${month}-01T12:00:00Z`);current.setUTCMonth(current.getUTCMonth()+amount);setMonth(`${current.getUTCFullYear()}-${String(current.getUTCMonth()+1).padStart(2,'0')}`);}
 async function toggleHoliday(){setBusy(true);setError('');try{await api(`/market-days/${selected}`,{method:'PUT',body:JSON.stringify({isHoliday:!selectedHoliday,note:note.trim()||'Special trading holiday'})});const result=await api('/market-days');setHolidays(result.days||[]);window.dispatchEvent(new Event('record:market-days-refresh'));}catch(saveError){setError(saveError.message||'Could not update holiday.');}finally{setBusy(false);}}
 return <div className="holiday-page">
  <Header eyebrow="MARKET CALENDAR · ASIA/KOLKATA" title="Market holidays" sub="Mark exchange holidays manually. Weekends are already skipped when finding the next trading session."/>
  <section className="holiday-next-session"><span className="holiday-next-icon"><CalendarDays size={22}/></span><div><small>SELECTED DATE</small><b>{displayIndiaDate(selected)}</b></div><ArrowUpRight size={17}/><div><small>NEXT TRADING SESSION</small><b>{displayIndiaDate(nextMarketDate(selected,holidayDates))}</b></div></section>
  {error&&<div className="watchlist-error" role="alert">{error}</div>}
  <div className="holiday-layout">
   <section className="panel holiday-calendar-panel">
    <div className="holiday-calendar-header"><div><span className="eyebrow">EXCHANGE DAYS</span><h2>{new Date(year,monthNumber-1,1).toLocaleDateString('en-IN',{month:'long',year:'numeric'})}</h2></div><div><button className="btn subtle" aria-label="Previous month" onClick={()=>shiftMonth(-1)}>‹</button><button className="btn subtle" aria-label="Next month" onClick={()=>shiftMonth(1)}>›</button></div></div>
    <div className="holiday-calendar-grid holiday-weekdays">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=><span key={day}>{day}</span>)}</div>
    <div className="holiday-calendar-grid">{cells.map((day,index)=>{if(!day)return <span className="holiday-blank" key={`blank-${index}`}/>;const date=`${month}-${String(day).padStart(2,'0')}`,marked=holidayDates.includes(date),isWeekend=(index+1)%7===0||(index+1)%7===6;return <button key={date} type="button" className={`holiday-day ${selected===date?'selected':''} ${marked?'marked':''} ${isWeekend?'weekend':'trading-day'}`} onClick={()=>setSelected(date)} aria-pressed={selected===date}><b>{day}</b>{marked&&<i/>}</button>;})}</div>
    <div className="holiday-legend"><span><i className="trading-mark-dot"/> Trading day</span><span><i className="holiday-mark-dot"/> Weekend or marked holiday</span></div>
   </section>
   <section className="panel holiday-editor"><div className="holiday-editor-icon"><CalendarOff size={21}/></div><div><span className="eyebrow">HOLIDAY OVERRIDE</span><h2>{selectedHoliday?'Remove holiday':'Mark as holiday'}</h2><p>{selectedHoliday?`${displayIndiaDate(selected)} is currently skipped when planning the next trading day.`:`Mark ${displayIndiaDate(selected)} as a non-trading day for your account.`}</p></div><label>Holiday label<input value={selectedHoliday?.note||note} onChange={event=>setNote(event.target.value)} maxLength={200} placeholder="e.g. Exchange holiday"/></label><button className={`btn ${selectedHoliday?'subtle':'primary'}`} disabled={busy||loading} onClick={toggleHoliday}>{busy?'Saving…':selectedHoliday?'Remove holiday':'Mark selected date'}</button><small>Changes sync with Watchlists and are applied to “Add Stock for Next Trading Day”.</small></section>
  </div>
  <section className="panel holiday-list-panel"><div className="panel-head"><div><h3>Marked holidays</h3><p>{loading?'Loading holidays…':`${holidayDates.length} account-specific exchange holidays`}</p></div></div>{holidayDates.length?<div className="holiday-list">{validHolidayEntries.map(day=><button type="button" className="holiday-list-row" key={day.date} onClick={()=>{setSelected(day.date);setMonth(day.date.slice(0,7));}}><span className="holiday-mark-dot"/><b>{displayIndiaDate(day.date)}</b><small>{day.note||'Exchange holiday'}</small><CalendarDays size={15}/></button>)}</div>:<p className="holiday-empty">No manually marked holidays yet. Weekends are skipped automatically.</p>}</section>
 </div>;
}

const calendarMoney = value => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0
}).format(value);

function CalendarPage({ db, month, setMonth, basic }) {
  const [selected, setSelected] = useState(today());
  const [weekStart, setWeekStart] = useState(() => weekStartForDate(today()));
  const [serverWatchlists, setServerWatchlists] = useState([]);
  const [calendarSheets, setCalendarSheets] = useState([]);
  const [calendarOptions, setCalendarOptions] = useState([]);
  const [watchlistsLoading, setWatchlistsLoading] = useState(true);
  const [watchlistsError, setWatchlistsError] = useState('');
  const now = today();
  const first = new Date(`${month}-01T00:00:00`);
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const calendarCells = Array.from({ length: offset }, () => null)
    .concat(Array.from({ length: daysInMonth }, (_, index) => index + 1));

  useEffect(() => {
    let active = true;
    const loadCalendarData = async () => {
      setWatchlistsLoading(true);
      setWatchlistsError('');
      const [watchlistsResult, sheetsResult, optionsResult] = await Promise.allSettled([
        api('/watchlist-backup'), api('/sheets'), api('/options')
      ]);
      if (!active) return;
      const issues = [];
      if (watchlistsResult.status === 'fulfilled') setServerWatchlists(watchlistsResult.value.watchlists || []);
      else issues.push('stock plans');
      if (sheetsResult.status === 'fulfilled') setCalendarSheets(sheetsResult.value.entries || []);
      else issues.push('Sheets');
      if (optionsResult.status === 'fulfilled') setCalendarOptions(optionsResult.value.entries || []);
      else issues.push('Options');
      setWatchlistsError(issues.length ? `Could not load ${issues.join(', ')}. Calendar P&L may be incomplete.` : '');
      setWatchlistsLoading(false);
    };
    loadCalendarData();
    window.addEventListener('record:watchlists-refresh', loadCalendarData);
    window.addEventListener('record:change-saved', loadCalendarData);
    window.addEventListener('record:options-refresh', loadCalendarData);
    return () => {
      active = false;
      window.removeEventListener('record:watchlists-refresh', loadCalendarData);
      window.removeEventListener('record:change-saved', loadCalendarData);
      window.removeEventListener('record:options-refresh', loadCalendarData);
    };
  }, []);

  const plannedStocks = useMemo(() => {
    const datedStocks = serverWatchlists.flatMap(list => (list.items || []).map(item => ({
      ...item,
      date: list.tradingDate,
      tradingDate: list.tradingDate,
      tradingType: list.tradingType,
      watchlistName: list.name,
      watchlistId: String(list._id)
    })));
    const migratedIds = new Set(datedStocks.map(item => item.legacySourceId).filter(Boolean).map(String));
    const migratedSymbols = new Set(datedStocks.filter(item => item.legacySourceId).map(item =>
      `${item.date}|${item.tradingType}|${String(item.symbol).toUpperCase()}`
    ));
    const legacyStocks = (db.watchlists || []).filter(item => {
      const date = item.date || item.tradingDate;
      const identity = `${date}|${item.tradeType || item.tradingType || 'Intraday'}|${String(item.symbol || '').toUpperCase()}`;
      return !migratedIds.has(String(item.id)) && !migratedSymbols.has(identity);
    }).map(item => ({
      ...item,
      date: item.date || item.tradingDate,
      tradingType: item.tradeType || item.tradingType || 'Intraday',
      outcome: item.outcome || item.result || ''
    }));
    return [...datedStocks, ...legacyStocks];
  }, [db.watchlists, serverWatchlists]);

  const trades = db.trades || [];
  const sitePerformanceRows = useMemo(
    () => performanceRows(trades, plannedStocks, calendarSheets, calendarOptions)
      .map(row => ({ ...row, date: row.entryDate || row.date })),
    [trades, plannedStocks, calendarSheets, calendarOptions]
  );
  const getDay = date => {
    const day = calculateDailyPerformance(date, {
      trades: trades.filter(trade => trade.date === date),
      plannedStocks: plannedStocks.filter(stock => (stock.date || stock.tradingDate) === date),
      today: now
    });
    if (day.future) return day;
    const dayRows = sitePerformanceRows.filter(row => row.date === date);
    if (!dayRows.length) return day;
    const pricedRows = dayRows.filter(row => typeof row.pnl === 'number' && Number.isFinite(row.pnl) && row.outcome !== 'No Trade');
    const wins = dayRows.filter(row => row.outcome === 'Win').length;
    const losses = dayRows.filter(row => row.outcome === 'Loss').length;
    const noTrades = dayRows.filter(row => row.outcome === 'No Trade').length;
    const neutral = dayRows.filter(row => row.outcome === 'Neutral').length;
    const netPnl = pricedRows.reduce((sum, row) => sum + Number(row.pnl), 0);
    const grossProfit = pricedRows.reduce((sum, row) => sum + Math.max(0, Number(row.gross ?? row.pnl)), 0);
    const grossLoss = pricedRows.reduce((sum, row) => sum + Math.max(0, -Number(row.gross ?? row.pnl)), 0);
    const charges = pricedRows.reduce((sum, row) => sum + (Number(row.charges) || 0), 0);
    const pnlAvailable = pricedRows.length > 0;
    const result = pnlAvailable ? netPnl > 0 ? 'green' : netPnl < 0 ? 'red' : 'neutral'
      : wins || losses ? wins > losses ? 'green' : losses > wins ? 'red' : 'neutral'
        : noTrades ? 'no-trade' : 'empty';
    return {
      ...day,
      additionalRows: dayRows.filter(row => row.source !== 'Stock'),
      wins, losses, noTrades, neutral,
      tradesTaken: day.tradesTaken + dayRows.filter(row => row.source !== 'Stock').length,
      grossProfit, grossLoss, charges, netPnl, pnlAvailable,
      hasActivity: day.hasActivity || dayRows.length > 0,
      hasRecordedResult: dayRows.length > 0,
      result
    };
  };
  const monthlyDays = Array.from({ length: daysInMonth }, (_, index) => {
    const date = `${month}-${String(index + 1).padStart(2, '0')}`;
    return getDay(date);
  });
  const monthly = summarizeMonth(month, monthlyDays);
  const selectedDay = getDay(selected);
  const weekRecords = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(`${weekStart}T12:00:00`);
    date.setDate(date.getDate() + index);
    return getDay(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`);
  });
  const weekly = summarizeWeek(weekStart, weekRecords);
  const changeWeek = amount => {
    const date = new Date(`${weekStart}T12:00:00`);
    date.setDate(date.getDate() + amount * 7);
    const nextStart = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    setWeekStart(nextStart);
  };
  const dailyResultLabel = result => ({
    green: 'Green day',
    red: 'Red day',
    neutral: 'Neutral day',
    'no-trade': 'No Trade',
    empty: 'No result recorded'
  }[result] || 'No result recorded');
  const formatCounts = day => {
    if (day.noTrades && !day.wins && !day.losses) return 'No Trade';
    if (!day.wins && !day.losses && day.pnlAvailable) return 'Break-even';
    const parts = [];
    if (day.wins) parts.push(`${day.wins} ${day.wins === 1 ? 'Win' : 'Wins'}`);
    if (day.losses) parts.push(`${day.losses} ${day.losses === 1 ? 'Loss' : 'Losses'}`);
    if (day.noTrades) parts.push(`${day.noTrades} No Trade`);
    return parts.join(' · ');
  };
  const performanceValue = day => day.pnlAvailable
    ? `${day.netPnl > 0 ? '+' : ''}${calendarMoney(day.netPnl)}`
    : '';
  const bestWorstText = day => !day ? '—' : day.pnlAvailable
    ? `${day.date} · ${performanceValue(day)}`
    : `${day.date} · ${day.noTrades && !day.wins && !day.losses ? 'No Trade' : `${day.wins}W / ${day.losses}L`}`;
  const selectedDate = new Date(`${selected}T00:00:00`);
  const selectedLabel = Number.isNaN(selectedDate.valueOf())
    ? selected
    : selectedDate.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const setSelectedDate = date => {
    setSelected(date);
    setWeekStart(weekStartForDate(date));
  };
  const [exportMode, setExportMode] = useState('daily');
  const [customFrom, setCustomFrom] = useState(selected);
  const [customTo, setCustomTo] = useState(selected);

  const calendarXmlEscape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
  const exportCalendarRange = () => {
    let start = selected;
    let end = selected;
    let label = `Daily ${selected}`;
    let allDates = false;
    if (exportMode === 'weekly') {
      start = weekStart;
      const weekEnd = new Date(`${weekStart}T12:00:00`);
      weekEnd.setDate(weekEnd.getDate() + 6);
      end = `${weekEnd.getFullYear()}-${String(weekEnd.getMonth() + 1).padStart(2, '0')}-${String(weekEnd.getDate()).padStart(2, '0')}`;
      label = `Weekly ${start} to ${end}`;
    } else if (exportMode === 'monthly') {
      start = `${month}-01`;
      const lastDay = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
      end = `${month}-${String(lastDay).padStart(2, '0')}`;
      label = `Monthly ${month}`;
    } else if (exportMode === 'custom') {
      start = customFrom;
      end = customTo;
      if (!start || !end || start > end) {
        window.alert('Choose a valid custom start and end date.');
        return;
      }
      label = `Custom ${start} to ${end}`;
    } else if (exportMode === 'all') {
      const availableDates = [
        ...sitePerformanceRows.map(row => row.date),
        ...plannedStocks.map(stock => stock.date || stock.tradingDate),
        ...trades.map(trade => trade.date),
        ...calendarSheets.map(entry => entry.date),
        ...calendarOptions.map(entry => entry.date)
      ].filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date || ''));
      start = availableDates.length ? availableDates.reduce((earliest, date) => date < earliest ? date : earliest) : now;
      end = availableDates.length ? availableDates.reduce((latest, date) => date > latest ? date : latest) : now;
      label = 'All dates';
      allDates = true;
    }

    const dates = [];
    if (allDates) {
      const actualDates = new Set([
        ...sitePerformanceRows.map(row => row.date),
        ...plannedStocks.map(stock => stock.date || stock.tradingDate),
        ...trades.map(trade => trade.date),
        ...calendarSheets.map(entry => entry.date),
        ...calendarOptions.map(entry => entry.date)
      ].filter(date => date >= start && date <= end));
      dates.push(...Array.from(actualDates).sort());
    } else {
      const cursor = new Date(`${start}T12:00:00`);
      const endDate = new Date(`${end}T12:00:00`);
      while (cursor <= endDate) {
        dates.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`);
        cursor.setDate(cursor.getDate() + 1);
      }
    }
    const rangeRows = dates.map(getDay);
    const net = rangeRows.reduce((sum, day) => sum + (day.pnlAvailable ? Number(day.netPnl) : 0), 0);
    const wins = rangeRows.reduce((sum, day) => sum + Number(day.wins || 0), 0);
    const losses = rangeRows.reduce((sum, day) => sum + Number(day.losses || 0), 0);
    const noTrades = rangeRows.reduce((sum, day) => sum + Number(day.noTrades || 0), 0);
    const charges = rangeRows.reduce((sum, day) => sum + Number(day.charges || 0), 0);
    const inRange = date => date >= start && date <= end;
    const stockKeys = new Set(sitePerformanceRows
      .filter(row => row.source === 'Stock' && inRange(row.date))
      .map(row => `${row.date}|${String(row.symbol || '').toUpperCase()}`));
    const rowsForExport = sitePerformanceRows.filter(row => inRange(row.date)).map(row => {
      const quantity = Number(row.quantity) || 0;
      const entry = Number(row.entry) || 0;
      const optionEntry = row.source === 'Options'
        ? calendarOptions.find(option => option.date === row.date
          && String(option.symbol || '').toUpperCase() === String(row.symbol || '').toUpperCase()
          && String(option.strike || '') === String((row.contract || '').split(' ')[0] || '')
          && `${option.strike} ${option.optionType}` === row.contract
          && option.action === row.action)
        : null;
      const investment = row.outcome === 'No Trade' ? null : row.source === 'Options'
        ? optionEntry?.action === 'Sell'
          ? Number(optionEntry.marginRequired) > 0 ? Number(optionEntry.marginRequired) : null
          : entry > 0 && quantity > 0 ? entry * quantity : null
        : entry > 0 && quantity > 0 ? entry * quantity : null;
      return {
        date: row.date,
        source: row.source,
        symbol: row.symbol || '',
        instrument: row.contract || row.name || '',
        action: row.action || row.direction || '',
        status: row.outcome || '—',
        entry: entry || null,
        exit: Number(row.exit) || null,
        quantity: quantity || null,
        investment,
        gross: typeof row.gross === 'number' ? row.gross : null,
        charges: typeof row.charges === 'number' ? row.charges : null,
        pnl: typeof row.pnl === 'number' ? row.pnl : null,
        roi: investment > 0 && typeof row.pnl === 'number' ? row.pnl / investment : null
      };
    });
    const addDetailIfMissing = (record, key) => {
      if (rowsForExport.some(row => row._key === key)) return;
      rowsForExport.push({ ...record, _key: key });
    };
    plannedStocks.filter(stock => inRange(stock.date || stock.tradingDate)).forEach(stock => {
      const date = stock.date || stock.tradingDate;
      const key = `${date}|${String(stock.symbol || '').toUpperCase()}`;
      if (stockKeys.has(key)) return;
      const entry = Number(stock.actualEntry || stock.entry) || 0;
      const quantity = Number(stock.actualQuantity || stock.quantity) || 0;
      const stockPnl = calculateRecordedStockPnl(stock);
      addDetailIfMissing({
        date,
        source: 'Stock',
        symbol: stock.symbol || '',
        instrument: stock.stockName || stock.watchlistName || 'Stock plan',
        action: stock.position || stock.direction || stock.tradingType || '',
        status: stock.outcome || 'Pending',
        entry: entry || null,
        exit: Number(stock.actualExit || stock.exit) || null,
        quantity: quantity || null,
        investment: stock.outcome === 'No Trade' ? null : entry > 0 && quantity > 0 ? entry * quantity : null,
        gross: stockPnl === null ? null : stockPnl + (Number(stock.actualCharges) || 0),
        charges: Number(stock.actualCharges) || 0,
        pnl: stockPnl,
        roi: stock.outcome !== 'No Trade' && entry > 0 && quantity > 0 && stockPnl !== null ? stockPnl / (entry * quantity) : null
      }, key);
    });
    trades.filter(trade => trade.status !== 'Closed' && inRange(trade.date)).forEach(trade => {
      const key = `${trade.date}|${String(trade.symbol || '').toUpperCase()}`;
      if (stockKeys.has(key) || plannedStocks.some(stock => planMatchesTrade(stock, trade))) return;
      const entry = Number(trade.entry) || 0;
      const quantity = Number(trade.quantity) || 0;
      addDetailIfMissing({
        date: trade.date,
        source: 'Stock',
        symbol: trade.symbol || '',
        instrument: trade.stockName || trade.symbol || '',
        action: directionLabel(trade),
        status: trade.status || 'Open',
        entry: entry || null,
        exit: Number(trade.exit) || null,
        quantity: quantity || null,
        investment: entry > 0 && quantity > 0 ? entry * quantity : null,
        gross: null,
        charges: Number(trade.charges) || 0,
        pnl: null,
        roi: null
      }, key);
    });
    calendarSheets.filter(entry => entry.result === 'Pending' && inRange(entry.date)).forEach(entry => {
      const entryPrice = Number(entry.entry) || 0;
      const quantity = Number(entry.quantity) || 0;
      rowsForExport.push({
        date: entry.date, source: 'Sheets', symbol: entry.symbol || '', instrument: entry.stockName || '',
        action: entry.direction || entry.position || '', status: 'Pending', entry: entryPrice || null,
        exit: null, quantity: quantity || null, investment: entryPrice > 0 && quantity > 0 ? entryPrice * quantity : null,
        gross: null, charges: 0, pnl: null, roi: null
      });
    });
    calendarOptions.filter(entry => entry.result === 'Pending' && inRange(entry.date)).forEach(entry => {
      const entryPrice = Number(entry.entry) || 0;
      const quantity = Number(entry.quantity) || (Number(entry.lots) || 0) * (Number(entry.lotSize) || 0);
      const investment = entry.action === 'Sell'
        ? Number(entry.marginRequired) > 0 ? Number(entry.marginRequired) : null
        : entryPrice > 0 && quantity > 0 ? entryPrice * quantity : null;
      rowsForExport.push({
        date: entry.date, source: 'Options', symbol: entry.symbol || '',
        instrument: `${entry.strike || ''} ${entry.optionType || ''}`.trim(),
        action: entry.action || '', status: 'Pending', entry: entryPrice || null,
        exit: null, quantity: quantity || null, investment, gross: null, charges: 0, pnl: null, roi: null
      });
    });
    rowsForExport.sort((firstRow, secondRow) => firstRow.date.localeCompare(secondRow.date)
      || firstRow.source.localeCompare(secondRow.source)
      || firstRow.symbol.localeCompare(secondRow.symbol));
    const realizedRows = rowsForExport.filter(row => typeof row.pnl === 'number' && row.status !== 'No Trade');
    const roiRows = realizedRows.filter(row => Number.isFinite(row.investment) && row.investment > 0);
    const knownInvestments = roiRows.reduce((sum, row) => sum + row.investment, 0);
    const roiProfit = roiRows.reduce((sum, row) => sum + row.pnl, 0);
    const missingInvestments = realizedRows.filter(row => row.investment === null).length;
    const roi = knownInvestments > 0 ? roiProfit / knownInvestments : null;
    let cumulative = 0;
    const dailyRows = rangeRows.map(day => {
      if (day.pnlAvailable) cumulative += Number(day.netPnl);
      return [
        day.date,
        day.result === 'green' ? 'Profit' : day.result === 'red' ? 'Loss' : day.result === 'neutral' ? 'Break-even' : day.result === 'no-trade' ? 'No Trade' : 'No result',
        day.tradesTaken || 0,
        day.wins || 0,
        day.losses || 0,
        day.noTrades || 0,
        day.pnlAvailable ? day.grossProfit : null,
        day.pnlAvailable ? day.grossLoss : null,
        day.pnlAvailable ? day.charges : null,
        day.pnlAvailable ? day.netPnl : null,
        cumulative
      ];
    });
    const numberFormat = '₹#,##0.00;[Red]-₹#,##0.00';
    const styles = `<Styles>
      <Style ss:ID="Default" ss:Name="Normal"><Alignment ss:Vertical="Center"/><Font ss:FontName="Calibri" ss:Size="10" ss:Color="#243247"/></Style>
      <Style ss:ID="Title"><Alignment ss:Vertical="Center"/><Font ss:FontName="Calibri" ss:Size="18" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#172B4D" ss:Pattern="Solid"/></Style>
      <Style ss:ID="Subtitle"><Font ss:FontName="Calibri" ss:Size="10" ss:Italic="1" ss:Color="#607086"/></Style>
      <Style ss:ID="Header"><Alignment ss:Vertical="Center" ss:WrapText="1"/><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#29466D" ss:Pattern="Solid"/></Style>
      <Style ss:ID="Metric"><Font ss:Bold="1" ss:Color="#52647A"/><Interior ss:Color="#EDF2F8" ss:Pattern="Solid"/></Style>
      <Style ss:ID="MetricValue"><Font ss:Bold="1" ss:Size="12" ss:Color="#172B4D"/><Interior ss:Color="#F5F8FC" ss:Pattern="Solid"/></Style>
      <Style ss:ID="Body"><Alignment ss:Vertical="Center"/></Style>
      <Style ss:ID="Money"><NumberFormat ss:Format="${numberFormat}"/></Style>
      <Style ss:ID="Percent"><NumberFormat ss:Format="0.00%;[Red]-0.00%"/></Style>
    </Styles>`;
    const cell = (value, style = 'Body') => value === null || value === undefined || value === ''
      ? `<Cell ss:StyleID="${style}"/>`
      : `<Cell ss:StyleID="${style}"><Data ss:Type="${typeof value === 'number' ? 'Number' : 'String'}">${calendarXmlEscape(value)}</Data></Cell>`;
    const row = (values, rowStyles = []) => `<Row ss:AutoFitHeight="1">${values.map((value, index) => cell(value, rowStyles[index] || 'Body')).join('')}</Row>`;
    const titleRow = (title, columns) => `<Row ss:Height="32"><Cell ss:StyleID="Title" ss:MergeAcross="${columns - 1}"><Data ss:Type="String">${calendarXmlEscape(title)}</Data></Cell></Row>`;
    const overviewRows = [
      titleRow('RECORD · CALENDAR PERFORMANCE', 4),
      `<Row><Cell ss:StyleID="Subtitle" ss:MergeAcross="3"><Data ss:Type="String">${calendarXmlEscape(`${label} · ${start} to ${end}`)}</Data></Cell></Row>`,
      row(['PERFORMANCE', 'VALUE', 'TRADING ACTIVITY', 'VALUE'], ['Header', 'Header', 'Header', 'Header']),
      row(['Net return / P&L', net, 'Winning records', wins], ['Metric', 'Money', 'Metric', 'MetricValue']),
      row(['Gross profit', rangeRows.reduce((sum, day) => sum + (day.pnlAvailable ? Number(day.grossProfit) : 0), 0), 'Losing records', losses], ['Metric', 'Money', 'Metric', 'MetricValue']),
      row(['Gross loss', rangeRows.reduce((sum, day) => sum + (day.pnlAvailable ? Number(day.grossLoss) : 0), 0), 'No-trade records', noTrades], ['Metric', 'Money', 'Metric', 'MetricValue']),
      row(['Charges', charges, 'Records in detail', rowsForExport.length], ['Metric', 'Money', 'Metric', 'MetricValue']),
      row(['Capital basis (priced trades)', knownInvestments, 'ROI on available basis', roi === null ? 'Not available' : roi], ['Metric', 'Money', 'Metric', roi === null ? 'MetricValue' : 'Percent']),
      row(['Unpriced capital records', missingInvestments, 'Dates with records', rangeRows.length], ['Metric', 'MetricValue', 'Metric', 'MetricValue']),
      `<Row><Cell ss:StyleID="Subtitle" ss:MergeAcross="3"><Data ss:Type="String">${calendarXmlEscape(missingInvestments ? `${missingInvestments} priced record(s) have no reliable investment basis; ROI uses only available capital values.` : 'ROI is based on priced records only. Investment basis uses entry price × quantity, or recorded option margin for short positions.')}</Data></Cell></Row>`
    ].join('');
    const dailySheetRows = [
      titleRow('DAILY PERFORMANCE SUMMARY', 11),
      `<Row><Cell ss:StyleID="Subtitle" ss:MergeAcross="10"><Data ss:Type="String">${calendarXmlEscape(`${start} to ${end} · Daily totals reflect recorded Calendar results.`)}</Data></Cell></Row>`,
      row(['Date', 'Result', 'Trades', 'Wins', 'Losses', 'No Trade', 'Gross Profit', 'Gross Loss', 'Charges', 'Net P&L', 'Cumulative Net'], Array(11).fill('Header')),
      ...dailyRows.map(values => row(values, ['Body', 'Body', 'Body', 'Body', 'Body', 'Body', 'Money', 'Money', 'Money', 'Money', 'Money']))
    ].join('');
    const tradeSheetRows = [
      titleRow('TRADE DETAILS', 14),
      `<Row><Cell ss:StyleID="Subtitle" ss:MergeAcross="13"><Data ss:Type="String">${calendarXmlEscape(`${rowsForExport.length} records · ${start} to ${end} · Capital basis may be unavailable when source data does not contain it.`)}</Data></Cell></Row>`,
      row(['Date', 'Source', 'Symbol', 'Instrument', 'Action / Side', 'Status', 'Entry', 'Exit', 'Quantity', 'Capital Basis', 'Gross P&L', 'Charges', 'Net P&L', 'ROI'], Array(14).fill('Header')),
      ...rowsForExport.map(record => row([
        record.date, record.source, record.symbol, record.instrument, record.action, record.status,
        record.entry, record.exit, record.quantity, record.investment ?? 'Not available',
        record.gross ?? 'Not available', record.charges ?? 'Not available', record.pnl ?? 'Not available',
        record.roi === null ? 'Not available' : record.roi
      ], ['Body', 'Body', 'Body', 'Body', 'Body', 'Body', 'Money', 'Money', 'Body', 'Money', 'Money', 'Money', 'Money', 'Percent']))
    ].join('');
    const workbook = `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
${styles}
<Worksheet ss:Name="Overview"><Table><Column ss:Width="190"/><Column ss:Width="125"/><Column ss:Width="190"/><Column ss:Width="150"/>${overviewRows}</Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><FreezePanes/><FrozenNoSplit/><SplitHorizontal>3</SplitHorizontal><TopRowBottomPane>3</TopRowBottomPane><ActivePane>2</ActivePane></WorksheetOptions></Worksheet>
<Worksheet ss:Name="Daily Summary"><Table><Column ss:Width="95"/><Column ss:Width="105"/><Column ss:Width="65"/><Column ss:Width="65"/><Column ss:Width="65"/><Column ss:Width="75"/><Column ss:Width="110"/><Column ss:Width="110"/><Column ss:Width="100"/><Column ss:Width="110"/><Column ss:Width="115"/>${dailySheetRows}</Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><FreezePanes/><FrozenNoSplit/><SplitHorizontal>3</SplitHorizontal><TopRowBottomPane>3</TopRowBottomPane><ActivePane>2</ActivePane></WorksheetOptions></Worksheet>
<Worksheet ss:Name="Trade Details"><Table><Column ss:Width="95"/><Column ss:Width="80"/><Column ss:Width="105"/><Column ss:Width="145"/><Column ss:Width="105"/><Column ss:Width="90"/><Column ss:Width="90"/><Column ss:Width="90"/><Column ss:Width="75"/><Column ss:Width="115"/><Column ss:Width="110"/><Column ss:Width="95"/><Column ss:Width="110"/><Column ss:Width="75"/>${tradeSheetRows}</Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><FreezePanes/><FrozenNoSplit/><SplitHorizontal>3</SplitHorizontal><TopRowBottomPane>3</TopRowBottomPane><ActivePane>2</ActivePane></WorksheetOptions></Worksheet>
</Workbook>`;
    const blob = new Blob([workbook], { type: 'application/vnd.ms-excel' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `RECORD-Calendar-${label.replaceAll(' ', '-')}.xls`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return <>
    <Header eyebrow="DATE-BASED REVIEW" title="Trading calendar" sub="Go back to any date to see what you planned, traded and how it ended."/>
    {watchlistsError && <div className="watchlist-error" role="alert">{watchlistsError}</div>}
    <section className="calendar-month-summary">
      <div className="calendar-summary-heading">
        <div><div className="eyebrow">{month}</div><h2>Monthly performance</h2></div>
        {watchlistsLoading && <span className="muted">Loading stock results…</span>}
      </div>
      <div className="calendar-summary-grid">
        <CalendarMetric label="Trading days" value={monthly.totalTradingDays}/>
        {basic ? <>
          <CalendarMetric label="Wins" value={monthly.wins}/>
          <CalendarMetric label="Losses" value={monthly.losses}/>
          <CalendarMetric label="No-trade stocks" value={monthly.noTrades}/>
          <CalendarMetric label="Monthly net P&L" value={monthly.pnlAvailable ? money(monthly.netPnl) : '—'} tone={monthly.netPnl > 0 ? 'green' : monthly.netPnl < 0 ? 'red' : ''}/>
        </> : <>
          <CalendarMetric label="Green days" value={monthly.greenDays} tone="green"/>
          <CalendarMetric label="Red days" value={monthly.redDays} tone="red"/>
          <CalendarMetric label="Neutral days" value={monthly.neutralDays} tone="neutral"/>
          <CalendarMetric label="No-trade days" value={monthly.noTradeDays}/>
          <CalendarMetric label="Wins" value={monthly.wins} tone="green"/>
          <CalendarMetric label="Losses" value={monthly.losses} tone="red"/>
          <CalendarMetric label="No-trade stocks" value={monthly.noTrades}/>
          <CalendarMetric label="Monthly net P&L" value={monthly.pnlAvailable ? money(monthly.netPnl) : '—'} tone={monthly.netPnl > 0 ? 'green' : monthly.netPnl < 0 ? 'red' : ''}/>
          <CalendarMetric label="Win rate" value={`${monthly.winRate.toFixed(1)}%`}/>
          <CalendarMetric label="Best day" value={bestWorstText(monthly.bestDay)}/>
          <CalendarMetric label="Worst day" value={bestWorstText(monthly.worstDay)}/>
        </>}
      </div>
    </section>
    <div className="calendar-legend" aria-label="Daily performance legend">
      <span><i className="calendar-legend-dot green"/> Profit</span>
      <span><i className="calendar-legend-dot red"/> Loss</span>
      <span><i className="calendar-legend-dot neutral"/> Neutral</span>
      <span><i className="calendar-legend-dot no-result"/> No trade / no result</span>
    </div>
    <div className="calendar-layout">
      <section className="panel calendar-panel">
        <div className="calendar-head">
          <button className="btn subtle" type="button" aria-label="Previous month" onClick={() => setMonth(value => shiftCalendarMonth(value, -1))}>←</button>
          <h3>{first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}</h3>
          <button className="btn subtle" type="button" aria-label="Next month" onClick={() => setMonth(value => shiftCalendarMonth(value, 1))}>→</button>
        </div>
        <div className="calendar-grid">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <div className="weekday" key={day}>{day}</div>)}
          {calendarCells.map((day, index) => {
            if (!day) return <div key={`blank-${index}`}/>;
            const date = `${month}-${String(day).padStart(2, '0')}`;
            const summary = monthlyDays[day - 1];
            const isFuture = date > now;
            return <button
              key={date}
              type="button"
              className={`day performance-day ${summary.result !== 'empty' && !isFuture ? `performance-${summary.result}` : ''} ${selected === date ? 'selected-day' : ''} ${isFuture ? 'future-day' : ''}`}
              onClick={() => setSelectedDate(date)}
              aria-label={`${date}${!isFuture && summary.hasRecordedResult ? `, ${dailyResultLabel(summary.result)}, ${formatCounts(summary)}` : ''}`}
            >
              <b>{day}</b>
              {!isFuture && summary.result !== 'empty' && <i className={`performance-indicator ${summary.result}`}/>}
              {!isFuture && summary.pnlAvailable && <small className="calendar-day-pnl">{performanceValue(summary)}</small>}
              {!isFuture && summary.hasRecordedResult && <span className="calendar-day-counts">{formatCounts(summary)}</span>}
            </button>;
          })}
        </div>
      </section>
      <section className="panel selected-day-panel">
        <div className="panel-head">
          <div><div className="eyebrow">DAILY PERFORMANCE</div><h3>{selectedLabel}</h3><p>{dailyResultLabel(selectedDay.result)}</p></div>
          <span className={`calendar-result-pill ${selectedDay.result}`}>{dailyResultLabel(selectedDay.result)}</span>
        </div>
        <div className={`calendar-daily-metrics ${basic ? 'basic-metrics' : ''}`}>
          <CalendarMetric label="Stocks planned" value={selectedDay.plannedStocks.length}/>
          <CalendarMetric label="Trades taken" value={selectedDay.tradesTaken}/>
          <CalendarMetric label="Wins" value={selectedDay.wins} tone="green"/>
          <CalendarMetric label="Losses" value={selectedDay.losses} tone="red"/>
          <CalendarMetric label={selectedDay.additionalRows?.length ? 'No-trade records' : 'No-trade stocks'} value={selectedDay.noTrades}/>
          {!basic && <>
            <CalendarMetric label="Win rate" value={`${selectedDay.wins + selectedDay.losses ? (selectedDay.wins / (selectedDay.wins + selectedDay.losses) * 100).toFixed(1) : '0.0'}%`}/>
            <CalendarMetric label="Gross profit" value={selectedDay.pnlAvailable ? money(selectedDay.grossProfit) : '—'} tone="green"/>
            <CalendarMetric label="Gross loss" value={selectedDay.pnlAvailable ? money(selectedDay.grossLoss) : '—'} tone="red"/>
            <CalendarMetric label="Charges" value={selectedDay.pnlAvailable ? money(selectedDay.charges) : '—'}/>
            <CalendarMetric label="Net P&L" value={selectedDay.pnlAvailable ? money(selectedDay.netPnl) : '—'} tone={selectedDay.netPnl > 0 ? 'green' : selectedDay.netPnl < 0 ? 'red' : ''}/>
          </>}
        </div>
        {!basic && <div className="calendar-overall-result"><span>Overall daily result</span><b className={`calendar-result-pill ${selectedDay.result}`}>{dailyResultLabel(selectedDay.result)}</b></div>}
        <h4 className="section-label">STOCKS RECORDED ({selectedDay.plannedStocks.length + selectedDay.standaloneTrades.length})</h4>
        {selectedDay.stockRecords.length || selectedDay.standaloneTrades.length ? <div className="calendar-record-list">
          {selectedDay.stockRecords.map((record, index) => {
            const recordOutcome = resultFromCalendarRecord(record);
            const recordedPnl = calculateRecordedStockPnl(record);
            return <details className="calendar-stock-record" key={record._id || record.id || `${record.symbol}-${index}`}>
              <summary><b>{record.symbol}</b><span>{recordOutcome}</span><small>{record.tradingType || 'Planned'}</small></summary>
              <div className="calendar-stock-details">
                <span>{record.stockName || record.watchlistName || 'Stock plan'}</span>
                <span>Entry {record.entry ? money(record.entry) : '—'} · Stop {record.stopLoss || record.sl ? money(record.stopLoss || record.sl) : '—'} · Target {record.target ? money(record.target) : '—'}</span>
                {recordedPnl !== null && <span>Actual {record.actualDirection} · Entry {money(record.actualEntry)} · Exit {money(record.actualExit)} · Quantity {record.actualQuantity} · Charges {money(record.actualCharges)} · Net {money(recordedPnl)}</span>}
                {record.notes && <p>{record.notes}</p>}
                {record.matchedTrades.map(trade => <CalendarTradeDetail key={trade.id || trade._id} trade={trade}/>)}
              </div>
            </details>;
          })}
          {selectedDay.standaloneTrades.map((trade, index) => <details className="calendar-stock-record" key={trade.id || trade._id || `${trade.symbol}-${index}`}>
            <summary><b>{trade.symbol}</b><span>{trade.status === 'Closed' ? (pnl(trade) > 0 ? 'WIN' : pnl(trade) < 0 ? 'LOSS' : 'BREAKEVEN') : 'OPEN'}</span><small>Actual trade</small></summary>
            <div className="calendar-stock-details"><CalendarTradeDetail trade={trade}/></div>
          </details>)}
        </div> : <p className="muted">{selectedDay.future ? 'Future dates do not show performance results.' : 'No stocks or trade records for this date.'}</p>}
        {selectedDay.additionalRows?.length > 0 && <>
          <h4 className="section-label">SHEETS &amp; OPTIONS ({selectedDay.additionalRows.length})</h4>
          <div className="calendar-record-list">
            {selectedDay.additionalRows.map((record, index) => <details className="calendar-stock-record calendar-source-record" key={`${record.source}-${record.symbol}-${index}`}>
              <summary>
                <b>{record.symbol || record.name || record.source}</b>
                <span>{record.outcome}</span>
                <small>{record.source}{record.contract ? ` · ${record.contract}` : ''}</small>
                <strong className={Number(record.pnl) > 0 ? 'positive' : Number(record.pnl) < 0 ? 'negative' : ''}>{record.pnl === null || record.pnl === undefined ? 'P&L unavailable' : money(record.pnl)}</strong>
              </summary>
              <div className="calendar-stock-details">
                <span>{record.name || record.symbol} · {record.source}{record.action ? ` · ${record.action}` : ''} · Trading date {record.entryDate || record.date}{record.exitDate ? ` · Exited ${record.exitDate}` : ''}</span>
                <span>Entry {record.entry ? money(record.entry) : '—'} · Exit {record.exit ? money(record.exit) : '—'} · Quantity {record.quantity || '—'}</span>
                {Number(record.charges) > 0 && <span>Charges {money(record.charges)} · Net P&amp;L {record.pnl === null || record.pnl === undefined ? '—' : money(record.pnl)}</span>}
              </div>
            </details>)}
          </div>
        </>}
      </section>
    </div>
    {!basic && <section className="panel calendar-week-summary">
      <div className="calendar-week-heading">
        <div><div className="eyebrow">WEEKLY PERFORMANCE</div><h3>{new Date(`${weekStart}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} – {new Date(`${weekly.endDate}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</h3></div>
        <div><button className="btn subtle" type="button" aria-label="Previous week" onClick={() => changeWeek(-1)}>←</button><button className="btn subtle" type="button" aria-label="Next week" onClick={() => changeWeek(1)}>→</button></div>
      </div>
      <div className="calendar-summary-grid weekly-metrics">
        <CalendarMetric label="Weekly net P&L" value={weekly.pnlAvailable ? money(weekly.netPnl) : '—'} tone={weekly.netPnl > 0 ? 'green' : weekly.netPnl < 0 ? 'red' : ''}/>
        <CalendarMetric label="Winning days" value={weekly.winningDays} tone="green"/>
        <CalendarMetric label="Losing days" value={weekly.losingDays} tone="red"/>
        <CalendarMetric label="Neutral days" value={weekly.neutralDays} tone="neutral"/>
        <CalendarMetric label="Wins" value={weekly.wins}/>
        <CalendarMetric label="Losses" value={weekly.losses}/>
        <CalendarMetric label="No-trade stocks" value={weekly.noTrades}/>
        <CalendarMetric label="Weekly win rate" value={`${weekly.winRate.toFixed(1)}%`}/>
      </div>
    </section>}
    <section className="panel calendar-export-panel calendar-export-bottom" aria-label="Download Calendar summary at bottom">
      <div><div className="eyebrow">EXPORT OPTIONS</div><h2>Calendar Excel summary</h2><p>One workbook with Overview, Daily Summary, and Trade Details tabs.</p></div>
      <div className="calendar-export-controls">
        <select value={exportMode} onChange={event => setExportMode(event.target.value)} aria-label="Bottom Calendar export period">
          <option value="all">All dates</option>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
          <option value="custom">Custom date range</option>
        </select>
        {exportMode === 'all' && <span className="calendar-export-anchor">Every date with a record</span>}
        {exportMode === 'daily' && <span className="calendar-export-anchor">Selected · {selectedLabel}</span>}
        {exportMode === 'weekly' && <span className="calendar-export-anchor">Week · {weekStart}</span>}
        {exportMode === 'monthly' && <span className="calendar-export-anchor">Month · {month}</span>}
        {exportMode === 'custom' && <div className="calendar-custom-range"><label>From<input type="date" value={customFrom} max={customTo} onChange={event => setCustomFrom(event.target.value)}/></label><label>To<input type="date" value={customTo} min={customFrom} onChange={event => setCustomTo(event.target.value)}/></label></div>}
        <button type="button" className="btn primary" onClick={exportCalendarRange}><Download size={16}/> Download Excel</button>
      </div>
    </section>
  </>;
}

function CalendarMetric({ label, value, tone = '' }) {
  return <div className={`calendar-metric ${tone}`}><span>{label}</span><b>{value}</b></div>;
}

function resultFromCalendarRecord(record) {
  const closedTrades = record.matchedTrades.filter(trade => trade.status === 'Closed');
  if (closedTrades.length && closedTrades.every(trade =>
    Number(trade.entry) > 0 && Number(trade.exit) > 0 && Number(trade.quantity) > 0
  )) {
    const actualPnl = closedTrades.reduce((total, trade) => total + pnl(trade), 0);
    return actualPnl > 0 ? 'WIN' : actualPnl < 0 ? 'LOSS' : 'BREAKEVEN';
  }
  const recordedPnl = calculateRecordedStockPnl(record);
  if (recordedPnl !== null) return recordedPnl > 0 ? 'WIN' : recordedPnl < 0 ? 'LOSS' : 'BREAKEVEN';
  const outcome = String(record.outcome || '').toUpperCase();
  if (outcome === 'WIN') return 'WIN';
  if (outcome === 'LOSS') return 'LOSS';
  if (outcome === 'NO TRADE') return 'NO TRADE';
  if (outcome === 'PENDING') return 'PENDING';
  return record.status || 'PENDING';
}

function CalendarTradeDetail({ trade }) {
  return <div className="calendar-trade-detail">
    <b>{trade.status === 'Closed' ? money(pnl(trade)) : 'Open trade'}</b>
    <span>{trade.direction || 'Long'} · Entry {trade.entry ? money(trade.entry) : '—'} · Exit {trade.status === 'Closed' && trade.exit ? money(trade.exit) : '—'} · Qty {trade.quantity || '—'} · Charges {money(trade.charges)}</span>
    {trade.notes && <small>{trade.notes}</small>}
  </div>;
}
function WatchModal({onClose,onSave,strategies,initial}){
 const [v,setV]=useState(()=>({date:today(),symbol:'',entry:'',sl:'',target:'',quantity:'',quantityMode:'quantity',investmentAmount:'',tradeType:'Intraday',strategy:strategies[0]||'',reason:'',notes:'',marker:'',labels:[],...(initial||{})}));
 const selectedSymbol=useRef(initial?.symbol||'');
 const set=(key,value)=>setV(current=>({...current,[key]:value}));
 const valid=v.symbol.trim();
 const sizingValid=v.quantityMode==='investment'?(Number(v.entry)>0&&Number.isInteger(Number(v.quantity))&&Number(v.quantity)>0):(!v.quantity||(Number.isInteger(Number(v.quantity))&&Number(v.quantity)>0));
 const labels=['High Priority','Breakout','Support','Resistance','News','Watch Only'];
 return <Modal title="Add stock to dated watchlist" subtitle="Save a separate idea for this exact date. You can add the same stock again for another day." onClose={onClose}>
  <div className="form-grid">
   <label>Stock / Symbol *<StockAutocomplete autoFocus placeholder="Type a company name or symbol" value={v.symbol} onChange={event=>{set('symbol',event.target.value.toUpperCase());set('stockName','');}} onSelect={stock=>{const changedSymbol=selectedSymbol.current&&selectedSymbol.current!==stock.symbol;selectedSymbol.current=stock.symbol;setV(current=>({...current,symbol:stock.symbol,stockName:stock.name,entry:changedSymbol?'':current.entry,quantity:stock.lotSize?String(stock.lotSize):'',quantityMode:'quantity',investmentAmount:''}));fetchFyersQuote(stock.symbol).then(quote=>setV(current=>current.symbol===stock.symbol&&!current.entry?{...current,entry:String(quote.price)}:current)).catch(()=>{});}}/></label>
   <label>Planned trading date *<input type="date" value={v.date} onChange={event=>set('date',event.target.value)}/></label>
   <label>Trade type<select value={v.tradeType} onChange={event=>set('tradeType',event.target.value)}><option>Intraday</option><option>Swing</option><option>Positional</option></select></label>
   <label>Strategy<select value={v.strategy} onChange={event=>set('strategy',event.target.value)}>{strategies.map(strategy=><option key={strategy}>{strategy}</option>)}</select></label>
   <label>Planned entry (optional)<input type="number" step="any" value={v.entry} onChange={event=>set('entry',event.target.value)}/></label>
   <label>Stop loss (optional)<input type="number" step="any" value={v.sl} onChange={event=>set('sl',event.target.value)}/></label>
   <label>Target (optional)<input type="number" step="any" value={v.target} onChange={event=>set('target',event.target.value)}/></label>
   <InvestmentQuantityInput quantity={v.quantity} investmentAmount={v.investmentAmount} quantityMode={v.quantityMode} price={v.entry} onChange={patch=>setV(current=>({...current,...patch}))} quantityLabel="Planned shares · F&O lot auto-fills"/>
  </div>
  {v.quantityMode==='investment'&&!sizingValid&&<p className="sheets-message error">Enter a planned entry price and budget that covers at least one whole share.</p>}
  <div className="watch-modal-colors"><b>Bookmark colour</b><div className="color-dots">{[['red','Red'],['green','Green'],['yellow','Yellow'],['blue','Blue'],['purple','Purple']].map(([color,label])=><button type="button" key={color} title={label} className={'color-dot '+color+(v.marker===color?' chosen':'')} onClick={()=>set('marker',v.marker===color?'':color)}/>)}</div></div>
  <div className="watch-label-picker"><b>Quick labels</b><div>{labels.map(label=><button type="button" key={label} className={v.labels.includes(label)?'label-chip selected':'label-chip'} onClick={()=>set('labels',v.labels.includes(label)?v.labels.filter(value=>value!==label):[...v.labels,label])}>{v.labels.includes(label)?'✓ ': '+ '}{label}</button>)}</div></div>
  <label>Why this stock? (optional)<textarea rows="2" value={v.reason} onChange={event=>set('reason',event.target.value)} placeholder="Setup, trigger, market context..."/></label>
  <label>Notes (optional)<textarea rows="2" value={v.notes} onChange={event=>set('notes',event.target.value)} placeholder="Any additional observations..."/></label>
  <div className="modal-actions"><button className="btn subtle" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!valid||!sizingValid} onClick={()=>onSave({...v,investmentAmount:v.quantityMode==='investment'?Number(v.investmentAmount):null,status:v.status||'Planned'})}>Save dated watchlist</button></div>
 </Modal>;
}
