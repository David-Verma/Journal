import React, { useEffect, useMemo, useState } from 'react';
import { LayoutDashboard, ListPlus, CandlestickChart, History, CalendarDays, CalendarOff, ChartNoAxesCombined, BookOpen, Settings, Search, Plus, Download, Upload, Moon, Sun, Menu, X, ChevronDown, Trash2, Pencil, Eye, TrendingUp, TrendingDown, Wallet, Target, ShieldCheck, CircleHelp, LogOut, FileSpreadsheet, Filter, Check, AlertTriangle, Bot, Send, LockKeyhole, ArrowUpRight, Clock3, Activity } from 'lucide-react';
import { api } from './services/api.js';
import Modal from './components/Modal.jsx';
import WatchlistDashboard from './features/watchlist/WatchlistDashboard.jsx';
import StockLibraryPage from './features/watchlist/StockLibraryPage.jsx';
import TradeModal from './features/trading/TradeModal.jsx';
import { grossPnl, indiaDate, indiaTime, money, nextTradingDate as nextMarketDate, pnl } from './utils/trading.js';
import { calculateDailyPerformance, calculateRecordedStockPnl, shiftCalendarMonth, summarizeMonth, summarizeWeek, weekStartForDate } from './utils/calendarPerformance.js';

const today = () => indiaDate();
const displayIndiaDate = value => new Intl.DateTimeFormat('en-IN', { timeZone:'Asia/Kolkata', weekday:'long', day:'numeric', month:'long', year:'numeric' }).format(new Date(`${value}T12:00:00+05:30`));
const firstName = name => { const value=String(name||'Trader').trim().split(/\s+/)[0]; return value ? value[0].toUpperCase()+value.slice(1) : 'Trader'; };
const id = () => crypto.randomUUID ? crypto.randomUUID() : String(Date.now()+Math.random());
const seed = {
  watchlists: [], trades: [], strategies: ['Breakout','Pullback','Reversal','Support / Resistance','Other'],
  profile: {name:'Trader', email:'local@record.app'}
};
function load(){ try { return {...seed,...JSON.parse(localStorage.getItem('record-data')||'{}')}; } catch { return seed; } }
const navGroups = [
  ['WORKSPACE', [['Dashboard',LayoutDashboard],['Watchlists',ListPlus]]],
  ['TRADING', [['Open Trades',CandlestickChart],['Trade History',History],['Calendar',CalendarDays],['Holidays',CalendarOff]]]
];
function App(){
 const [db,setDb]=useState(seed), [page,setPage]=useState('Dashboard'), [query,setQuery]=useState(''), [dark,setDark]=useState(()=>localStorage.getItem('record-theme')!=='light'), [mobile,setMobile]=useState(false), [modal,setModal]=useState(null), [editing,setEditing]=useState(null), [notice,setNotice]=useState(''), [watchlistAction,setWatchlistAction]=useState(null), [marketDate,setMarketDate]=useState(indiaDate()), [historyDate,setHistoryDate]=useState(indiaDate());
 const [month,setMonth]=useState(today().slice(0,7));
 const [token,setToken]=useState(localStorage.getItem('record-token')||''),[authReady,setAuthReady]=useState(false),[user,setUser]=useState(null),[syncError,setSyncError]=useState('');
 useEffect(()=>{let active=true;(async()=>{if(!token){setAuthReady(true);return;}try{const me=await api('/me');const remote=await api('/data');if(!active)return;setUser(me.user);setDb({...seed,...remote.data,profile:{...remote.data.profile,...me.user}});setAuthReady(true);}catch(e){localStorage.removeItem('record-token');setToken('');setUser(null);setAuthReady(true);}})();return()=>{active=false};},[token]);
 useEffect(()=>{const timer=window.setInterval(()=>{const next=indiaDate();setMarketDate(current=>current===next?current:next);},30000);return()=>window.clearInterval(timer);},[]);
 useEffect(()=>{localStorage.setItem('record-theme',dark?'dark':'light');},[dark]);
 useEffect(()=>setHistoryDate(marketDate),[marketDate]);
 useEffect(()=>{if(!token||!authReady)return;const t=setTimeout(()=>{api('/data',{method:'PUT',body:JSON.stringify({data:db})}).then(()=>setSyncError('')).catch(e=>setSyncError(e.message));},500);return()=>clearTimeout(t);},[db,token,authReady]);
 useEffect(()=>{if(notice){const t=setTimeout(()=>setNotice(''),2600);return()=>clearTimeout(t)}},[notice]);
 function signOut(){localStorage.removeItem('record-token');setToken('');setUser(null);setDb(seed);setPage('Dashboard');setAuthReady(true);}
 function onAuthenticated(result){localStorage.setItem('record-token',result.token);setUser(result.user);setToken(result.token);setAuthReady(false);}
 if(!authReady)return <div className="auth-screen"><div className="auth-card"><div className="brand-mark">R</div><h2>Loading your RECORD</h2><p>Connecting securely to your private workspace…</p></div></div>;
 if(!token)return <AuthScreen onAuthenticated={onAuthenticated}/>;
  const closed=db.trades.filter(t=>t.status==='Closed'), open=db.trades.filter(t=>t.status==='Open');
  const todayOpen=open.filter(trade=>tradeDate(trade)===marketDate), earlierOpen=open.filter(trade=>tradeDate(trade)!==marketDate);
 const total=closed.reduce((a,t)=>a+pnl(t),0), wins=closed.filter(t=>pnl(t)>0).length, losses=closed.filter(t=>pnl(t)<0).length;
 const winRate=closed.length?wins/closed.length*100:0;
 const update=(key,value)=>setDb(d=>({...d,[key]:value}));
 function addWatch(item){if(modal?.editId){update('watchlists',db.watchlists.map(w=>w.id===modal.editId?{...w,...item}:w));setNotice('Watchlist idea updated');}else{update('watchlists',[{...item,id:id(),createdAt:new Date().toISOString(),status:'Planned'},...db.watchlists]);setNotice('Stock saved for that date');}setModal(null);}
  function saveTrade(item){const now=new Date(),time=indiaTime(now),wasClosed=editing?.status==='Closed';const trade={...item,stockName:item.stockName||item.symbol,entryTime:item.entryTime||time,entryAt:editing?.entryAt||now.toISOString(),...(item.status==='Closed'?{exitDate:item.exitDate||marketDate,exitTime:item.exitTime||editing?.exitTime||(editing?'':time),exitAt:wasClosed?(editing?.exitAt||null):now.toISOString()}:{exit:'',exitTime:'',exitAt:null})};if(editing){update('trades',db.trades.map(t=>t.id===editing.id?{...t,...trade}:t));}else{update('trades',[{...trade,id:id(),createdAt:now.toISOString()},...db.trades]);}if(item.watchlistItemId&&item.watchlistId){api(`/watchlists/${item.watchlistId}/items/${item.watchlistItemId}`,{method:'PUT',body:JSON.stringify({status:'Trade Taken'})}).then(()=>window.dispatchEvent(new Event('record:watchlists-refresh'))).catch(e=>setNotice(`Trade saved; watchlist status could not sync: ${e.message}`));}else if(item.watchlistId){update('watchlists',db.watchlists.map(w=>w.id===item.watchlistId?{...w,status:'Executed'}:w));}setModal(null);setEditing(null);setNotice('Trade saved successfully');}
 function changeWatch(idv,patch){update('watchlists',db.watchlists.map(w=>w.id===idv?{...w,...patch}:w));}
 function openWatchlistAction(action){setWatchlistAction({action,requestId:id()});setPage('Watchlists');}
 function removeWatch(idv){if(confirm('Delete this planned stock?'))update('watchlists',db.watchlists.filter(w=>w.id!==idv));}
 function removeTrade(idv){if(confirm('Delete this trade permanently?'))update('trades',db.trades.filter(t=>t.id!==idv));}
 function execute(w){setEditing(null);setModal({type:'trade',prefill:{...w,watchlistId:w.id,status:'Open'}});}
 function executeWatchlistItem(item,workspace){setEditing(null);setModal({type:'trade',prefill:{...item,sl:item.stopLoss,date:workspace.tradingDate,tradeType:workspace.tradingType,watchlistId:workspace._id,watchlistItemId:item._id,status:'Open'}});}
 async function exportJSON(){try{const backup=await api('/watchlist-backup');const payload={...db,watchlistWorkspaces:backup.watchlists,stockLibrary:backup.stocks};const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});download(blob,'record-backup-'+today()+'.json');}catch(e){setNotice(`Backup export failed: ${e.message}`);}}
 function exportCSV(){const rows=[['Date','Stock','Direction','Type','Entry','Exit','SL','Target','Quantity','Charges','Status','Net P&L','Strategy','Notes'],...db.trades.map(t=>[t.date,t.symbol,t.direction,t.tradeType,t.entry,t.exit,t.sl,t.target,t.quantity,t.charges,t.status,t.status==='Closed'?pnl(t):'',t.strategy,t.notes])];const csv=rows.map(r=>r.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\n');download(new Blob([csv],{type:'text/csv'}),'record-trades-'+today()+'.csv');}
 function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();URL.revokeObjectURL(a.href);}
 function importJSON(e){const f=e.target.files?.[0];if(!f)return;const r=new FileReader();r.onload=async()=>{try{const v=JSON.parse(String(r.result||''));if(!Array.isArray(v.watchlists)||!Array.isArray(v.trades))throw new Error('Invalid RECORD backup file');if(confirm('Replace current RECORD data with this backup? New workspace and library entries will be safely added without deleting existing cloud watchlists.')){const {watchlistWorkspaces,stockLibrary,...recordData}=v;setDb({...seed,...recordData});if(Array.isArray(watchlistWorkspaces)||Array.isArray(stockLibrary)){await api('/watchlist-backup/restore',{method:'POST',body:JSON.stringify({watchlists:Array.isArray(watchlistWorkspaces)?watchlistWorkspaces:[],stocks:Array.isArray(stockLibrary)?stockLibrary:[]})});setNotice('Backup restored; dated watchlists and library were added safely');}else setNotice('Backup restored');}}catch(error){setNotice(error instanceof Error?`Backup restore failed: ${error.message}`:'Invalid RECORD backup file');}};r.readAsText(f);e.target.value='';}
 return <div className={dark?'app dark':'app light'}>
  <aside className={'sidebar '+(mobile?'show':'')}>
   <div className="brand"><button type="button" className="brand-home" aria-label="Go to Dashboard" onClick={()=>{setPage('Dashboard');setMobile(false);}}><span className="brand-mark">R</span><span><b>RECORD</b><small>TRADING JOURNAL</small></span></button><button className="icon-btn close-nav" onClick={()=>setMobile(false)}><X size={18}/></button></div>
   <div className="workspace"><span className="avatar">{(user?.name||'T').slice(0,1).toUpperCase()}</span><div><b>{user?.name||'Personal Workspace'}</b><small>Private cloud workspace</small></div><ShieldCheck size={15}/></div>
   <nav>{navGroups.map(([groupLabel,items]) => <div className="nav-group" key={groupLabel}>
     <div className="nav-label">{groupLabel}</div>
      {items.map(([label,Icon]) => <button key={label} className={page===label?'nav-item active':'nav-item'} onClick={()=>{setPage(label);setMobile(false)}}><Icon size={18}/><span>{label}</span>{label==='Open Trades'&&todayOpen.length>0&&<em>{todayOpen.length}</em>}</button>)}
   </div>)}</nav>
   <div className="sidebar-bottom"><div className="storage-note"><ShieldCheck size={17}/><div><b>Private cloud sync</b><small>Account-owned database</small></div></div><div className="profile"><span className="avatar">{(user?.name||'T').slice(0,1).toUpperCase()}</span><div><b>{user?.name||'Trader'}</b><small>{user?.email}</small></div><button className="icon-btn" title="Sign out" onClick={signOut}><LogOut size={17}/></button></div></div>
  </aside>
  {mobile&&<div className="scrim" onClick={()=>setMobile(false)}></div>}
  <main className="main">
   <header className="topbar"><div className="top-left"><button className="icon-btn menu-btn" onClick={()=>setMobile(true)} aria-label="Open navigation"><Menu/></button><div className="portfolio-heading"><span className="portfolio-logo">R</span><div><b>{firstName(user?.name)} Portfolio</b><small>{page==='Dashboard'?'Your trading overview':page}</small></div></div></div><div className="top-actions"><button className="icon-btn theme-toggle" onClick={()=>setDark(!dark)} title={dark?'Switch to light mode':'Switch to dark mode'} aria-label={dark?'Switch to light mode':'Switch to dark mode'}>{dark?<Sun size={18}/>:<Moon size={18}/>}</button><button className="btn subtle signout-btn" onClick={signOut}><LogOut size={15}/> Sign out</button><span className="top-avatar">{(user?.name||'T').slice(0,1).toUpperCase()}</span></div></header>
   <div className="content">
    {page==='Dashboard'&&<Dashboard total={total} wins={wins} losses={losses} winRate={winRate} trades={db.trades} date={marketDate} onWatchlistAction={openWatchlistAction}/>}
    {page==='Watchlists'&&<WatchlistDashboard pro={true} strategies={db.strategies||[]} trades={db.trades} onRecordTrade={executeWatchlistItem} onOpenLibrary={()=>setPage('Stock Library')} initialAction={watchlistAction} onActionHandled={()=>setWatchlistAction(null)}/>}
    {page==='Stock Library'&&<StockLibraryPage pro={true}/>}
    {page==='Open Trades'&&<Trades rows={todayOpen} earlierRows={earlierOpen} date={marketDate} setEditing={setEditing} setModal={setModal} totalOpen={todayOpen.length}/>}
    {page==='Trade History'&&<HistoryPage allRows={db.trades} date={historyDate} setDate={setHistoryDate} query={query} setQuery={setQuery} setEditing={setEditing} setModal={setModal}/>}
    {page==='Calendar'&&<CalendarPage db={db} month={month} setMonth={setMonth} basic={false}/>}
    {page==='Holidays'&&<HolidayCalendarPage/>}
   </div>
    <footer>RECORD <span>•</span> Private trading journal <span>•</span> {syncError?`Sync issue: ${syncError}`:'Cloud sync enabled'}</footer>
  </main>
  {modal?.type==='watch'&&<WatchModal onClose={()=>setModal(null)} onSave={addWatch} strategies={db.strategies} initial={modal.prefill}/>}
  {modal?.type==='trade'&&<TradeModal onClose={()=>{setModal(null);setEditing(null)}} onSave={saveTrade} initial={editing||modal.prefill||null} strategies={db.strategies}/>}
  {notice&&<div className="toast"><Check size={17}/>{notice}</div>}
 </div>
}
export default App;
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
function Header({eyebrow,title,sub,action}){return <div className="page-head"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{sub}</p></div>{action}</div>}
function Stat({label,value,sub,icon:Icon,tone='neutral'}){return <div className="stat-card"><div className="stat-top"><span>{label}</span><span className={'stat-icon '+tone}><Icon size={18}/></span></div><strong>{value}</strong><small>{sub}</small></div>}
function Dashboard({total,wins,losses,winRate,trades,date,onWatchlistAction}){
 const [todayCounts,setTodayCounts]=useState({planned:0,pending:0});
 const [nextSession,setNextSession]=useState('');
 useEffect(()=>{
  let active=true;
  const loadToday=async()=>{
   try{
    const today=indiaDate();
    const {watchlists=[]}=await api('/watchlists');
    const lists=watchlists.filter(list=>list.tradingDate===today);
    const details=await Promise.all(lists.map(list=>api(`/watchlists/${list._id}`)));
    const items=details.flatMap(result=>result.items||[]);
    if(active)setTodayCounts({planned:items.length,pending:items.filter(item=>!item.outcome||item.outcome==='Pending').length});
   }catch{if(active)setTodayCounts({planned:0,pending:0});}
  };
  loadToday();
  window.addEventListener('record:watchlists-refresh',loadToday);
  return()=>{active=false;window.removeEventListener('record:watchlists-refresh',loadToday);};
 },[]);
 useEffect(()=>{
  let active=true;
  const loadNextSession=async()=>{
   let holidays=[];
   try{const result=await api('/market-days');holidays=(result.days||[]).filter(day=>day.isHoliday).map(day=>day.date);}catch{}
   const next=nextMarketDate(date,holidays);
   if(active)setNextSession(displayIndiaDate(next));
  };
  loadNextSession();
  window.addEventListener('record:market-days-refresh',loadNextSession);
  return()=>{active=false;window.removeEventListener('record:market-days-refresh',loadNextSession);};
 },[date]);
 return <div className="record-dashboard">
  <Header eyebrow="YOUR TRADING WORKSPACE" title="Dashboard" sub="A clear view of your performance and plans for the trading day."/>
  <div className="stat-grid dashboard-stats"><Stat label="Net realized P&L" value={money(total)} sub="Closed trades, after charges" icon={Wallet} tone={total>=0?'green':'red'}/><Stat label="Win rate" value={winRate.toFixed(1)+'%'} sub={`${wins} wins · ${losses} losses`} icon={Target} tone="blue"/></div>
  <section className="dashboard-focus-grid" aria-label="Trading day shortcuts">
   <article className="dashboard-action-card plan-card"><div className="dashboard-card-icon"><CalendarDays size={25}/></div><div className="dashboard-card-copy"><span className="eyebrow">PLAN AHEAD</span><h2>Add Stock for Next Trading Day</h2><p>Build your watchlist and get tomorrow’s ideas ready before the market opens.</p><span className="next-session-date"><CalendarDays size={14}/> Next session · {nextSession||displayIndiaDate(nextMarketDate(date))}</span></div><button className="btn primary dashboard-card-button" onClick={()=>onWatchlistAction('tomorrow')}>Add Stocks <ArrowUpRight size={18}/></button></article>
   <article className="dashboard-action-card today-card"><div className="dashboard-card-icon today-icon"><CandlestickChart size={25}/></div><div className="dashboard-card-copy"><span className="eyebrow">TODAY’S SESSION</span><h2>Today’s Stocks</h2><p>Keep track of the stocks planned for today and the results you’ve recorded.</p></div><div className="today-counts"><div><strong>{todayCounts.planned}</strong><span>Planned</span></div><div><strong>{trades.filter(trade=>trade.status==='Closed'&&(trade.exitDate||trade.date)===indiaDate()).length}</strong><span>Completed trades</span></div><div><strong>{todayCounts.pending}</strong><span>Pending</span></div></div><button className="btn subtle dashboard-card-button" onClick={()=>onWatchlistAction('today')}>View Today’s Stocks <ArrowUpRight size={18}/></button></article>
  </section>
 </div>;
}
function Empty({icon:Icon,title,text}){return <div className="empty"><span><Icon size={22}/></span><b>{title}</b><p>{text}</p></div>}
const tradeTime = (trade, field) => {
  const value = trade[field];
  if (value) return value;
  const timestamp = field === 'entryTime' ? trade.entryAt || trade.createdAt : trade.exitAt;
  return timestamp ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(timestamp)) : '—';
};
const tradeOutcome = trade => pnl(trade) > 0 ? 'Win' : pnl(trade) < 0 ? 'Loss' : 'Neutral';
const directionLabel = trade => trade.direction === 'Short' ? 'Sell' : 'Buy';
const tradeDate = trade => trade.date || (trade.createdAt ? indiaDate(new Date(trade.createdAt)) : '');

function OpenTradeRows({rows,showDate=false,setEditing,setModal}) {
 return <div className="table-wrap"><table className="journal-table"><thead><tr>{showDate&&<th>Trade date</th>}<th>Stock</th><th>Position</th><th>Entry</th><th>Quantity / lots</th><th>Stop loss</th><th>Target</th><th>Entry time</th><th>State</th><th>Action</th></tr></thead><tbody>{rows.map(trade=><tr key={trade.id}>{showDate&&<td>{tradeDate(trade)}</td>}<td><b>{trade.stockName||trade.symbol}</b><small className="trade-symbol">{trade.symbol}</small></td><td><span className={`position-chip ${directionLabel(trade).toLowerCase()}`}>{directionLabel(trade)}</span></td><td>{money(trade.entry)}</td><td>{trade.quantity||'—'}</td><td>{trade.sl ? money(trade.sl) : '—'}</td><td>{trade.target ? money(trade.target) : '—'}</td><td><span className="trade-time"><Clock3 size={13}/>{tradeTime(trade,'entryTime')}</span></td><td><span className="trade-state"><i/>Active · Pending exit</span></td><td><button className="mini-action success" onClick={()=>{setEditing(trade);setModal({type:'trade'});}}>Record exit</button></td></tr>)}</tbody></table></div>;
}

function Trades({rows,earlierRows,date,setEditing,setModal,totalOpen}) {
 return <div className="trade-page">
  <Header eyebrow="LIVE SESSION · ASIA/KOLKATA" title="Open Trades" sub={`Active positions opened on ${date}. Older open positions stay with their original trading date.`} action={<button className="btn primary" onClick={()=>{setEditing(null);setModal({type:'trade'});}}><Plus size={17}/> Record trade</button>}/>
  <section className="trade-live-summary"><div className="trade-live-icon"><Activity size={20}/></div><div><span>Today’s open positions</span><strong>{totalOpen}</strong></div><small>{totalOpen === 1 ? 'position awaiting an exit' : 'positions awaiting an exit'}</small></section>
  <section className="panel table-panel journal-table-panel">
   {rows.length ? <OpenTradeRows rows={rows} setEditing={setEditing} setModal={setModal}/> : <Empty icon={CandlestickChart} title="No active trades today" text="Trades opened today will appear here. Earlier open positions remain separate below."/>}
  </section>
  {earlierRows.length>0&&<details className="older-open-panel"><summary><span>Earlier open positions</span><b>{earlierRows.length}</b><small>Original trade dates shown separately</small></summary><div className="panel table-panel journal-table-panel"><OpenTradeRows rows={earlierRows} showDate setEditing={setEditing} setModal={setModal}/></div></details>}
 </div>;
}

function HistoryPage({allRows,date,setDate,query,setQuery,setEditing,setModal}) {
 const dailyTrades=allRows.filter(trade=>trade.status==='Closed'&&(trade.exitDate||trade.date)===date);
 const rows=dailyTrades.filter(trade=>`${trade.symbol||''} ${trade.stockName||''} ${trade.strategy||''}`.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>tradeTime(b,'exitTime').localeCompare(tradeTime(a,'exitTime')));
 const wins=dailyTrades.filter(trade=>pnl(trade)>0), losses=dailyTrades.filter(trade=>pnl(trade)<0), neutral=dailyTrades.filter(trade=>pnl(trade)===0);
 const totalProfit=wins.reduce((sum,trade)=>sum+pnl(trade),0), totalLoss=Math.abs(losses.reduce((sum,trade)=>sum+pnl(trade),0));
 const net=dailyTrades.reduce((sum,trade)=>sum+pnl(trade),0), winRate=dailyTrades.length?wins.length/dailyTrades.length*100:0;
 const metrics=[['Total trades',dailyTrades.length,''],['Winning trades',wins.length,'green'],['Losing trades',losses.length,'red'],['Neutral trades',neutral.length,'neutral'],['Total profit',money(totalProfit),'green'],['Total loss',money(totalLoss),'red'],['Net realized P&L',money(net),net>0?'green':net<0?'red':'neutral'],['Daily win rate',`${winRate.toFixed(1)}%`,'']];
 return <div className="trade-page">
  <Header eyebrow="DAILY RESULTS · ASIA/KOLKATA" title="Trade History" sub="Review completed trades and realized performance for the selected trading day." action={<div className="history-head-actions"><div className="trade-date-filter"><label htmlFor="history-date">Trading date</label><input id="history-date" type="date" value={date} onChange={event=>setDate(event.target.value)}/></div><button className="btn primary" onClick={()=>{setEditing(null);setModal({type:'trade'});}}><Plus size={16}/> Record trade</button></div>}/>
  <section className="daily-performance-grid" aria-label="Daily performance summary">{metrics.map(([label,value,tone])=><div className={`daily-performance-card ${tone}`} key={label}><span>{label}</span><strong>{value}</strong></div>)}</section>
  <div className="history-toolbar"><div><h2>Completed trades</h2><p>{dailyTrades.length} trades on {date}</p></div><div className="searchbar"><Search size={16}/><input placeholder="Search stock or strategy" value={query} onChange={event=>setQuery(event.target.value)}/><span>{rows.length} shown</span></div></div>
  <section className="panel table-panel journal-table-panel">
   {rows.length ? <div className="table-wrap"><table className="journal-table history-table"><thead><tr><th>Stock</th><th>Position</th><th>Entry</th><th>Exit</th><th>Qty</th><th>Gross P&amp;L</th><th>Charges</th><th>Net P&amp;L</th><th>Outcome</th><th>Entry time</th><th>Exit time</th><th>Action</th></tr></thead><tbody>{rows.map(trade=>{const outcome=tradeOutcome(trade);return <tr key={trade.id}><td><b>{trade.stockName||trade.symbol}</b><small className="trade-symbol">{trade.symbol}</small></td><td><span className={`position-chip ${directionLabel(trade).toLowerCase()}`}>{directionLabel(trade)}</span></td><td>{money(trade.entry)}</td><td>{money(trade.exit)}</td><td>{trade.quantity||'—'}</td><td className={grossPnl(trade)>0?'positive':grossPnl(trade)<0?'negative':'neutral-value'}>{money(grossPnl(trade))}</td><td>{money(trade.charges||0)}</td><td className={pnl(trade)>0?'positive':pnl(trade)<0?'negative':'neutral-value'}>{money(pnl(trade))}</td><td><span className={`outcome-chip ${outcome.toLowerCase()}`}>{outcome}</span></td><td>{tradeTime(trade,'entryTime')}</td><td>{tradeTime(trade,'exitTime')}</td><td><button className="mini-action" title="Edit trade" onClick={()=>{setEditing(trade);setModal({type:'trade'});}}><Pencil size={14}/></button></td></tr>;})}</tbody></table></div> : <Empty icon={History} title="No completed trades for this date" text={date===indiaDate()?'Closed trades from today will appear here automatically. Choose another date above to review a previous session.':'Choose another date above or record a trade for this session.'}/>}
  </section>
 </div>;
}
function HolidayCalendarPage() {
 const [holidays,setHolidays]=useState([]), [month,setMonth]=useState(indiaDate().slice(0,7)), [selected,setSelected]=useState(indiaDate()), [note,setNote]=useState('Exchange holiday'), [loading,setLoading]=useState(true), [busy,setBusy]=useState(false), [error,setError]=useState('');
 useEffect(()=>{let active=true;api('/market-days').then(result=>{if(active)setHolidays(result.days||[]);}).catch(loadError=>{if(active)setError(loadError.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[]);
 const [year,monthNumber]=month.split('-').map(Number);
 const offset=(new Date(year,monthNumber-1,1).getDay()+6)%7;
 const daysInMonth=new Date(year,monthNumber,0).getDate();
 const cells=[...Array(offset).fill(null),...Array.from({length:daysInMonth},(_,index)=>index+1)];
 const selectedHoliday=holidays.find(day=>day.date===selected&&day.isHoliday);
 const holidayDates=holidays.filter(day=>day.isHoliday).map(day=>day.date);
 function shiftMonth(amount){const current=new Date(`${month}-01T12:00:00Z`);current.setUTCMonth(current.getUTCMonth()+amount);setMonth(`${current.getUTCFullYear()}-${String(current.getUTCMonth()+1).padStart(2,'0')}`);}
 async function toggleHoliday(){setBusy(true);setError('');try{await api(`/market-days/${selected}`,{method:'PUT',body:JSON.stringify({isHoliday:!selectedHoliday,note:note.trim()||'Exchange holiday'})});const result=await api('/market-days');setHolidays(result.days||[]);window.dispatchEvent(new Event('record:market-days-refresh'));}catch(saveError){setError(saveError.message||'Could not update holiday.');}finally{setBusy(false);}}
 return <div className="holiday-page">
  <Header eyebrow="MARKET CALENDAR · ASIA/KOLKATA" title="Market holidays" sub="Mark exchange holidays manually. Weekends are already skipped when finding the next trading session."/>
  <section className="holiday-next-session"><span className="holiday-next-icon"><CalendarDays size={22}/></span><div><small>SELECTED DATE</small><b>{displayIndiaDate(selected)}</b></div><ArrowUpRight size={17}/><div><small>NEXT TRADING SESSION</small><b>{displayIndiaDate(nextMarketDate(selected,holidayDates))}</b></div></section>
  {error&&<div className="watchlist-error" role="alert">{error}</div>}
  <div className="holiday-layout">
   <section className="panel holiday-calendar-panel">
    <div className="holiday-calendar-header"><div><span className="eyebrow">EXCHANGE DAYS</span><h2>{new Date(year,monthNumber-1,1).toLocaleDateString('en-IN',{month:'long',year:'numeric'})}</h2></div><div><button className="btn subtle" aria-label="Previous month" onClick={()=>shiftMonth(-1)}>‹</button><button className="btn subtle" aria-label="Next month" onClick={()=>shiftMonth(1)}>›</button></div></div>
    <div className="holiday-calendar-grid holiday-weekdays">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=><span key={day}>{day}</span>)}</div>
    <div className="holiday-calendar-grid">{cells.map((day,index)=>{if(!day)return <span className="holiday-blank" key={`blank-${index}`}/>;const date=`${month}-${String(day).padStart(2,'0')}`,marked=holidayDates.includes(date),isWeekend=(index+1)%7===0||(index+1)%7===6;return <button key={date} type="button" className={`holiday-day ${selected===date?'selected':''} ${marked?'marked':''} ${isWeekend?'weekend':''}`} onClick={()=>setSelected(date)} aria-pressed={selected===date}><b>{day}</b>{marked&&<i/>}</button>;})}</div>
    <div className="holiday-legend"><span><i className="holiday-mark-dot"/> Marked exchange holiday</span><span><i className="weekend-mark-dot"/> Weekend (skipped automatically)</span></div>
   </section>
   <section className="panel holiday-editor"><div className="holiday-editor-icon"><CalendarOff size={21}/></div><div><span className="eyebrow">HOLIDAY OVERRIDE</span><h2>{selectedHoliday?'Remove holiday':'Mark as holiday'}</h2><p>{selectedHoliday?`${displayIndiaDate(selected)} is currently skipped when planning the next trading day.`:`Mark ${displayIndiaDate(selected)} as a non-trading day for your account.`}</p></div><label>Holiday label<input value={selectedHoliday?.note||note} onChange={event=>setNote(event.target.value)} maxLength={200} placeholder="e.g. Exchange holiday"/></label><button className={`btn ${selectedHoliday?'subtle':'primary'}`} disabled={busy||loading} onClick={toggleHoliday}>{busy?'Saving…':selectedHoliday?'Remove holiday':'Mark selected date'}</button><small>Changes sync with Watchlists and are applied to “Add Stock for Next Trading Day”.</small></section>
  </div>
  <section className="panel holiday-list-panel"><div className="panel-head"><div><h3>Marked holidays</h3><p>{loading?'Loading holidays…':`${holidayDates.length} account-specific exchange holidays`}</p></div></div>{holidayDates.length?<div className="holiday-list">{holidays.filter(day=>day.isHoliday).map(day=><button type="button" className="holiday-list-row" key={day.date} onClick={()=>{setSelected(day.date);setMonth(day.date.slice(0,7));}}><span className="holiday-mark-dot"/><b>{displayIndiaDate(day.date)}</b><small>{day.note||'Exchange holiday'}</small><CalendarDays size={15}/></button>)}</div>:<p className="holiday-empty">No manually marked holidays yet. Weekends are skipped automatically.</p>}</section>
 </div>;
}

const calendarMoney = value => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', maximumFractionDigits: 0
}).format(value);

function CalendarPage({ db, month, setMonth, basic }) {
  const [selected, setSelected] = useState(today());
  const [weekStart, setWeekStart] = useState(() => weekStartForDate(today()));
  const [serverWatchlists, setServerWatchlists] = useState([]);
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
    const loadWatchlists = () => {
      setWatchlistsLoading(true);
      setWatchlistsError('');
      api('/watchlist-backup')
        .then(result => {
          if (active) setServerWatchlists(result.watchlists || []);
        })
        .catch(error => {
          if (active) setWatchlistsError(error instanceof Error ? error.message : 'Could not load dated stock results.');
        })
        .finally(() => {
          if (active) setWatchlistsLoading(false);
        });
    };
    loadWatchlists();
    window.addEventListener('record:watchlists-refresh', loadWatchlists);
    return () => {
      active = false;
      window.removeEventListener('record:watchlists-refresh', loadWatchlists);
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
  const getDay = date => calculateDailyPerformance(date, {
    trades,
    plannedStocks: plannedStocks.filter(stock => (stock.date || stock.tradingDate) === date),
    today: now
  });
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
      <span><i className="calendar-legend-dot empty"/> No trade / no result</span>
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
          <CalendarMetric label="No-trade stocks" value={selectedDay.noTrades}/>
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
function WatchModal({onClose,onSave,strategies,initial}){const [v,setV]=useState(()=>({date:today(),symbol:'',entry:'',sl:'',target:'',quantity:'',tradeType:'Intraday',strategy:strategies[0]||'',reason:'',notes:'',marker:'',labels:[],...(initial||{})}));const set=(k,x)=>setV(a=>({...a,[k]:x}));const valid=v.symbol.trim();const labels=['High Priority','Breakout','Support','Resistance','News','Watch Only'];return <Modal title="Add stock to dated watchlist" subtitle="Save a separate idea for this exact date. You can add the same stock again for another day." onClose={onClose}><div className="form-grid"><label>Stock / Symbol *<input autoFocus placeholder="e.g. RELIANCE" value={v.symbol} onChange={e=>set('symbol',e.target.value.toUpperCase())}/></label><label>Planned trading date *<input type="date" value={v.date} onChange={e=>set('date',e.target.value)}/></label><label>Trade type<select value={v.tradeType} onChange={e=>set('tradeType',e.target.value)}><option>Intraday</option><option>Swing</option><option>Positional</option></select></label><label>Strategy<select value={v.strategy} onChange={e=>set('strategy',e.target.value)}>{strategies.map(s=><option key={s}>{s}</option>)}</select></label><label>Planned entry (optional)<input type="number" step="0.05" value={v.entry} onChange={e=>set('entry',e.target.value)}/></label><label>Stop loss (optional)<input type="number" step="0.05" value={v.sl} onChange={e=>set('sl',e.target.value)}/></label><label>Target (optional)<input type="number" step="0.05" value={v.target} onChange={e=>set('target',e.target.value)}/></label><label>Planned quantity (optional)<input type="number" min="1" value={v.quantity} onChange={e=>set('quantity',e.target.value)}/></label></div><div className="watch-modal-colors"><b>Bookmark colour</b><div className="color-dots">{[['red','Red'],['green','Green'],['yellow','Yellow'],['blue','Blue'],['purple','Purple']].map(([c,label])=><button type="button" key={c} title={label} className={'color-dot '+c+(v.marker===c?' chosen':'')} onClick={()=>set('marker',v.marker===c?'':c)}/>)}</div></div><div className="watch-label-picker"><b>Quick labels</b><div>{labels.map(x=><button type="button" key={x} className={v.labels.includes(x)?'label-chip selected':'label-chip'} onClick={()=>set('labels',v.labels.includes(x)?v.labels.filter(y=>y!==x):[...v.labels,x])}>{v.labels.includes(x)?'✓ ': '+ '}{x}</button>)}</div></div><label>Why this stock? (optional)<textarea rows="2" value={v.reason} onChange={e=>set('reason',e.target.value)} placeholder="Setup, trigger, market context..."/></label><label>Notes (optional)<textarea rows="2" value={v.notes} onChange={e=>set('notes',e.target.value)} placeholder="Any additional observations..."/></label><div className="modal-actions"><button className="btn subtle" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!valid} onClick={()=>onSave({...v,status:v.status||'Planned'})}>Save dated watchlist</button></div></Modal>}
