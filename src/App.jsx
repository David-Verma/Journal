import React, { useEffect, useMemo, useState } from 'react';
import { LayoutDashboard, ListPlus, CandlestickChart, History, CalendarDays, ChartNoAxesCombined, BookOpen, Settings, Search, Plus, Download, Upload, Moon, Sun, Menu, X, ChevronDown, Trash2, Pencil, Eye, TrendingUp, TrendingDown, Wallet, Target, ShieldCheck, CircleHelp, LogOut, FileSpreadsheet, Filter, Check, AlertTriangle, Bot, Send, LockKeyhole } from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar, PieChart, Pie, Cell } from 'recharts';
import { api } from './services/api.js';
import Modal from './components/Modal.jsx';
import WatchlistDashboard from './features/watchlist/WatchlistDashboard.jsx';
import StockLibraryPage from './features/watchlist/StockLibraryPage.jsx';
import TradeModal from './features/trading/TradeModal.jsx';
import { money, pnl } from './utils/trading.js';
import { calculateDailyPerformance, calculateRecordedStockPnl, shiftCalendarMonth, summarizeMonth, summarizeWeek, weekStartForDate } from './utils/calendarPerformance.js';

const today = () => { const date=new Date(); return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`; };
const id = () => crypto.randomUUID ? crypto.randomUUID() : String(Date.now()+Math.random());
const seed = {
  watchlists: [], trades: [], strategies: ['Breakout','Pullback','Reversal','Support / Resistance','Other'],
  profile: {name:'Trader', email:'local@record.app'}
};
function load(){ try { return {...seed,...JSON.parse(localStorage.getItem('record-data')||'{}')}; } catch { return seed; } }
const navGroups = [
  ['WORKSPACE', [['Dashboard',LayoutDashboard],['Watchlists',ListPlus],['Stock Library',BookOpen],['Daily Planning',ListPlus]]],
  ['TRADING', [['Open Trades',CandlestickChart],['Trade History',History],['Calendar',CalendarDays],['Analytics',ChartNoAxesCombined]]],
  ['PERSONAL', [['Journal',BookOpen],['AI Assistant',Bot]]],
  ['PREFERENCES', [['Settings',Settings]]]
];
function App(){
 const [db,setDb]=useState(seed), [page,setPage]=useState('Dashboard'), [query,setQuery]=useState(''), [basic,setBasic]=useState(true), [dark,setDark]=useState(true), [mobile,setMobile]=useState(false), [modal,setModal]=useState(null), [editing,setEditing]=useState(null), [notice,setNotice]=useState(''), [watchlistAction,setWatchlistAction]=useState(null);
 const [month,setMonth]=useState(today().slice(0,7));
 const [token,setToken]=useState(localStorage.getItem('record-token')||''),[authReady,setAuthReady]=useState(false),[user,setUser]=useState(null),[syncError,setSyncError]=useState('');
 useEffect(()=>{let active=true;(async()=>{if(!token){setAuthReady(true);return;}try{const me=await api('/me');const remote=await api('/data');if(!active)return;setUser(me.user);setDb({...seed,...remote.data,profile:{...remote.data.profile,...me.user}});setBasic(remote.data.profile?.watchlistMode!=='pro');setAuthReady(true);}catch(e){localStorage.removeItem('record-token');setToken('');setUser(null);setAuthReady(true);}})();return()=>{active=false};},[token]);
 useEffect(()=>{if(!token||!authReady)return;const t=setTimeout(()=>{api('/data',{method:'PUT',body:JSON.stringify({data:db})}).then(()=>setSyncError('')).catch(e=>setSyncError(e.message));},500);return()=>clearTimeout(t);},[db,token,authReady]);
 useEffect(()=>{if(notice){const t=setTimeout(()=>setNotice(''),2600);return()=>clearTimeout(t)}},[notice]);
 function signOut(){localStorage.removeItem('record-token');setToken('');setUser(null);setDb(seed);setPage('Dashboard');setAuthReady(true);}
 function onAuthenticated(result){localStorage.setItem('record-token',result.token);setUser(result.user);setToken(result.token);setAuthReady(false);}
 if(!authReady)return <div className="auth-screen"><div className="auth-card"><div className="brand-mark">R</div><h2>Loading your RECORD</h2><p>Connecting securely to your private workspace…</p></div></div>;
 if(!token)return <AuthScreen onAuthenticated={onAuthenticated}/>;
 const closed=db.trades.filter(t=>t.status==='Closed'), open=db.trades.filter(t=>t.status==='Open');
 const total=closed.reduce((a,t)=>a+pnl(t),0), wins=closed.filter(t=>pnl(t)>0).length, losses=closed.filter(t=>pnl(t)<0).length;
 const winRate=closed.length?wins/closed.length*100:0, grossWin=closed.filter(t=>pnl(t)>0).reduce((a,t)=>a+pnl(t),0), grossLoss=Math.abs(closed.filter(t=>pnl(t)<0).reduce((a,t)=>a+pnl(t),0));
 const update=(key,value)=>setDb(d=>({...d,[key]:value}));
 function addWatch(item){if(modal?.editId){update('watchlists',db.watchlists.map(w=>w.id===modal.editId?{...w,...item}:w));setNotice('Watchlist idea updated');}else{update('watchlists',[{...item,id:id(),createdAt:new Date().toISOString(),status:'Planned'},...db.watchlists]);setNotice('Stock saved for that date');}setModal(null);}
 function saveTrade(item){ if(editing){update('trades',db.trades.map(t=>t.id===editing.id?{...t,...item}:t));}else{update('trades',[{...item,id:id(),createdAt:new Date().toISOString()},...db.trades]);} if(item.watchlistItemId&&item.watchlistId){api(`/watchlists/${item.watchlistId}/items/${item.watchlistItemId}`,{method:'PUT',body:JSON.stringify({status:'Trade Taken'})}).then(()=>window.dispatchEvent(new Event('record:watchlists-refresh'))).catch(e=>setNotice(`Trade saved; watchlist status could not sync: ${e.message}`));}else if(item.watchlistId){update('watchlists',db.watchlists.map(w=>w.id===item.watchlistId?{...w,status:'Executed'}:w));} setModal(null);setEditing(null);setNotice('Trade saved successfully');}
 function changeWatch(idv,patch){update('watchlists',db.watchlists.map(w=>w.id===idv?{...w,...patch}:w));}
 function openWatchlistAction(action){setWatchlistAction({action,requestId:id()});setPage('Watchlists');}
 function removeWatch(idv){if(confirm('Delete this planned stock?'))update('watchlists',db.watchlists.filter(w=>w.id!==idv));}
 function removeTrade(idv){if(confirm('Delete this trade permanently?'))update('trades',db.trades.filter(t=>t.id!==idv));}
 function execute(w){setEditing(null);setModal({type:'trade',prefill:{...w,watchlistId:w.id,status:'Open'}});}
 function executeWatchlistItem(item,workspace){setEditing(null);setModal({type:'trade',prefill:{...item,sl:item.stopLoss,date:workspace.tradingDate,tradeType:workspace.tradingType,watchlistId:workspace._id,watchlistItemId:item._id,status:'Open'}});}
 function changeMode(mode){setBasic(mode==='basic');setDb(current=>({...current,profile:{...(current.profile||{}),watchlistMode:mode}}));}
 async function exportJSON(){try{const backup=await api('/watchlist-backup');const payload={...db,watchlistWorkspaces:backup.watchlists,stockLibrary:backup.stocks};const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});download(blob,'record-backup-'+today()+'.json');}catch(e){setNotice(`Backup export failed: ${e.message}`);}}
 function exportCSV(){const rows=[['Date','Stock','Direction','Type','Entry','Exit','SL','Target','Quantity','Charges','Status','Net P&L','Strategy','Notes'],...db.trades.map(t=>[t.date,t.symbol,t.direction,t.tradeType,t.entry,t.exit,t.sl,t.target,t.quantity,t.charges,t.status,t.status==='Closed'?pnl(t):'',t.strategy,t.notes])];const csv=rows.map(r=>r.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\n');download(new Blob([csv],{type:'text/csv'}),'record-trades-'+today()+'.csv');}
 function download(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();URL.revokeObjectURL(a.href);}
 function importJSON(e){const f=e.target.files?.[0];if(!f)return;const r=new FileReader();r.onload=async()=>{try{const v=JSON.parse(String(r.result||''));if(!Array.isArray(v.watchlists)||!Array.isArray(v.trades))throw new Error('Invalid RECORD backup file');if(confirm('Replace current RECORD data with this backup? New workspace and library entries will be safely added without deleting existing cloud watchlists.')){const {watchlistWorkspaces,stockLibrary,...recordData}=v;setDb({...seed,...recordData});if(Array.isArray(watchlistWorkspaces)||Array.isArray(stockLibrary)){await api('/watchlist-backup/restore',{method:'POST',body:JSON.stringify({watchlists:Array.isArray(watchlistWorkspaces)?watchlistWorkspaces:[],stocks:Array.isArray(stockLibrary)?stockLibrary:[]})});setNotice('Backup restored; dated watchlists and library were added safely');}else setNotice('Backup restored');}}catch(error){setNotice(error instanceof Error?`Backup restore failed: ${error.message}`:'Invalid RECORD backup file');}};r.readAsText(f);e.target.value='';}
 const filteredTrades=db.trades.filter(t=>(t.symbol||'').toLowerCase().includes(query.toLowerCase())||(t.strategy||'').toLowerCase().includes(query.toLowerCase()));
 return <div className={dark?'app dark':'app light'}>
  <aside className={'sidebar '+(mobile?'show':'')}>
   <div className="brand"><div className="brand-mark">R</div><div><b>RECORD</b><small>TRADING JOURNAL</small></div><button className="icon-btn close-nav" onClick={()=>setMobile(false)}><X size={18}/></button></div>
   <div className="workspace"><span className="avatar">{(user?.name||'T').slice(0,1).toUpperCase()}</span><div><b>{user?.name||'Personal Workspace'}</b><small>Private cloud workspace</small></div><ShieldCheck size={15}/></div>
   <nav>{navGroups.map(([groupLabel,items]) => <div className="nav-group" key={groupLabel}>
     <div className="nav-label">{groupLabel}</div>
     {items.map(([label,Icon]) => <button key={label} className={page===label?'nav-item active':'nav-item'} onClick={()=>{setPage(label);setMobile(false)}}><Icon size={18}/><span>{label}</span>{label==='Open Trades'&&open.length>0&&<em>{open.length}</em>}</button>)}
   </div>)}</nav>
   <div className="sidebar-bottom"><div className="storage-note"><ShieldCheck size={17}/><div><b>Private cloud sync</b><small>Account-owned database</small></div></div><div className="profile"><span className="avatar">{(user?.name||'T').slice(0,1).toUpperCase()}</span><div><b>{user?.name||'Trader'}</b><small>{user?.email}</small></div><button className="icon-btn" title="Sign out" onClick={signOut}><LogOut size={17}/></button></div></div>
  </aside>
  {mobile&&<div className="scrim" onClick={()=>setMobile(false)}></div>}
  <main className="main">
   <header className="topbar"><div className="top-left"><button className="icon-btn menu-btn" onClick={()=>setMobile(true)}><Menu/></button><div className="crumb">Workspace <span>/</span> <b>{page}</b></div></div><div className="top-actions"><div className="mode-switch" aria-label="Interface mode"><button className={basic?'selected':''} aria-pressed={basic} onClick={()=>changeMode('basic')}>BASIC MODE</button><button className={!basic?'selected':''} aria-pressed={!basic} onClick={()=>changeMode('pro')}>PRO MODE</button></div><button className="icon-btn" onClick={()=>setDark(!dark)} title="Toggle theme">{dark?<Sun size={18}/>:<Moon size={18}/>}</button><button className="btn subtle signout-btn" onClick={signOut}><LogOut size={15}/> Sign out</button><span className="top-avatar">{(user?.name||'T').slice(0,1).toUpperCase()}</span></div></header>
   <div className="content">
    {page==='Dashboard'&&<Dashboard db={db} closed={closed} open={open} total={total} wins={wins} losses={losses} winRate={winRate} grossWin={grossWin} grossLoss={grossLoss} setPage={setPage} setModal={setModal} basic={basic} onWatchlistAction={openWatchlistAction}/>}
    {page==='Watchlists'&&<WatchlistDashboard pro={!basic} strategies={db.strategies||[]} trades={db.trades} onRecordTrade={executeWatchlistItem} onOpenLibrary={()=>setPage('Stock Library')} onModeChange={()=>changeMode(basic?'pro':'basic')} initialAction={watchlistAction} onActionHandled={()=>setWatchlistAction(null)}/>}
    {page==='Stock Library'&&<StockLibraryPage pro={!basic}/>}
    {page==='Daily Planning'&&<Planning rows={db.watchlists} changeWatch={changeWatch} removeWatch={removeWatch} setModal={setModal} execute={execute}/>}
    {page==='Open Trades'&&<Trades rows={open} setModal={setModal} setEditing={setEditing} removeTrade={removeTrade} basic={basic}/>}
    {page==='Trade History'&&<HistoryPage rows={filteredTrades} query={query} setQuery={setQuery} setEditing={setEditing} setModal={setModal} removeTrade={removeTrade} basic={basic}/>}
    {page==='Calendar'&&<CalendarPage db={db} month={month} setMonth={setMonth} basic={basic}/>}
    {page==='Analytics'&&<Analytics db={db} closed={closed} total={total} wins={wins} losses={losses} winRate={winRate} grossWin={grossWin} grossLoss={grossLoss}/>}
    {page==='Journal'&&<Journal db={db} update={update}/> }
    {page==='AI Assistant'&&<AIAssistant db={db}/>}
    {page==='Settings'&&<SettingsPage db={db} update={update} exportJSON={exportJSON} exportCSV={exportCSV} importJSON={importJSON}/>}
   </div>
   <footer>RECORD <span>•</span> Private trading journal <span>•</span> {syncError?`Sync issue: ${syncError}`:'Cloud sync enabled'} <span>•</span> AI is educational, not a trading signal</footer>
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
function AIAssistant({db}){
 const [messages,setMessages]=useState([{role:'assistant',content:'Hey! I am RECORD AI, powered by Grok when you configure your xAI key. I can help review your journal, calculate risk, and find patterns in your recorded trades. I cannot execute trades or guarantee outcomes.'}]);
 const [input,setInput]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function send(e){e?.preventDefault();if(!input.trim()||busy)return;const text=input.trim();const next=[...messages,{role:'user',content:text}];setMessages(next);setInput('');setBusy(true);setError('');try{const context={summary:{totalTrades:db.trades.length,closedTrades:db.trades.filter(t=>t.status==='Closed').length,openTrades:db.trades.filter(t=>t.status==='Open').length},recentTrades:db.trades.slice(0,30),plannedStocks:db.watchlists.slice(0,30),journal: (db.journal||[]).slice(0,15)};const r=await api('/ai/chat',{method:'POST',body:JSON.stringify({messages:[{role:'user',content:`My RECORD journal context (use only as context, do not assume live prices): ${JSON.stringify(context)}\n\nMy question: ${text}`} ]})});setMessages([...next,{role:'assistant',content:r.reply}]);}catch(err){setError(err.message);}finally{setBusy(false);}}
 return <><Header eyebrow="GROK-POWERED JOURNAL COMPANION" title="RECORD AI" sub="Ask questions about your logged trades, risk and trading process. Configure your xAI key to activate Grok."/><section className="panel ai-panel"><div className="ai-disclaimer"><Bot size={20}/><span>Educational journal analysis only. AI can make mistakes; verify calculations and never treat a response as a guaranteed buy/sell signal.</span></div><div className="ai-messages">{messages.map((m,i)=><div key={i} className={'ai-message '+m.role}><b>{m.role==='assistant'?'RECORD AI':'You'}</b><p>{m.content}</p></div>)}{busy&&<div className="ai-message assistant"><b>RECORD AI</b><p>Thinking…</p></div>}</div>{error&&<div className="auth-error">{error}</div>}<form className="ai-compose" onSubmit={send}><input value={input} onChange={e=>setInput(e.target.value)} placeholder="e.g. Review my last 10 trades and find recurring mistakes…"/><button className="btn primary" disabled={busy||!input.trim()}><Send size={16}/> Send</button></form></section></>;
}
function Header({eyebrow,title,sub,action}){return <div className="page-head"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{sub}</p></div>{action}</div>}
function Stat({label,value,sub,icon:Icon,tone='neutral'}){return <div className="stat-card"><div className="stat-top"><span>{label}</span><span className={'stat-icon '+tone}><Icon size={18}/></span></div><strong>{value}</strong><small>{sub}</small></div>}
function Dashboard({db,closed,open,total,wins,losses,winRate,grossWin,grossLoss,setPage,setModal,basic,onWatchlistAction}){
 const curve=useMemo(()=>{let running=0;return [...closed].sort((a,b)=>(a.exitDate||a.date||'').localeCompare(b.exitDate||b.date||'')).map(t=>{running+=pnl(t);return {date:(t.exitDate||t.date||'').slice(5),equity:running};});},[closed]);
 const recent=[...db.trades].slice(0,5);
 return <><Header eyebrow="OVERVIEW" title="Good trading starts with good records." sub="Your trading activity, performance and plans — all in one place." action={<div className="dashboard-watchlist-actions"><button className="btn primary" onClick={()=>onWatchlistAction('tomorrow')}><CalendarDays size={17}/> Add Stock for Next Trading Day</button><button className="btn subtle" onClick={()=>onWatchlistAction('today')}><CalendarDays size={17}/> Today's Stocks</button></div>}/>
 <div className="stat-grid"><Stat label="Net realized P&L" value={money(total)} sub="Closed trades, after charges" icon={Wallet} tone={total>=0?'green':'red'}/><Stat label="Win rate" value={winRate.toFixed(1)+'%'} sub={`${wins} wins · ${losses} losses`} icon={Target} tone="blue"/><Stat label="Closed trades" value={closed.length} sub={`${open.length} currently open`} icon={CandlestickChart}/><Stat label="Profit factor" value={grossLoss? (grossWin/grossLoss).toFixed(2):grossWin?'∞':'—'} sub="Gross profit ÷ gross loss" icon={TrendingUp} tone="purple"/></div>
 <div className="dashboard-grid"><section className="panel equity-panel"><div className="panel-head"><div><h3>Realized equity curve</h3><p>Cumulative net P&L from closed trades</p></div><span className="pill">All time</span></div>{curve.length?<ResponsiveContainer width="100%" height={250}><AreaChart data={curve}><defs><linearGradient id="eq" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#42d6a4" stopOpacity={.3}/><stop offset="100%" stopColor="#42d6a4" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" stroke="var(--border)"/><XAxis dataKey="date" stroke="var(--muted)" tickLine={false}/><YAxis stroke="var(--muted)" tickLine={false}/><Tooltip contentStyle={{background:'var(--panel)',border:'1px solid var(--border)',borderRadius:10,color:'var(--text)'}} formatter={v=>money(v)}/><Area type="monotone" dataKey="equity" stroke="#42d6a4" fill="url(#eq)" strokeWidth={2.5}/></AreaChart></ResponsiveContainer>:<Empty icon={ChartNoAxesCombined} title="Your equity curve will appear here" text="Close your first trade to start tracking realized performance."/>}</section>
 <section className="panel"><div className="panel-head"><div><h3>Trade outcomes</h3><p>Closed trades only</p></div></div>{closed.length?<div className="outcome"><div className="donut-wrap"><ResponsiveContainer width="100%" height={170}><PieChart><Pie data={[{name:'Wins',value:wins},{name:'Losses',value:losses},{name:'Breakeven',value:closed.length-wins-losses}]} dataKey="value" innerRadius={52} outerRadius={72} paddingAngle={4}><Cell fill="#35c995"/><Cell fill="#f16b76"/><Cell fill="#8792a7"/></Pie><Tooltip/></PieChart></ResponsiveContainer><div className="donut-center"><b>{winRate.toFixed(0)}%</b><small>win rate</small></div></div><div className="legend"><span><i className="dot green-dot"/>Wins <b>{wins}</b></span><span><i className="dot red-dot"/>Losses <b>{losses}</b></span><span><i className="dot gray-dot"/>Breakeven <b>{closed.length-wins-losses}</b></span></div></div>:<Empty icon={Target} title="No outcomes yet" text="Your win/loss breakdown appears after trades are closed."/>}</section></div>
 <section className="panel table-panel"><div className="panel-head"><div><h3>Recent trades</h3><p>Your latest recorded activity</p></div><button className="text-btn" onClick={()=>setPage('Trade History')}>View all <span>→</span></button></div>{recent.length?<TradeTable rows={recent}/>:<Empty icon={History} title="No trades recorded yet" text="Add a planned stock, then record the actual trade when you enter."/>}</section>
 <div className="bottom-grid"><section className="panel quick-panel"><div className="panel-head"><div><h3>Quick actions</h3><p>Keep your journal up to date</p></div></div> <div className="quick-actions"><button onClick={()=>onWatchlistAction('tomorrow')}><span className="quick-icon blue-bg"><ListPlus/></span><span><b>Add Stock for Next Trading Day</b><small>Plan stocks for the next trading day</small></span><span className="arrow">→</span></button><button onClick={()=>setModal({type:'trade'})}><span className="quick-icon green-bg"><CandlestickChart/></span><span><b>Record a trade</b><small>Log an actual execution</small></span><span className="arrow">→</span></button><button onClick={()=>setPage('Calendar')}><span className="quick-icon purple-bg"><CalendarDays/></span><span><b>Open calendar</b><small>Review any trading date</small></span><span className="arrow">→</span></button></div></section><section className="panel open-panel"><div className="panel-head"><div><h3>Open positions</h3><p>Trades that still need an exit</p></div><button className="text-btn" onClick={()=>setPage('Open Trades')}>View all →</button></div>{open.length?open.slice(0,4).map(t=><div className="mini-row" key={t.id}><b>{t.symbol}</b><span>{t.direction} · {t.quantity} qty</span><strong>{money((Number(t.entry)-Number(t.sl))*Number(t.quantity))} <small>risk to SL</small></strong></div>):<div className="small-empty">No open positions right now.</div>}</section></div>
 </>;
}
function Empty({icon:Icon,title,text}){return <div className="empty"><span><Icon size={22}/></span><b>{title}</b><p>{text}</p></div>}
function TradeTable({rows}){return <div className="table-wrap"><table><thead><tr><th>Date</th><th>Stock</th><th>Type</th><th>Entry</th><th>Exit</th><th>Quantity</th><th>Net P&L</th><th>Status</th></tr></thead><tbody>{rows.map(t=><tr key={t.id}><td>{t.date||'—'}</td><td><b>{t.symbol}</b></td><td>{t.tradeType||'Intraday'}</td><td>{money(t.entry)}</td><td>{t.status==='Closed'?money(t.exit):'—'}</td><td>{t.quantity||'—'}</td><td className={t.status==='Closed'?(pnl(t)>=0?'positive':'negative'):'muted'}>{t.status==='Closed'?money(pnl(t)):'—'}</td><td><span className={'status '+(t.status==='Open'?'blue-status':'closed-status')}>{t.status}</span></td></tr>)}</tbody></table></div>}
function Planning({rows,changeWatch,removeWatch,setModal,execute}){
 const [status,setStatus]=useState('All'),[type,setType]=useState('All'),[date,setDate]=useState(''),[search,setSearch]=useState('');
 const filtered=rows.filter(w=>(status==='All'||w.status===status)&&(type==='All'||(w.tradeType||'Intraday')===type)&&(!date||w.date===date)&&(!search||(w.symbol||'').toLowerCase().includes(search.toLowerCase()))).sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.createdAt||'').localeCompare(a.createdAt||''));
 const groups=filtered.reduce((a,w)=>{const k=w.date||'No date';(a[k]??=[]).push(w);return a;},{});
 const colors=[['red','Red'],['green','Green'],['yellow','Yellow'],['blue','Blue'],['purple','Purple']];
 return <><Header eyebrow="DATE-WISE WATCHLIST" title="Daily Planning" sub="Keep every stock idea saved against its own trading date. Adding RELIANCE again for another day creates a separate record — older plans never get overwritten." action={<button className="btn primary" onClick={()=>setModal({type:'watch'})}><Plus size={17}/> Add stock</button>}/>
 <section className="watch-explainer"><b>📌 Your watchlist stays historical</b><span>Same stock · different date = separate saved plan. Use colour bookmarks like TradingView and add quick labels to organise ideas.</span></section>
 <div className="watch-filters"><input type="search" placeholder="Search stock (e.g. RELIANCE)" value={search} onChange={e=>setSearch(e.target.value)}/><select value={type} onChange={e=>setType(e.target.value)}><option>All</option><option>Intraday</option><option>Swing</option><option>Positional</option></select><select value={status} onChange={e=>setStatus(e.target.value)}>{['All','Planned','Take Trade','Wait','Skipped','Cancelled','Expired','Executed'].map(x=><option key={x}>{x}</option>)}</select><label className="date-filter">Trading date <input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><button className="btn subtle" onClick={()=>{setSearch('');setType('All');setStatus('All');setDate('')}}>Clear</button></div>
 <div className="watch-summary"><b>{filtered.length} saved ideas</b><span>{Object.keys(groups).length} trading dates</span><span>All records remain saved until you delete them.</span></div>
 {Object.keys(groups).length?Object.entries(groups).map(([day,items])=><section className="watch-date-group" key={day}><div className="watch-date-heading"><div><span className="watch-date-icon">▦</span><div><b>{day==='No date'?day:new Date(day+'T00:00:00').toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</b><small>{items.length} stock {items.length===1?'idea':'ideas'}</small></div></div><button className="btn subtle" onClick={()=>setModal({type:'watch',prefill:{date:day==='No date'?today():day}})}><Plus size={14}/> Add for this date</button></div>
 <div className="watch-card-grid">{items.map(w=><article className="panel watch-stock-card" key={w.id}><div className="watch-card-top"><div className="watch-symbol-wrap"><span className={'bookmark-marker '+(w.marker||'none')} title={(w.marker||'No')+' bookmark'}></span><div><b>{w.symbol}</b><small>{w.tradeType||'Intraday'} · Added {(w.createdAt||'').slice(0,10)||'—'}</small></div></div><select className="inline-select" value={w.status||'Planned'} onChange={e=>changeWatch(w.id,{status:e.target.value})}>{['Planned','Take Trade','Wait','Skipped','Cancelled','Expired','Executed'].map(s=><option key={s}>{s}</option>)}</select></div>
 <div className="watch-color-row"><span>Bookmark</span><div className="color-dots">{colors.map(([c,label])=><button key={c} title={label} aria-label={label+' bookmark'} className={'color-dot '+c+(w.marker===c?' chosen':'')} onClick={()=>changeWatch(w.id,{marker:w.marker===c?'':c})}/>)}</div></div>
 <div className="watch-price-grid"><div><small>Entry</small><b>{Number(w.entry)>0?money(w.entry):'—'}</b></div><div><small>Stop loss</small><b className="negative">{Number(w.sl)>0?money(w.sl):'—'}</b></div><div><small>Target</small><b className="positive">{Number(w.target)>0?money(w.target):'—'}</b></div></div>
 {w.labels?.length>0&&<div className="watch-labels">{w.labels.map(x=><span key={x}>{x}</span>)}</div>}{(w.reason||w.notes)&&<p className="watch-notes">{w.reason||w.notes}</p>}
 <div className="watch-card-actions"><button className="btn subtle" onClick={()=>setModal({type:'watch',prefill:w,editId:w.id})}><Pencil size={14}/> Edit idea</button><button className="btn primary" onClick={()=>execute(w)}><Check size={14}/> Record trade</button><button className="mini-action danger" title="Delete this dated idea" onClick={()=>removeWatch(w.id)}><Trash2 size={15}/></button></div></article>)}</div></section>):<section className="panel"><Empty icon={ListPlus} title="No matching watchlist ideas" text="Add a stock for a specific date. You can add the same symbol again for another date without losing this record."/></section>}
 </>}

function Trades({rows,setModal,setEditing,removeTrade,basic}){return <><Header eyebrow="ACTIVE POSITIONS" title="Open Trades" sub="Monitor active positions and record exits when your trade is complete." action={<button className="btn primary" onClick={()=>{setEditing(null);setModal({type:'trade'})}}><Plus size={17}/> Record trade</button>}/><section className="panel table-panel">{rows.length?<div className="table-wrap"><table><thead><tr><th>Date</th><th>Stock</th><th>Direction</th><th>Entry</th><th>SL</th><th>Target</th><th>Qty</th><th>Risk to SL</th><th>Actions</th></tr></thead><tbody>{rows.map(t=><tr key={t.id}><td>{t.date}</td><td><b>{t.symbol}</b></td><td>{t.direction}</td><td>{money(t.entry)}</td><td className="negative">{money(t.sl)}</td><td className="positive">{money(t.target)}</td><td>{t.quantity}</td><td>{money(Math.abs(Number(t.entry)-Number(t.sl))*Number(t.quantity))}</td><td><div className="row-actions"><button className="mini-action success" onClick={()=>{setEditing(t);setModal({type:'trade'})}}>Close / Edit</button><button className="mini-action danger" onClick={()=>removeTrade(t.id)}><Trash2 size={15}/></button></div></td></tr>)}</tbody></table></div>:<Empty icon={CandlestickChart} title="No open trades" text="When you enter a position, record it here and close it when you exit."/>}</section></>}
function HistoryPage({rows,query,setQuery,setEditing,setModal,removeTrade}){return <><Header eyebrow="YOUR RECORD" title="Trade History" sub="Search and review every trade you have recorded." action={<button className="btn primary" onClick={()=>{setEditing(null);setModal({type:'trade'})}}><Plus size={17}/> Add trade</button>}/><div className="searchbar"><Search size={17}/><input placeholder="Search by stock or strategy..." value={query} onChange={e=>setQuery(e.target.value)}/><span>{rows.length} results</span></div><section className="panel table-panel">{rows.length?<div className="table-wrap"><table><thead><tr><th>Trade date</th><th>Stock</th><th>Type</th><th>Direction</th><th>Entry</th><th>Exit</th><th>Net P&L</th><th>Status</th><th>Actions</th></tr></thead><tbody>{rows.map(t=><tr key={t.id}><td>{t.date}</td><td><b>{t.symbol}</b></td><td>{t.tradeType}</td><td>{t.direction}</td><td>{money(t.entry)}</td><td>{t.status==='Closed'?money(t.exit):'—'}</td><td className={t.status==='Closed'?(pnl(t)>=0?'positive':'negative'):'muted'}>{t.status==='Closed'?money(pnl(t)):'—'}</td><td><span className={'status '+(t.status==='Open'?'blue-status':'closed-status')}>{t.status}</span></td><td><div className="row-actions"><button className="mini-action" onClick={()=>{setEditing(t);setModal({type:'trade'})}}><Pencil size={15}/></button><button className="mini-action danger" onClick={()=>removeTrade(t.id)}><Trash2 size={15}/></button></div></td></tr>)}</tbody></table></div>:<Empty icon={History} title="No matching trades" text="Trades you add will be searchable here."/>}</section></>}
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
function Analytics({db,closed,total,wins,losses,winRate,grossWin,grossLoss}){const byMonth={};closed.forEach(t=>{const k=(t.exitDate||t.date||'').slice(0,7);byMonth[k]=(byMonth[k]||0)+pnl(t)});const monthly=Object.entries(byMonth).sort().map(([month,value])=>({month,value}));const byStrategy={};closed.forEach(t=>{const k=t.strategy||'Unspecified';byStrategy[k]=(byStrategy[k]||0)+pnl(t)});const strategies=Object.entries(byStrategy).map(([name,value])=>({name,value}));const avgWin=wins?grossWin/wins:0,avgLoss=losses?grossLoss/losses:0,expectancy=closed.length?total/closed.length:0;let peak=0,eq=0,maxDD=0;[...closed].sort((a,b)=>(a.exitDate||a.date).localeCompare(b.exitDate||b.date)).forEach(t=>{eq+=pnl(t);peak=Math.max(peak,eq);maxDD=Math.max(maxDD,peak-eq)});return <><Header eyebrow="PERFORMANCE INTELLIGENCE" title="Analytics" sub="Understand what is working, what is not, and how your results change over time."/><div className="stat-grid"><Stat label="Expectancy / trade" value={money(expectancy)} sub="Average net P&L per closed trade" icon={Target}/><Stat label="Average win" value={money(avgWin)} sub="Average profitable trade" icon={TrendingUp} tone="green"/><Stat label="Average loss" value={money(avgLoss)} sub="Average losing trade" icon={TrendingDown} tone="red"/><Stat label="Max drawdown" value={money(maxDD)} sub="Peak-to-trough realized decline" icon={ShieldCheck} tone="purple"/></div><div className="dashboard-grid"><section className="panel"><div className="panel-head"><div><h3>Monthly net P&L</h3><p>Based on trade exit date</p></div></div>{monthly.length?<ResponsiveContainer width="100%" height={260}><BarChart data={monthly}><CartesianGrid strokeDasharray="3 3" stroke="var(--border)"/><XAxis dataKey="month" stroke="var(--muted)"/><YAxis stroke="var(--muted)"/><Tooltip formatter={v=>money(v)} contentStyle={{background:'var(--panel)',border:'1px solid var(--border)',borderRadius:10}}/><Bar dataKey="value" radius={[5,5,0,0]} fill="#5b8def"/></BarChart></ResponsiveContainer>:<Empty icon={ChartNoAxesCombined} title="Not enough data yet" text="Close trades across dates to build monthly analysis."/>}</section><section className="panel"><div className="panel-head"><div><h3>Strategy performance</h3><p>Net realized P&L by strategy</p></div></div>{strategies.length?<div className="strategy-list">{strategies.map(s=><div className="strategy-row" key={s.name}><span>{s.name}</span><b className={s.value>=0?'positive':'negative'}>{money(s.value)}</b></div>)}</div>:<Empty icon={Target} title="No strategy data" text="Assign strategies to closed trades to compare them."/>}</section></div><section className="panel metric-panel"><div className="panel-head"><div><h3>Performance details</h3><p>Calculated from closed trades only</p></div></div><div className="metric-grid"><div><small>Total closed trades</small><b>{closed.length}</b></div><div><small>Wins / Losses / BE</small><b>{wins} / {losses} / {closed.length-wins-losses}</b></div><div><small>Win rate</small><b>{winRate.toFixed(2)}%</b></div><div><small>Profit factor</small><b>{grossLoss?(grossWin/grossLoss).toFixed(2):grossWin?'∞':'—'}</b></div><div><small>Gross profit</small><b className="positive">{money(grossWin)}</b></div><div><small>Gross loss</small><b className="negative">{money(grossLoss)}</b></div><div><small>Net P&L</small><b className={total>=0?'positive':'negative'}>{money(total)}</b></div><div><small>Expectancy</small><b>{money(expectancy)}</b></div></div></section></>}
function Journal({db,update}){const [text,setText]=useState(''),[date,setDate]=useState(today()),[tag,setTag]=useState('Learning');function add(){if(!text.trim())return;update('journal',[{id:id(),date,tag,text:text.trim(),createdAt:new Date().toISOString()},...(db.journal||[])]);setText('');}return <><Header eyebrow="REFLECT & IMPROVE" title="Journal & notes" sub="Capture your reasoning, mistakes and lessons. Build a record beyond numbers."/><section className="panel journal-compose"><div className="form-grid"><label>Date<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><label>Category<select value={tag} onChange={e=>setTag(e.target.value)}>{['Learning','Market Observation','Mistake','Discipline','Strategy Idea','Other'].map(x=><option key={x}>{x}</option>)}</select></label></div><label>Write a note<textarea rows="4" placeholder="What did you observe? What worked? What would you do differently?" value={text} onChange={e=>setText(e.target.value)}/></label><button className="btn primary" onClick={add}><Plus size={16}/> Save note</button></section><div className="journal-list">{(db.journal||[]).map(n=><article className="panel note-card" key={n.id}><div><span className="pill">{n.tag}</span><small>{n.date}</small></div><p>{n.text}</p><button className="mini-action danger" onClick={()=>update('journal',(db.journal||[]).filter(x=>x.id!==n.id))}><Trash2 size={15}/></button></article>)}{!(db.journal||[]).length&&<Empty icon={BookOpen} title="Your journal is empty" text="Add observations and lessons to create your personal trading knowledge base."/>}</div></>}
function SettingsPage({db,update,exportJSON,exportCSV,importJSON}){return <><Header eyebrow="PREFERENCES" title="Settings & data" sub="Manage your profile, trading preferences and backups."/><div className="settings-grid"><section className="panel settings-card"><div className="panel-head"><div><h3>Profile</h3><p>Personal workspace details</p></div></div><div className="form-grid"><label>Display name<input value={db.profile?.name||''} onChange={e=>update('profile',{...db.profile,name:e.target.value})}/></label><label>Currency<select value={db.profile?.currency||'INR'} onChange={e=>update('profile',{...db.profile,currency:e.target.value})}><option value="INR">INR — Indian Rupee</option><option value="USD">USD — US Dollar</option></select></label><label>Timezone<select value={db.profile?.timezone||'Asia/Kolkata'} onChange={e=>update('profile',{...db.profile,timezone:e.target.value})}><option value="Asia/Kolkata">Asia/Kolkata (IST)</option><option value="UTC">UTC</option></select></label></div><div className="info-callout"><AlertTriangle size={17}/> Your records are saved to your private account in MongoDB and synced across devices when you sign in. Keep regular exports as an extra backup.</div></section><section className="panel settings-card"><div className="panel-head"><div><h3>Data & backups</h3><p>Keep a copy of your trading records</p></div></div><div className="backup-action"><div className="backup-icon"><Download/></div><div><b>Full JSON backup</b><small>Watchlists, trades, notes and settings</small></div><button className="btn subtle" onClick={exportJSON}>Export backup</button></div><div className="backup-action"><div className="backup-icon"><FileSpreadsheet/></div><div><b>Trade history CSV</b><small>Open in Excel or Google Sheets</small></div><button className="btn subtle" onClick={exportCSV}>Export CSV</button></div><div className="backup-action"><div className="backup-icon"><Upload/></div><div><b>Restore backup</b><small>Replace current local data from a RECORD JSON file</small></div><label className="btn subtle file-btn">Import backup<input type="file" accept="application/json,.json" onChange={importJSON}/></label></div></section><section className="panel settings-card"><div className="panel-head"><div><h3>Trading setup</h3><p>Strategies available in your forms</p></div></div><StrategyEditor db={db} update={update}/></section></div></>}
function StrategyEditor({db,update}){const [v,setV]=useState('');const items=db.strategies||[];return <><div className="strategy-tags">{items.map(s=><span className="tag" key={s}>{s}<button onClick={()=>update('strategies',items.filter(x=>x!==s))}>×</button></span>)}</div><div className="inline-add"><input placeholder="Add a strategy..." value={v} onChange={e=>setV(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&v.trim()){update('strategies',[...items,v.trim()]);setV('')}}}/><button className="btn subtle" onClick={()=>{if(v.trim()){update('strategies',[...items,v.trim()]);setV('')}}}>Add</button></div></>}
function WatchModal({onClose,onSave,strategies,initial}){const [v,setV]=useState(()=>({date:today(),symbol:'',entry:'',sl:'',target:'',quantity:'',tradeType:'Intraday',strategy:strategies[0]||'',reason:'',notes:'',marker:'',labels:[],...(initial||{})}));const set=(k,x)=>setV(a=>({...a,[k]:x}));const valid=v.symbol.trim();const labels=['High Priority','Breakout','Support','Resistance','News','Watch Only'];return <Modal title="Add stock to dated watchlist" subtitle="Save a separate idea for this exact date. You can add the same stock again for another day." onClose={onClose}><div className="form-grid"><label>Stock / Symbol *<input autoFocus placeholder="e.g. RELIANCE" value={v.symbol} onChange={e=>set('symbol',e.target.value.toUpperCase())}/></label><label>Planned trading date *<input type="date" value={v.date} onChange={e=>set('date',e.target.value)}/></label><label>Trade type<select value={v.tradeType} onChange={e=>set('tradeType',e.target.value)}><option>Intraday</option><option>Swing</option><option>Positional</option></select></label><label>Strategy<select value={v.strategy} onChange={e=>set('strategy',e.target.value)}>{strategies.map(s=><option key={s}>{s}</option>)}</select></label><label>Planned entry (optional)<input type="number" step="0.05" value={v.entry} onChange={e=>set('entry',e.target.value)}/></label><label>Stop loss (optional)<input type="number" step="0.05" value={v.sl} onChange={e=>set('sl',e.target.value)}/></label><label>Target (optional)<input type="number" step="0.05" value={v.target} onChange={e=>set('target',e.target.value)}/></label><label>Planned quantity (optional)<input type="number" min="1" value={v.quantity} onChange={e=>set('quantity',e.target.value)}/></label></div><div className="watch-modal-colors"><b>Bookmark colour</b><div className="color-dots">{[['red','Red'],['green','Green'],['yellow','Yellow'],['blue','Blue'],['purple','Purple']].map(([c,label])=><button type="button" key={c} title={label} className={'color-dot '+c+(v.marker===c?' chosen':'')} onClick={()=>set('marker',v.marker===c?'':c)}/>)}</div></div><div className="watch-label-picker"><b>Quick labels</b><div>{labels.map(x=><button type="button" key={x} className={v.labels.includes(x)?'label-chip selected':'label-chip'} onClick={()=>set('labels',v.labels.includes(x)?v.labels.filter(y=>y!==x):[...v.labels,x])}>{v.labels.includes(x)?'✓ ': '+ '}{x}</button>)}</div></div><label>Why this stock? (optional)<textarea rows="2" value={v.reason} onChange={e=>set('reason',e.target.value)} placeholder="Setup, trigger, market context..."/></label><label>Notes (optional)<textarea rows="2" value={v.notes} onChange={e=>set('notes',e.target.value)} placeholder="Any additional observations..."/></label><div className="modal-actions"><button className="btn subtle" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!valid} onClick={()=>onSave({...v,status:v.status||'Planned'})}>Save dated watchlist</button></div></Modal>}
