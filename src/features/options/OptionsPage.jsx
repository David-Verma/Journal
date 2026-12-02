import React, { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowDownRight, ArrowUpRight, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Clock3, Pencil, RefreshCw, Search, Trash2, X } from 'lucide-react';
import StockAutocomplete from '../../components/StockAutocomplete.jsx';
import LivePrice from '../../components/LivePrice.jsx';
import { api } from '../../services/api.js';
import { indiaDate } from '../../utils/trading.js';
import useLiveQuotes from '../../hooks/useLiveQuotes.js';
import './options.css';

const indiaTime = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
const isWeekend = date => date && [0, 6].includes(new Date(`${date}T12:00:00+05:30`).getUTCDay());
const isOutsideMarketHours = time => Boolean(time && (time < '09:15' || time >= '15:30'));
const emptyForm = () => ({ symbol: '', stockName: '', contractSymbol: '', entryGreeks: null, date: indiaDate(), entryTime: indiaTime(), action: 'Buy', optionType: 'CE', strike: '', expiry: '', expiryTimestamp: '', entry: '', target: '', stopLoss: '', underlyingTarget: '', underlyingStopLoss: '', enableTarget: false, enableStopLoss: false, targetHitDate: '', targetHitTime: '', stopLossHitDate: '', stopLossHitTime: '', lots: '1', lotSize: '', exit: '', exitDate: '', exitTime: '', result: 'Pending', charges: '', chargesSynced: false, marginRequired: '', availableMargin: '', partialExitQuantity: '', partialExitPrice: '', partialExitDate: indiaDate(), partialExitTime: indiaTime() });
const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value) || 0);
const quantityFor = item => (Number(item.lots) || 0) * (Number(item.lotSize) || 0);
const investedFor = item => (Number(item.entry) || 0) * (Number(item.quantity) || quantityFor(item));
const estimatedOptionPremium = (underlyingLevel, underlyingPrice, optionPremium, greeks) => {
  const target = Number(underlyingLevel), spot = Number(underlyingPrice), premium = Number(optionPremium);
  if (!(target > 0 && spot > 0 && premium > 0) || greeks?.delta === null || greeks?.delta === undefined || greeks?.delta === '') return null;
  const delta = Number(greeks.delta);
  const gamma = Number(greeks.gamma);
  if (!Number.isFinite(delta)) return null;
  const move = target - spot;
  const estimate = premium + delta * move + (Number.isFinite(gamma) ? 0.5 * gamma * move * move : 0);
  return Math.max(0.01, Math.round(estimate * 100) / 100);
};
const pnlFor = item => {
  if (item.chargesSynced !== true) return null;
  if ((item.exitFills || []).length) return (grossPnlFor(item) ?? 0) - (Number(item.charges) || 0);
  if (!['TP Hit', 'SL Hit', 'Win', 'Loss'].includes(item.result) && !(item.exitFills || []).length) return null;
  const exit = Number(item.exit) || (item.result === 'TP Hit' ? Number(item.target) : item.result === 'SL Hit' ? Number(item.stopLoss) : 0);
  if (!(exit > 0)) return null;
  const quantity = Number(item.quantity) || quantityFor(item);
  const gross = (item.action === 'Sell' ? Number(item.entry) - exit : exit - Number(item.entry)) * quantity;
  return gross - (Number(item.charges) || 0);
};
const grossPnlFor = item => {
  if ((item.exitFills || []).length) {
    const quantity = Number(item.quantity) || quantityFor(item);
    const entry = Number(item.entry);
    if (!(entry > 0 && quantity > 0)) return null;
    return item.exitFills.reduce((sum, fill) => sum + (item.action === 'Sell'
      ? entry - Number(fill.price) : Number(fill.price) - entry) * Number(fill.quantity), 0);
  }
  if (!['TP Hit', 'SL Hit', 'Win', 'Loss'].includes(item.result)) return null;
  const exit = Number(item.exit) || (item.result === 'TP Hit' ? Number(item.target) : item.result === 'SL Hit' ? Number(item.stopLoss) : 0);
  if (!(exit > 0)) return null;
  const quantity = Number(item.quantity) || quantityFor(item);
  return (item.action === 'Sell' ? Number(item.entry) - exit : exit - Number(item.entry)) * quantity;
};
const premiumCashFlowFor = item => {
  const quantity = Number(item.quantity) || quantityFor(item);
  return Number(item.entry) > 0 && quantity > 0
    ? (item.action === 'Sell'
      ? { premiumReceived: Number(item.entry) * quantity, buybackCost: null }
      : { premiumReceived: null, buybackCost: null })
    : { premiumReceived: null, buybackCost: null };
};
const buybackCostFor = item => {
  if (item.action === 'Sell' && (item.exitFills || []).length) return item.exitFills.reduce((sum, fill) => sum + Number(fill.price) * Number(fill.quantity), 0);
  const exit = Number(item.exit) || (item.result === 'TP Hit' ? Number(item.target) : item.result === 'SL Hit' ? Number(item.stopLoss) : 0);
  const quantity = Number(item.quantity) || quantityFor(item);
  return item.action === 'Sell' && exit > 0 ? exit * quantity : null;
};
const marginReturnFor = item => {
  const gross = grossPnlFor(item);
  const margin = Number(item.marginRequired);
  return gross !== null && margin > 0 ? gross / margin * 100 : null;
};
const latestEodMark = item => [...(item.eodMarks || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)))[0] || null;
const premiumPointsFor = (item, exitValue) => {
  const exit = Number(exitValue) || 0, entry = Number(item.entry) || 0;
  return exit > 0 && entry > 0 ? (item.action === 'Sell' ? entry - exit : exit - entry) : null;
};
const percentReturnFor = (item, value) => {
  const basis = investedFor(item);
  return Number.isFinite(value) && basis > 0 ? value / basis * 100 : null;
};
const greekSummary = greeks => ['delta','gamma','theta','vega','iv'].map(key => {
  const value = greeks?.[key];
  return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? `${key[0].toUpperCase()} ${Number(value).toFixed(2)}` : null;
}).filter(Boolean).join(' · ');
const displayDate = value => value ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${value}T12:00:00+05:30`)) : '—';

const friendlyError = (error, fallback) => error instanceof TypeError && error.message === 'Failed to fetch'
  ? 'Could not reach the RECORD server. Check your connection and retry.'
  : error instanceof Error ? error.message : fallback;

function TradingDateField({ value, onChange, holidays = [] }) {
  const [open, setOpen] = useState(false);
  const selected = value || indiaDate();
  const [month, setMonth] = useState(() => selected.slice(0, 7));
  const first = new Date(`${month}-01T12:00:00Z`);
  const offset = first.getUTCDay();
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const labels = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${selected}T12:00:00+05:30`));
  const shiftMonth = amount => {
    const next = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + amount, 1));
    setMonth(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`);
  };
  return <div className="option-calendar-field">
    <button type="button" className="option-date-trigger" aria-expanded={open} onClick={() => { setMonth(selected.slice(0, 7)); setOpen(current => !current); }}><CalendarDays size={15}/><span>{value ? labels : 'Select date'}</span><ChevronRight size={15}/></button>
    {open && <div className="option-date-popover" role="dialog" aria-label="Choose an NSE trading date">
      <header><button type="button" className="icon-btn" onClick={() => shiftMonth(-1)} aria-label="Previous month"><ChevronLeft size={16}/></button><b>{new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(first)}</b><button type="button" className="icon-btn" disabled={month >= indiaDate().slice(0, 7)} onClick={() => shiftMonth(1)} aria-label="Next month"><ChevronRight size={16}/></button></header>
      <div className="option-date-grid">{['Su','Mo','Tu','We','Th','Fr','Sa'].map(day => <span key={day} className="option-date-weekday">{day}</span>)}{Array.from({ length: offset }, (_, i) => <span key={`blank-${i}`}/>)}{Array.from({ length: days }, (_, i) => {
        const day = i + 1, key = `${month}-${String(day).padStart(2, '0')}`;
        const weekend = isWeekend(key), holiday = holidays.includes(key), disabled = weekend || holiday || key > indiaDate();
        return <button type="button" key={key} disabled={disabled} aria-pressed={value === key} className={`${weekend || holiday ? 'holiday' : 'trading'}${value === key ? ' selected' : ''}`} title={weekend ? 'Weekend · market closed' : holiday ? 'Marked market holiday' : 'NSE trading day'} onClick={() => { onChange(key); setOpen(false); }}>{day}</button>;
      })}</div>
      <footer><span><i className="trading-dot"/>Trading day</span><span><i className="holiday-dot"/>Holiday / weekend</span></footer>
    </div>}
  </div>;
}

function TradingTimeField({ value, onChange, required = false }) {
  const [mobile, setMobile] = useState(false);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value || '09:15');
  useEffect(() => {
    const query = window.matchMedia('(max-width: 700px), (display-mode: standalone)');
    const update = () => setMobile(query.matches);
    update(); query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  if (!mobile) return <input type="time" value={value} required={required} onChange={event => onChange(event.target.value)}/>;
  const [hour = '09', minute = '15'] = (draft || '09:15').split(':');
  const updatePart = (part, next) => setDraft(`${part === 'hour' ? next : hour}:${part === 'minute' ? next : minute}`);
  return <>
    <button type="button" className="option-date-trigger option-time-trigger" aria-haspopup="dialog" aria-expanded={open} onClick={() => { setDraft(value || indiaTime()); setOpen(true); }}><Clock3 size={16}/><span>{value || 'Choose time'}</span><ChevronDown size={15}/></button>
    {open && <div className="option-time-backdrop" role="presentation" onClick={() => setOpen(false)}>
      <section className="option-time-sheet" role="dialog" aria-modal="true" aria-label="Choose trade time in India Standard Time" onClick={event => event.stopPropagation()}>
        <div className="option-time-sheet-handle"/><header><div><small>TRADE TIME</small><h3>Choose time</h3><p>India Standard Time (IST)</p></div><button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="Close time picker"><X size={18}/></button></header>
        <div className="option-time-selects"><label>Hour<select value={hour} onChange={event => updatePart('hour', event.target.value)}>{Array.from({length:24},(_,n)=>String(n).padStart(2,'0')).map(item=><option key={item} value={item}>{item}</option>)}</select></label><b>:</b><label>Minute<select value={minute} onChange={event => updatePart('minute', event.target.value)}>{Array.from({length:60},(_,n)=>String(n).padStart(2,'0')).map(item=><option key={item} value={item}>{item}</option>)}</select></label></div>
        <div className="option-time-preview"><Clock3 size={18}/><b>{hour}:{minute}</b><span>IST</span></div>
        <button type="button" className="btn primary option-time-confirm" onClick={() => { onChange(`${hour}:${minute}`); setOpen(false); }}>Use this time</button>
      </section>
    </div>}
  </>;
}

export default function OptionsPage() {
  const [entries, setEntries] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [marginEstimate, setMarginEstimate] = useState(null);
  const [marginLoading, setMarginLoading] = useState(false);
  const [marginError, setMarginError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [resultFilter, setResultFilter] = useState('All');
  const [historyDate, setHistoryDate] = useState(indiaDate());
  const [allDates, setAllDates] = useState(false);
  const [historyFrom, setHistoryFrom] = useState('');
  const [historyTo, setHistoryTo] = useState('');
  const [chain, setChain] = useState(null);
  const [chainLoading, setChainLoading] = useState(false);
  const [chainError, setChainError] = useState('');
  const [chainNotice, setChainNotice] = useState('');
  const [chainAsOf, setChainAsOf] = useState('');
  const [historyPriceLoading, setHistoryPriceLoading] = useState(false);
  const chainRequest = React.useRef(0);
  const targetRequest = React.useRef({ target: 0, stopLoss: 0 });
  const lastUnderlyingPrice = React.useRef({ symbol: '', price: 0 });
  const scannedSavedEntries = React.useRef(new Set());
  const lastSavedUnderlyingPrices = React.useRef({});
  const savedTriggerLocks = React.useRef(new Set());
  const [targetPremiumLoading, setTargetPremiumLoading] = useState({ target: false, stopLoss: false });
  const [targetPremiumTimes, setTargetPremiumTimes] = useState({ target: '', stopLoss: '' });
  const [targetWatchStatus, setTargetWatchStatus] = useState({ target: '', stopLoss: '' });
  const [trackingWarnings, setTrackingWarnings] = useState({});
  const [holidayDates, setHolidayDates] = useState([]);
  const [selectedSummary, setSelectedSummary] = useState('');
  const [todayStocks, setTodayStocks] = useState([]);
  const [todayStocksLoading, setTodayStocksLoading] = useState(false);
  const [todayStocksError, setTodayStocksError] = useState('');
  const [linkCandidates, setLinkCandidates] = useState([]);

  useEffect(() => {
    if (!selectedSummary) return undefined;
    const closeOnEscape = event => { if (event.key === 'Escape') setSelectedSummary(''); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [selectedSummary]);

  async function loadEntries() {
    setError('');
    try {
      const result = await api('/options');
      setEntries(result.entries || []);
      setLinkCandidates(result.linkCandidates || []);
    } catch (loadError) {
      setError(friendlyError(loadError, 'Could not load option records.'));
    } finally { setLoading(false); }
  }

  useEffect(() => { loadEntries(); }, []);

  async function loadTodayStocks() {
    setTodayStocksLoading(true);
    setTodayStocksError('');
    try {
      const result = await api('/watchlists');
      const date = indiaDate();
      const todayLists = (result.watchlists || []).filter(list => list.tradingDate === date);
      const sessions = await Promise.all(todayLists.map(list => api(`/watchlists/${list._id}`)));
      setTodayStocks(sessions.flatMap(session => (session.items || []).map(item => ({
        ...item,
        watchlistId: session.watchlist._id,
        watchlistName: session.watchlist.name,
        tradingDate: session.watchlist.tradingDate
      }))).filter(item => ['Win', 'Loss'].includes(item.outcome)).sort((a, b) => a.symbol.localeCompare(b.symbol)));
    } catch (loadError) {
      setTodayStocks([]);
      setTodayStocksError(friendlyError(loadError, 'Could not load today’s watchlist stocks.'));
    } finally {
      setTodayStocksLoading(false);
    }
  }

  useEffect(() => { loadTodayStocks(); }, []);

  useEffect(() => {
    let active = true;
    api('/market-days').then(result => { if (active) setHolidayDates((result.days || []).filter(day => day.isHoliday).map(day => day.date)); }).catch(() => {});
    const refresh = () => loadEntries();
    window.addEventListener('record:options-refresh', refresh);
    return () => { active = false; window.removeEventListener('record:options-refresh', refresh); };
  }, []);

  async function loadOptionChain(symbol, expiryTimestamp = '', preserveContract = false) {
    if (!symbol) return;
    const requestId = ++chainRequest.current;
    setChainLoading(true); setChainError(''); setChainNotice('');
    try {
      const query = new URLSearchParams({ symbol });
      if (expiryTimestamp) query.set('expiry', expiryTimestamp);
      const result = await api(`/fyers/options-chain?${query.toString()}`);
      if (requestId !== chainRequest.current) return;
      setChain(result);
      setChainAsOf(result.asOf || '');
      setForm(current => ({
        ...current,
        expiry: result.selectedExpiry?.date || current.expiry,
        expiryTimestamp: result.selectedExpiry?.timestamp || '',
        ...(!preserveContract ? { contractSymbol: '', strike: '', entry: '', lotSize: '' } : {})
      }));
      if (!preserveContract && result.selectedExpiry) setChainNotice(`Nearest available expiry: ${result.selectedExpiry.label}.`);
    } catch (loadError) {
      if (requestId === chainRequest.current) { setChainError(loadError instanceof Error ? loadError.message : 'Could not load the FYERS option chain.'); setChain(null); }
    } finally { if (requestId === chainRequest.current) setChainLoading(false); }
  }

  async function fetchHistoricalPremium() {
    if (!form.contractSymbol || !form.date || !form.entryTime) {
      setError('Choose an option contract, trading date, and entry time first.');
      return;
    }
    setHistoryPriceLoading(true); setError(''); setNotice('');
    try {
    const query = new URLSearchParams({ symbol: form.contractSymbol, date: form.date, time: form.entryTime, expiry: form.expiry });
      const result = await api(`/fyers/option-history?${query.toString()}`);
      update('entry', String(result.price));
      setNotice(`Loaded the ${result.candleTime} IST one-minute ${result.priceBasis} (${money(result.price)}). You can edit the premium before saving.`);
    } catch (historyError) {
      setError(historyError instanceof Error ? historyError.message : 'Could not load the historical option premium. Enter it manually.');
    } finally { setHistoryPriceLoading(false); }
  }

  async function estimateMargin() {
    if (!form.contractSymbol || !(draftQuantity > 0) || !(Number(form.entry) > 0)) {
      setMarginError('Select a contract, enter its premium, and set a valid lot quantity first.');
      return;
    }
    setMarginLoading(true);
    setMarginError('');
    setMarginEstimate(null);
    try {
      const result = await api('/fyers/margin-estimate', {
        method: 'POST',
        body: JSON.stringify({ symbol: form.contractSymbol, quantity: draftQuantity, lotSize: Number(form.lotSize), side: form.action, limitPrice: Number(form.entry) })
      });
      setMarginEstimate(result);
      setForm(current => ({ ...current, marginRequired: String(result.marginRequired), availableMargin: result.availableMargin === null ? '' : String(result.availableMargin) }));
    } catch (estimateError) {
      setMarginError(friendlyError(estimateError, 'FYERS could not estimate margin for this contract.'));
    } finally { setMarginLoading(false); }
  }

  const draftQuantity = (Number(form.lots) || 0) * (Number(form.lotSize) || 0);
  const draftInvestment = (Number(form.entry) || 0) * draftQuantity;
  const visible = useMemo(() => entries.filter(item => {
    const matchesText = `${item.symbol} ${item.stockName} ${item.optionType} ${item.strike}`.toLowerCase().includes(search.trim().toLowerCase());
    return matchesText && (resultFilter === 'All' || item.result === resultFilter);
  }), [entries, search, resultFilter]);
  const dateRangeEntries = useMemo(() => visible.filter(item => {
    const tradeDate = item.date;
    return (!historyFrom || tradeDate >= historyFrom) && (!historyTo || tradeDate <= historyTo);
  }), [visible, historyFrom, historyTo]);
  const dateFiltered = useMemo(() => dateRangeEntries.filter(item => allDates || item.date === historyDate), [dateRangeEntries, allDates, historyDate]);
  const sessionCards = useMemo(() => {
    const groups = new Map();
    for (const item of dateRangeEntries) {
      if (!groups.has(item.date)) groups.set(item.date, []);
      groups.get(item.date).push(item);
    }
    return [...groups.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([date, items]) => {
      const results = items.map(item => ({ item, pnl: pnlFor(item) }));
      const executed = items.filter(item => ['TP Hit', 'SL Hit', 'Win', 'Loss'].includes(item.result) || (item.exitFills || []).length > 0);
      const hasCompleteCharges = executed.every(item => item.chargesSynced === true);
      const buyPremium = executed.filter(item => item.action === 'Buy').reduce((sum, item) => sum + investedFor(item), 0);
      const sellPremium = executed.filter(item => item.action === 'Sell').reduce((sum, item) => sum + investedFor(item), 0);
      const sellRows = executed.filter(item => item.action === 'Sell');
      const hasCompleteCapitalBasis = sellRows.every(item => Number(item.marginRequired) > 0);
      const capitalBasis = buyPremium + sellRows.reduce((sum, item) => sum + (Number(item.marginRequired) || 0), 0);
      const pnl = results.reduce((sum, result) => sum + (result.pnl || 0), 0);
      return {
        date, count: items.length,
        wins: items.filter(item => ['Win', 'TP Hit'].includes(item.result)).length,
        losses: items.filter(item => ['Loss', 'SL Hit'].includes(item.result)).length,
        noTrade: items.filter(item => item.result === 'No Trade').length,
        pending: items.filter(item => item.result === 'Pending').length,
        quantity: items.reduce((sum, item) => sum + (Number(item.quantity) || quantityFor(item)), 0),
        pnl,
        buyPremium,
        sellPremium,
        capitalBasis,
        hasCompleteCharges,
        hasExecutedResults: executed.length > 0,
        returnOnCapital: capitalBasis > 0 && hasCompleteCapitalBasis && hasCompleteCharges && executed.length > 0 ? pnl / capitalBasis * 100 : null
      };
    });
  }, [dateRangeEntries]);
  const dayGroups = useMemo(() => {
    const groups = new Map();
    for (const item of dateFiltered) {
      if (!groups.has(item.date)) groups.set(item.date, []);
      groups.get(item.date).push(item);
    }
    return [...groups.entries()].sort(([a], [b]) => b.localeCompare(a));
  }, [dateFiltered]);
  const currentContract = useMemo(() => chain?.contracts?.find(item => item.symbol === form.contractSymbol) || null, [chain, form.contractSymbol]);
  const pendingEntries = entries.filter(item => item.contractSymbol && (
    item.result === 'Pending' && (Number(item.underlyingTarget) > 0 || Number(item.underlyingStopLoss) > 0)
    || item.result === 'TP Hit' && Number(item.target) <= 0 && Number(item.underlyingTarget) > 0
    || item.result === 'SL Hit' && Number(item.stopLoss) <= 0 && Number(item.underlyingStopLoss) > 0
  ));
  const pendingContracts = [...new Set([...entries.filter(item => item.result === 'Pending' && item.contractSymbol).map(item => item.contractSymbol), ...pendingEntries.map(item => item.contractSymbol)])];
  const optionQuotes = useLiveQuotes([...pendingContracts, form.contractSymbol].filter(Boolean));
  const underlyingQuotes = useLiveQuotes([...pendingEntries.map(item => item.symbol), form.symbol].filter(Boolean), true, 'equity');
  const currentOptionQuote = optionQuotes[form.contractSymbol];
  const underlyingQuote = underlyingQuotes[form.symbol];
  const underlyingPrice = underlyingQuote?.price || chain?.underlyingQuote || 0;
  const referenceOptionPremium = currentOptionQuote?.price || currentContract?.ltp || 0;
  const isLiveSession = form.date === indiaDate();
  const metrics = useMemo(() => {
    const pending = entries.filter(item => item.result === 'Pending');
    const liveMarks = pending.map(item => {
      const price = Number(optionQuotes[item.contractSymbol]?.price);
      if (price > 0) return { item, value: (item.action === 'Sell' ? Number(item.entry) - price : price - Number(item.entry)) * (Number(item.quantity) || quantityFor(item)) - (Number(item.charges) || 0), basis: 'Live' };
      const mark = latestEodMark(item);
      return mark ? { item, value: Number(mark.markToMarket) || 0, basis: `EOD ${displayDate(mark.date)}` } : null;
    }).filter(Boolean);
    return {
      count: entries.length, pending: pending.length,
      buyPremium: entries.filter(item => item.action === 'Buy' && item.result !== 'No Trade').reduce((sum, item) => sum + investedFor(item), 0),
      sellPremium: entries.filter(item => item.action === 'Sell' && item.result !== 'No Trade').reduce((sum, item) => sum + investedFor(item), 0),
      pnl: entries.reduce((sum, item) => sum + (pnlFor(item) || 0), 0),
      unpricedCharges: entries.filter(item => (['TP Hit', 'SL Hit', 'Win', 'Loss'].includes(item.result) || (item.exitFills || []).length > 0) && item.chargesSynced !== true).length,
      unrealized: liveMarks.reduce((sum, mark) => sum + mark.value, 0), markedCount: liveMarks.length, liveMarks
    };
  }, [entries, optionQuotes]);
  const todayEntries = entries.filter(item => item.date === indiaDate());
  const todayExecuted = todayEntries.filter(item => ['TP Hit', 'SL Hit', 'Win', 'Loss'].includes(item.result) || (item.exitFills || []).length > 0);
  const todayGross = todayExecuted.reduce((sum, item) => sum + (grossPnlFor(item) || 0), 0);
  const todayGrossKnown = todayExecuted.every(item => grossPnlFor(item) !== null);
  const todayChargesKnown = todayExecuted.every(item => item.chargesSynced === true);
  const todayCharges = todayChargesKnown ? todayExecuted.reduce((sum, item) => sum + (Number(item.charges) || 0), 0) : null;
  const todayNet = todayChargesKnown ? todayGross - todayCharges : null;
  const todayMargin = todayExecuted.reduce((sum, item) => sum + (item.action === 'Sell' ? Number(item.marginRequired) || 0 : investedFor(item)), 0);
  const todayMarginKnown = todayExecuted.every(item => item.action !== 'Sell' || Number(item.marginRequired) > 0);
  const summaryCards = [
    { id: 'count', label: 'Option records', value: metrics.count, detail: `${metrics.pending} pending · ${metrics.count - metrics.pending} closed`, rows: entries },
    { id: 'pending', label: 'Pending trades', value: metrics.pending, detail: 'Open option positions', rows: entries.filter(item => item.result === 'Pending') },
    { id: 'buyPremium', label: 'Buy premium paid', value: money(metrics.buyPremium), detail: 'Cash paid for Buy positions · excludes No Trade', rows: entries.filter(item => item.action === 'Buy' && item.result !== 'No Trade') },
    { id: 'sellPremium', label: 'Sell premium received', value: money(metrics.sellPremium), detail: 'Premium collected before charges · excludes No Trade', rows: entries.filter(item => item.action === 'Sell' && item.result !== 'No Trade') },
    { id: 'unrealized', label: 'Unrealized P&L', value: metrics.markedCount ? money(metrics.unrealized) : '—', detail: `${metrics.markedCount} positions with a live/EOD mark`, rows: metrics.liveMarks.map(mark => ({ ...mark.item, summaryValue: mark.value, summaryBasis: mark.basis })) },
    { id: 'pnl', label: 'Net realized P&L', value: metrics.unpricedCharges ? 'Charges not synced' : money(metrics.pnl), detail: metrics.unpricedCharges ? `${metrics.unpricedCharges} closed trade(s) need actual charges` : 'Closed trades · after charges', rows: entries.filter(item => pnlFor(item) !== null) }
  ];
  const activeSummary = summaryCards.find(card => card.id === selectedSummary);
  async function fetchHistoricalTargetPremium(levelField, premiumField, levelValue = form[levelField], contractSymbol = form.contractSymbol) {
    if (!levelValue || !contractSymbol || !form.symbol || !form.entryTime) return;
    const requestId = ++targetRequest.current[premiumField];
    const requestedLevel = String(levelValue);
    setTargetPremiumLoading(current => ({ ...current, [premiumField]: true }));
    setError('');
    try {
      const query = new URLSearchParams({ underlying: form.symbol, option: contractSymbol, date: form.date, time: form.entryTime, expiry: form.expiry, level: requestedLevel });
      const result = await api(`/fyers/option-target-premium?${query.toString()}`);
      if (requestId !== targetRequest.current[premiumField]) return;
      if (!result.matched) {
        const enteredAt = `${displayDate(form.date)} ${form.entryTime} IST`;
        const status = result.watching === false
          ? `No one-minute candle reached ₹${requestedLevel} before this option expired (entry ${enteredAt}).`
          : `No one-minute candle reached ₹${requestedLevel} after ${enteredAt}. Waiting for a trigger.`;
        setTargetWatchStatus(current => ({ ...current, [premiumField]: status }));
        setNotice(result.watching === false ? `${status} You can enter the premium manually.` : `${status} Live quotes are checked while this Options page is open.`);
        return;
      }
      const hitFields = premiumField === 'target'
        ? { targetHitDate: result.hitDate, targetHitTime: result.candleTime }
        : { stopLossHitDate: result.hitDate, stopLossHitTime: result.candleTime };
      setForm(current => current[levelField] === requestedLevel && current.contractSymbol === contractSymbol && current.date === form.date && current.entryTime === form.entryTime && current.symbol === form.symbol ? { ...current, [premiumField]: String(result.premium), ...hitFields } : current);
      setTargetPremiumTimes(current => ({ ...current, [premiumField]: `${result.hitDate} ${result.candleTime}` }));
      setTargetWatchStatus(current => ({ ...current, [premiumField]: '' }));
      setNotice(`Underlying level first hit on ${displayDate(result.hitDate)} at ${result.candleTime} IST. Filled the option premium from that minute; you can edit it.`);
    } catch (lookupError) {
      if (requestId === targetRequest.current[premiumField]) {
        const message = lookupError instanceof Error ? lookupError.message : 'Could not find a matching historical option premium.';
        setTargetWatchStatus(current => ({ ...current, [premiumField]: `Automatic premium lookup unavailable: ${friendlyError(lookupError, message)} Enter the premium manually or retry.` }));
      }
    } finally {
      if (requestId === targetRequest.current[premiumField]) setTargetPremiumLoading(current => ({ ...current, [premiumField]: false }));
    }
  }

  useEffect(() => {
    if (!form.contractSymbol || !form.entryTime || !form.date) return undefined;
    const timer = window.setTimeout(() => {
      if (form.underlyingTarget) fetchHistoricalTargetPremium('underlyingTarget', 'target');
      if (form.underlyingStopLoss) fetchHistoricalTargetPremium('underlyingStopLoss', 'stopLoss');
    }, 650);
    return () => {
      window.clearTimeout(timer);
      targetRequest.current.target += 1;
      targetRequest.current.stopLoss += 1;
      setTargetPremiumLoading({ target: false, stopLoss: false });
    };
  }, [form.underlyingTarget, form.underlyingStopLoss, form.contractSymbol, form.symbol, form.date, form.entryTime, form.expiry, isLiveSession]);

  useEffect(() => {
    let active = true;
    async function reconcilePendingEntries() {
      for (const item of entries) {
        if (!active || item._id === editingId || !item.contractSymbol) continue;
        const levels = [['underlyingTarget', 'target'], ['underlyingStopLoss', 'stopLoss']].filter(([field, premium]) =>
          Number(item[field]) > 0 && Number(item[premium]) <= 0 && (item.result === 'Pending' || item.result === 'TP Hit' && premium === 'target' || item.result === 'SL Hit' && premium === 'stopLoss')
        );
        if (!levels.length) continue;
        const scanKey = `${item._id}:${item.date}:${item.entryTime}:${item.expiry}:${item.contractSymbol}:${levels.map(([field]) => item[field]).join(':')}`;
        if (scannedSavedEntries.current.has(scanKey)) continue;
        scannedSavedEntries.current.add(scanKey);
        let updated = item;
        const found = [];
        for (const [levelField, premiumField] of levels) {
          try {
            const query = new URLSearchParams({ underlying: item.symbol, option: item.contractSymbol, date: item.date, time: item.entryTime || '09:15', expiry: item.expiry || '', level: String(item[levelField]) });
            const result = await api(`/fyers/option-target-premium?${query.toString()}`);
            if (result.matched) {
              updated = {
                ...updated,
                [premiumField]: Number(result.premium),
                ...(premiumField === 'target'
                  ? { targetHitDate: result.hitDate, targetHitTime: result.candleTime }
                  : { stopLossHitDate: result.hitDate, stopLossHitTime: result.candleTime })
              };
              found.push(`${premiumField === 'target' ? 'TP' : 'SL'} ${displayDate(result.hitDate)} ${result.candleTime} IST · ${money(result.premium)}`);
            }
          } catch (scanError) {
            if (active) setTrackingWarnings(current => ({ ...current, [item._id]: 'Automatic TP/SL premium lookup is unavailable right now. This saved trade is safe; retry later.' }));
          }
        }
        if (active && found.length) {
          try {
            const saved = await api(`/options/${item._id}`, { method: 'PUT', body: JSON.stringify(updated) });
            setEntries(current => current.map(value => value._id === item._id ? saved.entry : value));
            setTrackingWarnings(current => { const next = { ...current }; delete next[item._id]; return next; });
            setNotice(`${item.symbol} underlying level reached. Captured option premium: ${found.join(' · ')}. Review and mark the result when ready.`);
          } catch (saveError) { if (active) setTrackingWarnings(current => ({ ...current, [item._id]: `Premium was found, but this trade could not be updated. Open Edit and save again. ${friendlyError(saveError, '')}` })); }
        }
      }
    }
    reconcilePendingEntries();
    return () => { active = false; };
  }, [entries, editingId]);

  useEffect(() => {
    const price = Number(underlyingPrice);
    const optionPrice = Number(currentOptionQuote?.price);
    if (!(price > 0) || !(optionPrice > 0) || !form.contractSymbol) return;
    const previous = lastUnderlyingPrice.current.symbol === form.symbol ? Number(lastUnderlyingPrice.current.price) : 0;
    lastUnderlyingPrice.current = { symbol: form.symbol, price };
    if (!(previous > 0) || previous === price) return;
    const favourableMoveIsUp = (form.optionType === 'CE') === (form.action === 'Buy');
    const captures = [];
    if (form.underlyingTarget && !targetPremiumTimes.target) {
      const target = Number(form.underlyingTarget);
      const crossed = previous > 0
        ? favourableMoveIsUp ? previous < target && price >= target : previous > target && price <= target
        : favourableMoveIsUp ? price >= target : price <= target;
      if (crossed) captures.push(['target', 'Option target', target]);
    }
    if (form.underlyingStopLoss && !targetPremiumTimes.stopLoss) {
      const stop = Number(form.underlyingStopLoss);
      const crossed = previous > 0
        ? favourableMoveIsUp ? previous > stop && price <= stop : previous < stop && price >= stop
        : favourableMoveIsUp ? price <= stop : price >= stop;
      if (crossed) captures.push(['stopLoss', 'Option stop', stop]);
    }
    if (!captures.length) return;
    const hitTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
    const hitDateTime = `${indiaDate()} ${hitTime}`;
    const premiumFields = Object.fromEntries(captures.map(([field]) => [field, String(optionPrice)]));
    setForm(current => ({
      ...current,
      ...premiumFields,
      ...Object.fromEntries(captures.flatMap(([field]) => field === 'target'
        ? [['targetHitDate', indiaDate()], ['targetHitTime', hitTime]]
        : [['stopLossHitDate', indiaDate()], ['stopLossHitTime', hitTime]]))
    }));
    setTargetPremiumTimes(current => ({ ...current, ...Object.fromEntries(captures.map(([field]) => [field, hitDateTime])) }));
    setTargetWatchStatus(current => ({ ...current, ...Object.fromEntries(captures.map(([field]) => [field, ''])) }));
    setNotice(`${captures.map(([, name, level]) => `${name} ${level}`).join(' and ')} crossed. Captured the live option premium ${money(optionPrice)} at ${hitTime} IST.`);
  }, [underlyingPrice, currentOptionQuote?.price, form.symbol, form.contractSymbol, form.optionType, form.action, form.underlyingTarget, form.underlyingStopLoss, targetPremiumTimes.target, targetPremiumTimes.stopLoss]);

  useEffect(() => {
    for (const item of pendingEntries) {
      const underlyingPriceNow = Number(underlyingQuotes[item.symbol]?.price);
      const optionPriceNow = Number(optionQuotes[item.contractSymbol]?.price);
      if (!(underlyingPriceNow > 0) || !(optionPriceNow > 0)) continue;
      const previous = Number(lastSavedUnderlyingPrices.current[item._id]) || 0;
      lastSavedUnderlyingPrices.current[item._id] = underlyingPriceNow;
      if (!(previous > 0) || previous === underlyingPriceNow) continue;
      const favourableMoveIsUp = (item.optionType === 'CE') === (item.action === 'Buy');
      const captured = {};
      if ((item.result === 'Pending' || item.result === 'TP Hit') && Number(item.underlyingTarget) > 0 && !Number(item.target) && !savedTriggerLocks.current.has(`${item._id}:target`)) {
        const level = Number(item.underlyingTarget);
        const crossed = previous > 0
          ? favourableMoveIsUp ? previous < level && underlyingPriceNow >= level : previous > level && underlyingPriceNow <= level
          : favourableMoveIsUp ? underlyingPriceNow >= level : underlyingPriceNow <= level;
        if (crossed) Object.assign(captured, { target: optionPriceNow, targetHitDate: indiaDate(), targetHitTime: indiaTime() });
      }
      if ((item.result === 'Pending' || item.result === 'SL Hit') && Number(item.underlyingStopLoss) > 0 && !Number(item.stopLoss) && !savedTriggerLocks.current.has(`${item._id}:stopLoss`)) {
        const level = Number(item.underlyingStopLoss);
        const crossed = previous > 0
          ? favourableMoveIsUp ? previous > level && underlyingPriceNow <= level : previous < level && underlyingPriceNow >= level
          : favourableMoveIsUp ? underlyingPriceNow <= level : underlyingPriceNow >= level;
        if (crossed) Object.assign(captured, { stopLoss: optionPriceNow, stopLossHitDate: indiaDate(), stopLossHitTime: indiaTime() });
      }
      if (!Object.keys(captured).length) continue;
      Object.keys(captured).forEach(field => savedTriggerLocks.current.add(`${item._id}:${field}`));
      const updated = { ...item, ...captured };
      api(`/options/${item._id}`, { method: 'PUT', body: JSON.stringify(updated) })
        .then(result => {
          setEntries(current => current.map(value => value._id === item._id ? result.entry : value));
          setNotice(`${item.symbol} reached an underlying level. Captured the live option premium ${money(optionPriceNow)}; review and mark the result when ready.`);
        })
        .catch(captureError => {
          Object.keys(captured).forEach(field => savedTriggerLocks.current.delete(`${item._id}:${field}`));
          setTrackingWarnings(current => ({ ...current, [item._id]: `Live premium was detected but could not be saved. Open Edit and save again. ${friendlyError(captureError, '')}` }));
        });
    }
  }, [pendingEntries, underlyingQuotes, optionQuotes]);

  function updateUnderlyingTarget(field, premiumField, value) {
    const estimate = isLiveSession && currentContract ? estimatedOptionPremium(value, underlyingPrice, referenceOptionPremium, currentContract.greeks) : null;
    setTargetPremiumTimes(current => ({ ...current, [premiumField]: '' }));
    setTargetWatchStatus(current => ({ ...current, [premiumField]: '' }));
    const hitFields = premiumField === 'target' ? { targetHitDate: '', targetHitTime: '' } : { stopLossHitDate: '', stopLossHitTime: '' };
    setForm(current => ({ ...current, [field]: value, [premiumField]: estimate !== null ? String(estimate) : value === '' || !isLiveSession ? '' : current[premiumField], ...hitFields }));
  }

  function toggleUnderlyingLevel(kind, enabled) {
    const premiumField = kind === 'target' ? 'target' : 'stopLoss';
    const levelField = kind === 'target' ? 'underlyingTarget' : 'underlyingStopLoss';
    const hitDateField = kind === 'target' ? 'targetHitDate' : 'stopLossHitDate';
    const hitTimeField = kind === 'target' ? 'targetHitTime' : 'stopLossHitTime';
    setForm(current => ({ ...current, [kind === 'target' ? 'enableTarget' : 'enableStopLoss']: enabled, ...(!enabled ? { [levelField]: '', [premiumField]: '', [hitDateField]: '', [hitTimeField]: '' } : {}) }));
    if (!enabled) {
      setTargetPremiumTimes(current => ({ ...current, [kind]: '' }));
      setTargetWatchStatus(current => ({ ...current, [kind]: '' }));
    }
  }

  function refreshTargetPremiums() {
    if (isLiveSession) {
      setForm(current => ({ ...current, target: current.underlyingTarget ? String(estimatedOptionPremium(current.underlyingTarget, underlyingPrice, referenceOptionPremium, currentContract?.greeks) ?? current.target) : current.target, stopLoss: current.underlyingStopLoss ? String(estimatedOptionPremium(current.underlyingStopLoss, underlyingPrice, referenceOptionPremium, currentContract?.greeks) ?? current.stopLoss) : current.stopLoss }));
      return;
    }
    if (form.underlyingTarget) fetchHistoricalTargetPremium('underlyingTarget', 'target');
    if (form.underlyingStopLoss) fetchHistoricalTargetPremium('underlyingStopLoss', 'stopLoss');
  }

  function selectTodayStock(stock) {
    chainRequest.current += 1;
    setChain(null);
    setTargetPremiumTimes({ target: '', stopLoss: '' });
    setTargetWatchStatus({ target: '', stopLoss: '' });
    setMarginEstimate(null);
    setMarginError('');
    setForm(current => ({
      ...current,
      symbol: stock.symbol,
      stockName: stock.stockName || '',
      date: stock.tradingDate || indiaDate(),
      entryTime: stock.actualEntryTime || current.entryTime,
      action: stock.actualDirection || current.action,
      lotSize: current.lotSize,
      contractSymbol: '',
      strike: '',
      entry: '',
      target: '',
      stopLoss: '',
      underlyingTarget: stock.target ? String(stock.target) : '',
      underlyingStopLoss: stock.stopLoss ? String(stock.stopLoss) : '',
      enableTarget: Number(stock.target) > 0,
      enableStopLoss: Number(stock.stopLoss) > 0,
      exit: '',
      exitDate: '',
      exitTime: '',
      result: 'Pending',
      charges: '',
      chargesSynced: false
    }));
    loadOptionChain(stock.symbol);
  }

  function update(key, value) {
    const marginInputs = ['action', 'entry', 'lots', 'lotSize', 'contractSymbol'];
    setForm(current => ({ ...current, [key]: value, ...(marginInputs.includes(key) ? { marginRequired: '', availableMargin: '' } : {}) }));
    if (marginInputs.includes(key)) {
      setMarginEstimate(null);
      setMarginError('');
    }
  }
  function updatePremium(key, value) {
    update(key, value);
    const premiumField = key === 'target' ? 'target' : 'stopLoss';
    setTargetWatchStatus(current => ({ ...current, [premiumField]: '' }));
  }
  function chooseOption(contract) {
    setMarginEstimate(null); setMarginError('');
    if (!contract) { setForm(current => ({ ...current, contractSymbol: '', strike: '', entry: '', lotSize: '', marginRequired: '', availableMargin: '' })); return; }
    setTargetPremiumTimes({ target: '', stopLoss: '' });
    setTargetWatchStatus({ target: '', stopLoss: '' });
    const quoteEntry = form.date === indiaDate() ? (form.action === 'Buy' ? (contract.ask || contract.ltp) : (contract.bid || contract.ltp)) : 0;
    const spot = underlyingPrice || chain?.underlyingQuote || 0;
    const premium = quoteEntry || contract.ltp;
    const targetEstimate = isLiveSession ? estimatedOptionPremium(form.underlyingTarget, spot, premium, contract.greeks) : null;
    const stopEstimate = isLiveSession ? estimatedOptionPremium(form.underlyingStopLoss, spot, premium, contract.greeks) : null;
    setForm(current => ({ ...current, contractSymbol: contract.symbol, entryGreeks: contract.greeks || null, optionType: contract.optionType, strike: String(contract.strike), entry: quoteEntry ? String(quoteEntry) : '', target: targetEstimate !== null ? String(targetEstimate) : current.target, stopLoss: stopEstimate !== null ? String(stopEstimate) : current.stopLoss, targetHitDate: '', targetHitTime: '', stopLossHitDate: '', stopLossHitTime: '', lotSize: contract.lotSize ? String(contract.lotSize) : current.lotSize, expiry: chain?.selectedExpiry?.date || current.expiry, expiryTimestamp: chain?.selectedExpiry?.timestamp || current.expiryTimestamp, marginRequired: '', availableMargin: '' }));
  }
  function updateAction(action) {
    setMarginEstimate(null); setMarginError('');
    setForm(current => {
      const premium = currentContract && current.date === indiaDate() ? (action === 'Buy' ? (currentContract.ask || currentContract.ltp) : (currentContract.bid || currentContract.ltp)) : 0;
      return { ...current, action, marginRequired: '', availableMargin: '', ...(premium ? { entry: String(premium) } : {}) };
    });
  }
  function updateResult(result) {
    setForm(current => {
      const exit = result === 'TP Hit' && Number(current.target) > 0 ? String(current.target)
        : result === 'SL Hit' && Number(current.stopLoss) > 0 ? String(current.stopLoss)
          : result === 'Pending' || result === 'No Trade' ? '' : current.exit;
      const triggerDate = result === 'TP Hit' ? current.targetHitDate : result === 'SL Hit' ? current.stopLossHitDate : '';
      const triggerTime = result === 'TP Hit' ? current.targetHitTime : result === 'SL Hit' ? current.stopLossHitTime : '';
      return {
        ...current,
        result,
        exit,
        exitDate: result === 'Pending' ? '' : triggerDate || current.exitDate || indiaDate(),
        exitTime: result === 'Pending' ? '' : triggerTime || current.exitTime || indiaTime()
      };
    });
  }
  function editEntry(item) {
    setMarginEstimate(null); setMarginError('');
    setEditingId(item._id);
    setChain(null);
    setTargetPremiumTimes({ target: item.targetHitDate ? `${item.targetHitDate} ${item.targetHitTime || ''}`.trim() : '', stopLoss: item.stopLossHitDate ? `${item.stopLossHitDate} ${item.stopLossHitTime || ''}`.trim() : '' });
    setTargetWatchStatus({ target: '', stopLoss: '' });
    const exitedQuantity = (item.exitFills || []).reduce((sum, fill) => sum + Number(fill.quantity), 0);
    setForm({ symbol: item.symbol, stockName: item.stockName || '', contractSymbol: item.contractSymbol || '', entryGreeks: item.entryGreeks || null, date: item.date, entryTime: item.entryTime || '', action: item.action, optionType: item.optionType, strike: String(item.strike), expiry: item.expiry || '', expiryTimestamp: item.expiryTimestamp || '', entry: String(item.entry), target: item.target ? String(item.target) : '', stopLoss: item.stopLoss ? String(item.stopLoss) : '', underlyingTarget: item.underlyingTarget ? String(item.underlyingTarget) : '', underlyingStopLoss: item.underlyingStopLoss ? String(item.underlyingStopLoss) : '', enableTarget: Number(item.underlyingTarget) > 0 || Number(item.target) > 0, enableStopLoss: Number(item.underlyingStopLoss) > 0 || Number(item.stopLoss) > 0, targetHitDate: item.targetHitDate || '', targetHitTime: item.targetHitTime || '', stopLossHitDate: item.stopLossHitDate || '', stopLossHitTime: item.stopLossHitTime || '', lots: String(item.lots), lotSize: String(item.lotSize), exit: item.exit ? String(item.exit) : '', exitDate: item.exitDate || '', exitTime: item.exitTime || '', result: item.result, charges: item.chargesSynced ? String(item.charges || 0) : '', chargesSynced: item.chargesSynced === true, marginRequired: item.marginRequired ? String(item.marginRequired) : '', availableMargin: item.availableMargin === null || item.availableMargin === undefined ? '' : String(item.availableMargin), partialExitQuantity: '', partialExitPrice: '', partialExitDate: indiaDate(), partialExitTime: indiaTime(), remainingQuantity: Number.isInteger(Number(item.remainingQuantity)) ? Number(item.remainingQuantity) : Math.max(0, Number(item.quantity) - exitedQuantity) });
    if (item.contractSymbol) loadOptionChain(item.symbol, item.expiryTimestamp || '', true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function saveEntry(event) {
    event.preventDefault();
    if (saving) return;
    if (!form.symbol.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(form.date) || !(Number(form.entry) > 0)) { setError('Enter the underlying, entry date, and a valid entry premium.'); return; }
    if (!editingId && (isWeekend(form.date) || holidayDates.includes(form.date))) { setError('Choose an NSE trading day. Weekends and marked holidays are unavailable.'); return; }
    if (['Win', 'Loss'].includes(form.result) && !(Number(form.exit) > 0)) { setError('Enter the exit premium before recording a manual Win or Loss.'); return; }
    if (form.exit && !(Number(form.exit) > 0)) { setError('Exit premium must be a positive number.'); return; }
    const partialQuantity = Number(form.partialExitQuantity);
    const partialPrice = Number(form.partialExitPrice);
    if ((form.partialExitQuantity || form.partialExitPrice) && (!editingId || form.result !== 'Pending' || !Number.isInteger(partialQuantity) || partialQuantity < 1 || !(partialPrice > 0))) { setError('For a partial exit, enter a whole contract quantity and a positive exit premium while editing an open trade.'); return; }
    const existingForEdit = entries.find(item => item._id === editingId);
    const previouslyExited = (existingForEdit?.exitFills || []).reduce((sum, fill) => sum + Number(fill.quantity), 0);
    const stillOpen = Number(existingForEdit?.remainingQuantity ?? Math.max(0, Number(existingForEdit?.quantity) - previouslyExited));
    if (partialQuantity > stillOpen) { setError(`Only ${stillOpen} contracts remain open.`); return; }
    if ((form.enableTarget && form.underlyingTarget && !(Number(form.underlyingTarget) > 0)) || (form.enableStopLoss && form.underlyingStopLoss && !(Number(form.underlyingStopLoss) > 0))) { setError('TP and SL prices must be positive, or left blank.'); return; }
    if ((form.enableTarget && form.target && !(Number(form.target) > 0)) || (form.enableStopLoss && form.stopLoss && !(Number(form.stopLoss) > 0))) { setError('TP and SL premiums must be positive, or left blank.'); return; }
    if (form.result !== 'Pending' && ['TP Hit', 'SL Hit', 'Win', 'Loss'].includes(form.result) && (!form.exitDate || !form.exitTime)) { setError('Add the actual exit date and time for this closed position.'); return; }
    const selectedStrike = Number(currentContract?.strike) || (form.contractSymbol ? Number(form.strike) : 0);
    if (!form.contractSymbol || !(selectedStrike > 0)) { setError('Select an option contract. Its strike price will fill automatically.'); return; }
    if (!Number.isInteger(Number(form.lots)) || Number(form.lots) < 1 || !Number.isInteger(Number(form.lotSize)) || Number(form.lotSize) < 1) { setError('Enter valid whole lots and lot size.'); return; }
    setSaving(true); setError(''); setNotice('');
    const payload = { ...form, symbol: form.symbol.trim().toUpperCase(), contractSymbol: form.contractSymbol, entryGreeks: currentContract?.greeks || form.entryGreeks || null, entry: Number(form.entry), strike: selectedStrike, target: form.enableTarget && form.target ? Number(form.target) : null, stopLoss: form.enableStopLoss && form.stopLoss ? Number(form.stopLoss) : null, underlyingTarget: form.enableTarget && form.underlyingTarget ? Number(form.underlyingTarget) : null, underlyingStopLoss: form.enableStopLoss && form.underlyingStopLoss ? Number(form.underlyingStopLoss) : null, targetHitDate: form.enableTarget ? form.targetHitDate : '', targetHitTime: form.enableTarget ? form.targetHitTime : '', stopLossHitDate: form.enableStopLoss ? form.stopLossHitDate : '', stopLossHitTime: form.enableStopLoss ? form.stopLossHitTime : '', lots: Number(form.lots), lotSize: Number(form.lotSize), quantity: draftQuantity, investmentAmount: draftInvestment, exit: form.exit ? Number(form.exit) : null, partialExit: partialQuantity && partialPrice ? { quantity: partialQuantity, price: partialPrice, date: form.partialExitDate, time: form.partialExitTime } : null, charges: Number(form.charges) || 0, chargesSynced: form.chargesSynced === true, marginRequired: form.marginRequired ? Number(form.marginRequired) : null, availableMargin: form.availableMargin ? Number(form.availableMargin) : null };
    try {
      const result = await api(editingId ? `/options/${editingId}` : '/options', { method: editingId ? 'PUT' : 'POST', body: JSON.stringify(payload) });
      setEntries(current => (editingId ? current.map(item => item._id === editingId ? result.entry : item) : [result.entry, ...current]).sort((a, b) => b.date.localeCompare(a.date) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''))));
      setHistoryFrom(''); setHistoryTo(''); setHistoryDate(result.entry.date); setAllDates(false);
      setForm(emptyForm()); setEditingId(''); setMarginEstimate(null); setMarginError(''); setTargetPremiumTimes({ target: '', stopLoss: '' }); setTargetWatchStatus({ target: '', stopLoss: '' }); setError(''); setNotice(editingId ? 'Option record updated.' : 'Option trade recorded and shown below.');
    } catch (saveError) { setError(friendlyError(saveError, 'Could not save this option trade.')); }
    finally { setSaving(false); }
  }

  async function linkStockToOption(optionId, itemId) {
    try {
      const result = await api(`/options/${optionId}/link-stock`, {
        method: 'PUT',
        body: JSON.stringify({ itemId })
      });
      setEntries(current => current.map(item => item._id === optionId ? result.entry : item));
      setLinkCandidates(current => current.filter(candidate => candidate.optionId !== optionId));
      setNotice('Stock trade details linked to this option record.');
      setError('');
    } catch (linkError) {
      setError(friendlyError(linkError, 'Could not link the matching stock trade.'));
    }
  }

  async function deleteEntry(item) {
    if (!window.confirm(`Delete ${item.symbol} ${item.strike} ${item.optionType} from Options?`)) return;
    try {
      await api(`/options/${item._id}`, { method: 'DELETE' });
      setEntries(current => current.filter(value => value._id !== item._id));
      if (editingId === item._id) { setEditingId(''); setForm(emptyForm()); }
      setNotice(`${item.symbol} option record deleted.`); setError('');
    } catch (deleteError) { setError(deleteError instanceof Error ? deleteError.message : 'Could not delete this record.'); }
  }

  async function markResult(item, result) {
    if (result === item.result) return;
    const description = result === 'Pending' ? 'reopen' : result === 'No Trade' ? 'mark as No Trade' : `close as ${result}`;
    if (!window.confirm(`${description} ${item.symbol} ${item.strike} ${item.optionType}? You can edit the result later.`)) return;
    const exit = result === 'TP Hit' ? Number(item.target) || Number(item.exit) : result === 'SL Hit' ? Number(item.stopLoss) || Number(item.exit) : result === 'No Trade' || result === 'Pending' ? null : Number(item.exit) || null;
    if (['Win', 'Loss'].includes(result) && !(exit > 0)) { setError('Edit this trade and enter its exit premium before recording a manual Win or Loss.'); return; }
    setError(''); setNotice('');
    try {
      const triggerDate = result === 'TP Hit' ? item.targetHitDate : result === 'SL Hit' ? item.stopLossHitDate : '';
      const triggerTime = result === 'TP Hit' ? item.targetHitTime : result === 'SL Hit' ? item.stopLossHitTime : '';
      const resultValue = await api(`/options/${item._id}`, { method: 'PUT', body: JSON.stringify({ ...item, result, exit, exitFills: result === 'Pending' ? [] : item.exitFills, remainingQuantity: result === 'Pending' ? null : item.remainingQuantity, averageExitPrice: result === 'Pending' ? null : item.averageExitPrice, exitDate: result === 'Pending' ? '' : triggerDate || item.exitDate || indiaDate(), exitTime: result === 'Pending' ? '' : triggerTime || item.exitTime || indiaTime() }) });
      setEntries(current => current.map(value => value._id === item._id ? resultValue.entry : value));
    } catch (updateError) { setError(updateError instanceof Error ? updateError.message : 'Could not update this option result.'); }
  }

  function openSession(date) {
    setHistoryDate(date);
    setAllDates(false);
    window.setTimeout(() => document.getElementById('options-selected-session')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 40);
  }

  return <div className="options-page">
    <header className="page-head"><div><div className="eyebrow">METHOD C · OPTIONS</div><h1>Method C = Options</h1><p>Record CE and PE trades, distinguish premium paid from premium received, and review P&amp;L.</p></div></header>
    <section className="options-daily-summary panel" aria-label="Today's executed options totals"><div className="options-daily-summary-heading"><div><span className="eyebrow">TODAY · {displayDate(indiaDate())}</span><h2>Daily trading summary</h2></div><span>{todayExecuted.length} executed {todayExecuted.length === 1 ? 'trade' : 'trades'}</span></div><div className="options-daily-summary-grid">
      <div><small>Total trades</small><b>{todayExecuted.length}</b></div>
      <div><small>Winning trades</small><b className="positive">{todayExecuted.filter(item => ['Win','TP Hit'].includes(item.result)).length}</b></div>
      <div><small>Losing trades</small><b className="negative">{todayExecuted.filter(item => ['Loss','SL Hit'].includes(item.result)).length}</b></div>
      <div><small>Premium received</small><b>{money(todayExecuted.filter(item => item.action === 'Sell').reduce((sum, item) => sum + investedFor(item), 0))}</b></div>
      <div><small>Buyback cost</small><b>{money(todayExecuted.filter(item => item.action === 'Sell').reduce((sum, item) => sum + (buybackCostFor(item) || 0), 0))}</b></div>
      <div><small>Gross realized P&amp;L</small><b className={todayGross > 0 ? 'positive' : todayGross < 0 ? 'negative' : ''}>{todayGrossKnown ? money(todayGross) : 'Not available'}</b></div>
      <div><small>Total charges</small><b>{todayCharges === null ? 'Charges not synced' : money(todayCharges)}</b></div>
      <div><small>Net realized P&amp;L</small><b className={todayNet > 0 ? 'positive' : todayNet < 0 ? 'negative' : ''}>{todayNet === null ? 'Charges not synced' : money(todayNet)}</b></div>
      <div><small>Total margin used</small><b>{todayMarginKnown ? money(todayMargin) : 'Not available'}</b></div>
      <div><small>Return on total margin</small><b>{todayNet === null || !todayMarginKnown || !(todayMargin > 0) ? 'Not available' : `${(todayNet / todayMargin * 100).toFixed(2)}%`}</b></div>
    </div><p>Closed option trades dated today are counted once. Net P&amp;L and return stay unavailable until actual charges and required short-trade margin are recorded.</p></section>
    <section className="options-overview" aria-label="Options totals">{summaryCards.map(card => <button type="button" key={card.id} className={`options-overview-card ${card.id}${card.id === 'unrealized' && metrics.unrealized !== 0 ? metrics.unrealized > 0 ? ' positive' : ' negative' : ''}`} onClick={() => setSelectedSummary(card.id)} aria-label={`${card.label}: ${card.value}. Open details`}><small>{card.label}</small><b>{card.value}</b><small>{card.detail}</small><span className="options-overview-more">View details <ChevronRight size={13}/></span></button>)}</section>
    <section className="panel options-today-fetch" aria-label="Fetch today's watchlist stocks">
      <div className="options-today-fetch-head">
        <div><span className="eyebrow">TODAY'S WATCHLIST</span><h2>Fetch today's stocks</h2><p>Choose a stock marked Win or Loss, then RECORD can prefill the matching session details for an options trade.</p></div>
        <button type="button" className="btn subtle" onClick={loadTodayStocks} disabled={todayStocksLoading}><RefreshCw size={15} className={todayStocksLoading ? 'spin' : ''}/>{todayStocksLoading ? 'Fetching…' : 'Fetch today'}</button>
      </div>
      {todayStocksError && <p className="options-message error" role="alert">{todayStocksError}</p>}
      {!todayStocksLoading && !todayStocksError && !todayStocks.length && <p className="options-today-empty">No stocks are planned for today in your watchlists.</p>}
      {todayStocks.length > 0 && <div className="options-today-stocks">
        {todayStocks.map(stock => {
          const usable = ['Win', 'Loss'].includes(stock.outcome);
          return <button type="button" key={stock._id} className={`options-today-stock ${usable ? 'verified' : ''}`} onClick={() => selectTodayStock(stock)}>
            <div><b>{stock.symbol}</b><span>{stock.stockName || stock.watchlistName || 'Watchlist stock'}</span></div>
            <small className={`options-today-result ${String(stock.outcome || 'Pending').toLowerCase().replaceAll(' ', '-')}`}>{stock.outcome || 'Pending'}</small>
            {usable && <span>{stock.actualEntryTime ? `${stock.actualEntryTime} IST` : 'Time not recorded'} · Qty {stock.actualQuantity || 'Not recorded'}</span>}
          </button>;
        })}
      </div>}
      <div className="options-today-actions">
        <button type="button" className="btn subtle" disabled={!form.symbol || !form.contractSymbol} onClick={fetchHistoricalPremium}>
          <RefreshCw size={14} className={historyPriceLoading ? 'spin' : ''}/>{historyPriceLoading ? 'Checking entry premium…' : 'Check selected stock'}
        </button>
        <small>Only verified Win/Loss data is carried into the options form. Missing details remain blank.</small>
      </div>
    </section>
    <form className="panel options-form" noValidate onSubmit={saveEntry}>
      <div className="options-form-heading"><div><span className="options-form-icon"><Activity size={18}/></span><div><h2>{editingId ? 'Edit option trade' : 'Record an option trade'}</h2><p>Keep option records here, separate from your stock plans and trade history.</p></div></div>{editingId && <button type="button" className="icon-btn" onClick={() => { setEditingId(''); setForm(emptyForm()); setTargetWatchStatus({ target: '', stopLoss: '' }); }} aria-label="Cancel edit"><X size={17}/></button>}</div>
      <div className="options-fields">
        <div className="options-section-label"><span>01</span><div><b>Session &amp; instrument</b><small>Choose what you traded and when.</small></div></div>
        <label className="option-symbol-field">Stock / underlying<StockAutocomplete required maxLength="30" value={form.symbol} onChange={event => { chainRequest.current += 1; setChain(null); setChainError(''); setChainAsOf(''); setForm(current => ({ ...current, symbol: event.target.value.toUpperCase(), stockName: '', contractSymbol: '', strike: '', expiry: '', expiryTimestamp: '', entry: '', target: '', stopLoss: '', underlyingTarget: '', underlyingStopLoss: '', targetHitDate: '', targetHitTime: '', stopLossHitDate: '', stopLossHitTime: '', lotSize: '' })); }} onSelect={stock => { chainRequest.current += 1; setChain(null); setTargetPremiumTimes({ target: '', stopLoss: '' }); setTargetWatchStatus({ target: '', stopLoss: '' }); setForm(current => ({ ...current, symbol: stock.symbol, stockName: stock.name, contractSymbol: '', strike: '', expiry: '', expiryTimestamp: '', entry: '', target: '', stopLoss: '', underlyingTarget: '', underlyingStopLoss: '', targetHitDate: '', targetHitTime: '', stopLossHitDate: '', stopLossHitTime: '', lotSize: stock.lotSize ? String(stock.lotSize) : '' })); loadOptionChain(stock.symbol); }} placeholder="Search stock or index" autoComplete="off"/></label>
         <label className="option-trading-date">Entry date<TradingDateField value={form.date} holidays={holidayDates} onChange={date => { setError(''); setTargetPremiumTimes({ target: '', stopLoss: '' }); setTargetWatchStatus({ target: '', stopLoss: '' }); setForm(current => ({ ...current, date, entry: '', target: '', stopLoss: '', targetHitDate: '', targetHitTime: '', stopLossHitDate: '', stopLossHitTime: '', exitDate: '', exitTime: '' })); }}/><small className="options-field-hint">Choose a highlighted NSE session. Holiday dates are unavailable.</small></label>
        <label>Entry time · IST<TradingTimeField value={form.entryTime} onChange={value => update('entryTime', value)}/>{isOutsideMarketHours(form.entryTime) && <small className="option-market-note">Entry premium lookup needs 09:15–15:29. TP/SL checks continue on later sessions.</small>}</label>
        <label>Position<select value={form.action} onChange={event => updateAction(event.target.value)}><option>Buy</option><option>Sell</option></select></label>
        <div className="options-section-label"><span>02</span><div><b>Option contract</b><small>Set the expiry, side, and strike.</small></div></div>
        <label>Option side<select value={form.optionType} onChange={event => { setTargetPremiumTimes({ target: '', stopLoss: '' }); setTargetWatchStatus({ target: '', stopLoss: '' }); setForm(current => ({ ...current, optionType: event.target.value, contractSymbol: '', strike: '', entry: '', target: '', stopLoss: '', targetHitDate: '', targetHitTime: '', stopLossHitDate: '', stopLossHitTime: '' })); }}><option>CE</option><option>PE</option></select></label>
        {chain?.expiries?.length ? <label>Expiry<select disabled={chainLoading} value={form.expiryTimestamp} onChange={event => loadOptionChain(form.symbol, event.target.value)}>{chain.expiries.map(expiry => <option key={expiry.timestamp} value={expiry.timestamp}>{expiry.label}{expiry.timestamp === chain.expiries[0]?.timestamp ? ' · nearest' : ''}</option>)}</select></label> : <label>Expiry date<input type="date" value={form.expiry} onChange={event => { update('expiry', event.target.value); update('expiryTimestamp', ''); }}/>{chainLoading ? <small className="option-market-note">Loading the nearest FYERS expiry…</small> : form.symbol && !chainError ? <small className="option-market-note">Select the stock from the search suggestions to load the nearest expiry automatically.</small> : null}</label>}
        {chainError && <p className="options-message error option-expiry-error" role="alert">Could not load the expiry list: {chainError} <button type="button" className="text-btn" onClick={() => loadOptionChain(form.symbol, form.expiryTimestamp)}>Retry</button></p>}
        <label className="option-contract-field">Option contract / strike<select disabled={!chain?.contracts?.length || chainLoading} value={form.contractSymbol} onChange={event => chooseOption(chain?.contracts?.find(contract => contract.symbol === event.target.value))}><option value="">{chainLoading ? 'Loading contracts…' : `Select ${form.optionType} strike`}</option>{(chain?.contracts || []).filter(contract => contract.optionType === form.optionType).map(contract => <option key={contract.symbol} value={contract.symbol}>{contract.strike.toLocaleString('en-IN')} {contract.optionType} · LTP {money(contract.ltp)}{contract.lotSize ? ` · lot ${contract.lotSize}` : ''}</option>)}</select></label>
        <label>Contract strike · automatic<span className="options-readonly-value">{currentContract?.strike ? Number(currentContract.strike).toLocaleString('en-IN') : form.strike ? Number(form.strike).toLocaleString('en-IN') : 'Select a contract'}</span><small className="options-field-hint">Filled from the selected option contract.</small></label>
        <div className="options-section-label"><span>03</span><div><b>Position &amp; risk</b><small>Record your size, premium, and planned levels.</small></div></div>
        <section className="options-underlying-levels" aria-label="Underlying target and stop estimates">
          <div className="options-underlying-heading"><div><b>Underlying price levels</b><small>Enter stock or index prices. RECORD finds the matching option premium automatically.</small></div><div className="options-underlying-tools"><span className="options-underlying-quote"><small>{isLiveSession ? `${underlyingQuote?.instrumentType || 'FYERS'} reference` : 'Entry date · scanning forward'}</small><b>{isLiveSession ? (underlyingPrice ? money(underlyingPrice) : 'Waiting for quote') : displayDate(form.date)}</b></span><button type="button" className="text-btn" disabled={!currentContract || (isLiveSession && (!underlyingPrice || !referenceOptionPremium)) || (!isLiveSession && !form.underlyingTarget && !form.underlyingStopLoss)} onClick={refreshTargetPremiums}><RefreshCw size={13}/> {isLiveSession ? 'Refresh estimate' : 'Find premium'}</button></div></div>
          <div className="options-level-toggles">
            <label><input type="checkbox" checked={form.enableTarget} onChange={event => toggleUnderlyingLevel('target', event.target.checked)}/> Track take profit</label>
            <label><input type="checkbox" checked={form.enableStopLoss} onChange={event => toggleUnderlyingLevel('stopLoss', event.target.checked)}/> Track stop loss</label>
          </div>
          <div className="options-underlying-grid">
            {form.enableTarget && <>
              <label>Underlying target · TP<input type="text" inputMode="decimal" value={form.underlyingTarget} onChange={event => updateUnderlyingTarget('underlyingTarget', 'target', event.target.value)} placeholder="Stock / index price (optional)"/></label>
              <label>Option TP premium · editable<input type="text" inputMode="decimal" value={form.target} onChange={event => updatePremium('target', event.target.value)} placeholder={targetWatchStatus.target ? 'Enter manually or wait for TP trigger' : isLiveSession ? 'Auto-estimated from TP' : 'Auto-fetch after entering TP'}/><small className={`options-field-hint${targetWatchStatus.target.startsWith('Lookup error:') ? ' lookup-error' : targetPremiumTimes.target ? ' triggered' : targetWatchStatus.target ? ' waiting' : ''}`}>{targetPremiumLoading.target ? 'Checking every session since entry…' : targetPremiumTimes.target ? `Triggered ${targetPremiumTimes.target} IST; editable.` : targetWatchStatus.target || (!isLiveSession ? 'Optional; stays blank if a premium cannot be found.' : !currentContract?.greeks || currentContract.greeks.delta === null || currentContract.greeks.delta === undefined ? 'Optional; enter the premium manually if needed.' : 'Optional; estimated until the level is reached.')}</small></label>
            </>}
            {form.enableStopLoss && <>
              <label>Underlying stop · SL<input type="text" inputMode="decimal" value={form.underlyingStopLoss} onChange={event => updateUnderlyingTarget('underlyingStopLoss', 'stopLoss', event.target.value)} placeholder="Stock / index price (optional)"/></label>
              <label>Option SL premium · editable<input type="text" inputMode="decimal" value={form.stopLoss} onChange={event => updatePremium('stopLoss', event.target.value)} placeholder={targetWatchStatus.stopLoss ? 'Enter manually or wait for SL trigger' : isLiveSession ? 'Auto-estimated from SL' : 'Auto-fetch after entering SL'}/><small className={`options-field-hint${targetWatchStatus.stopLoss.startsWith('Lookup error:') ? ' lookup-error' : targetPremiumTimes.stopLoss ? ' triggered' : targetWatchStatus.stopLoss ? ' waiting' : ''}`}>{targetPremiumLoading.stopLoss ? 'Checking every session since entry…' : targetPremiumTimes.stopLoss ? `Triggered ${targetPremiumTimes.stopLoss} IST; editable.` : targetWatchStatus.stopLoss || (!isLiveSession ? 'Optional; stays blank if a premium cannot be found.' : !currentContract?.greeks || currentContract.greeks.delta === null || currentContract.greeks.delta === undefined ? 'Optional; enter the premium manually if needed.' : 'Optional; estimated until the level is reached.')}</small></label>
            </>}
            {!form.enableTarget && !form.enableStopLoss && <p className="options-levels-disabled">TP and SL tracking are off. Tick either option to add a level.</p>}
          </div>
          <p className="options-underlying-disclaimer">A premium is filled only after the underlying reaches your level. Historical matches use the selected option’s close from the same one-minute candle; live quotes are checked about every 10 seconds while this page is open. If FYERS cannot supply a matching candle, the field shows the lookup error and stays editable.</p>
        </section>
        <label>Buy / sell lots<input type="number" min="1" step="1" required value={form.lots} onChange={event => update('lots', event.target.value)}/></label>
        <label>Lot size · editable<input type="number" min="1" step="1" required value={form.lotSize} onChange={event => update('lotSize', event.target.value)} placeholder="Filled from contract data"/></label>
        <label className="option-entry-field">Entry premium · editable<input type="number" min="0.01" step="any" required value={form.entry} onChange={event => update('entry', event.target.value)} placeholder={form.date === indiaDate() ? (form.action === 'Buy' ? 'Ask premium' : 'Bid premium') : 'Fetch from selected date & time'}/>{form.date === indiaDate() && currentOptionQuote && <LivePrice compact quote={currentOptionQuote}/>}<button type="button" className={`option-fetch-premium${isWeekend(form.date) ? ' market-closed' : ''}`} disabled={historyPriceLoading || !form.contractSymbol || !form.entryTime || isWeekend(form.date)} onClick={fetchHistoricalPremium}>{historyPriceLoading ? <><RefreshCw size={13} className="spin"/> Looking up candle…</> : isWeekend(form.date) ? <>Market closed · no candle</> : <><CalendarDays size={13}/> Fetch premium at {form.entryTime || 'entry time'} IST</>}</button></label>
        <div className="options-section-label"><span>04</span><div><b>Exit &amp; result</b><small>Leave pending until the position is closed.</small></div></div>
        <label>Result<select value={form.result} onChange={event => updateResult(event.target.value)}><option>Pending</option><option>TP Hit</option><option>SL Hit</option><option>Win</option><option>Loss</option><option>No Trade</option></select></label>
        <label>Exit premium · needed for P&amp;L<input type="number" min="0" step="any" value={form.exit} onChange={event => update('exit', event.target.value)} placeholder={form.result === 'TP Hit' ? 'Optional if TP premium is blank' : form.result === 'SL Hit' ? 'Optional if SL premium is blank' : 'Set when closing'}/><small className="options-field-hint">TP and SL can be saved blank and edited later. P&amp;L appears once an exit premium is available.</small></label>
        {editingId && form.result === 'Pending' && <>
          <label>Partial exit quantity · lot multiples<input type="number" min={Number(form.lotSize) || 1} step={Number(form.lotSize) || 1} value={form.partialExitQuantity} onChange={event => update('partialExitQuantity', event.target.value)} placeholder={`Up to ${form.remainingQuantity ?? draftQuantity} units remaining`}/></label>
          <label>Partial exit premium<input type="number" min="0.01" step="any" value={form.partialExitPrice} onChange={event => update('partialExitPrice', event.target.value)} placeholder="Actual premium received / paid"/></label>
          <label>Partial exit date<input type="date" value={form.partialExitDate} onChange={event => update('partialExitDate', event.target.value)}/></label>
          <label>Partial exit time · IST<TradingTimeField value={form.partialExitTime} onChange={value => update('partialExitTime', value)}/></label>
        </>}
        {form.result !== 'Pending' && <>
           <label>Exit date<TradingDateField value={form.exitDate} holidays={holidayDates} onChange={date => update('exitDate', date)}/><small className="options-field-hint">Select the NSE session when you closed this position.</small></label>
          <label>Exit time · IST<TradingTimeField value={form.exitTime} onChange={value => update('exitTime', value)} required={['TP Hit', 'SL Hit', 'Win', 'Loss'].includes(form.result)}/></label>
        </>}
        <label>Total charges<input type="number" min="0" step="any" value={form.charges} onChange={event => update('charges', event.target.value)} placeholder="Enter actual charges if known"/></label>
        <label className="options-charges-confirm"><input type="checkbox" checked={form.chargesSynced} onChange={event => update('chargesSynced', event.target.checked)}/> Actual charges are available and verified</label>
        <div className={`options-investment ${form.action === 'Sell' ? 'is-sell' : ''}`}>
          <span><small>Total quantity</small><b>{draftQuantity.toLocaleString('en-IN')}</b></span>
          <span><small>{form.action === 'Sell' ? 'Premium received · before charges' : 'Premium paid · before charges'}</small><b>{money(draftInvestment)}</b></span>
          <span className="options-margin-value"><small>{form.action === 'Sell' ? 'FYERS margin required' : 'Premium capital required'}</small><b>{form.action === 'Sell' ? (marginEstimate?.marginRequired != null ? money(marginEstimate.marginRequired) : form.marginRequired ? money(Number(form.marginRequired)) : 'Not estimated') : money(draftInvestment)}</b>{form.action === 'Sell' && <button type="button" className="options-margin-button" onClick={estimateMargin} disabled={marginLoading || !form.contractSymbol || !(draftQuantity > 0) || !(Number(form.entry) > 0)}>{marginLoading ? 'Checking…' : marginEstimate || form.marginRequired ? 'Refresh estimate' : 'Check margin'}</button>}</span>
          <span><small>Estimated P&amp;L</small><b className={pnlFor({ ...form, quantity: draftQuantity }) > 0 ? 'positive' : pnlFor({ ...form, quantity: draftQuantity }) < 0 ? 'negative' : ''}>{pnlFor({ ...form, quantity: draftQuantity }) === null ? '—' : money(pnlFor({ ...form, quantity: draftQuantity }))}</b></span>
          {form.action === 'Sell' && <small className="options-margin-note">Premium received is not margin. FYERS estimates carry-forward (MARGIN) requirement for this contract and quantity, considering your current account positions. {marginEstimate?.availableMargin !== null && marginEstimate?.availableMargin !== undefined ? `Available margin: ${money(marginEstimate.availableMargin)}.` : ''}</small>}
          {marginError && form.action === 'Sell' && <small className="options-margin-error" role="status">{marginError}</small>}
        </div>
      </div>
      <section className="option-chain-panel" aria-live="polite"><div className="option-chain-head"><div><b>FYERS option chain</b><small>{chain ? `${chain.contracts.length} contracts around the market · ${chain.selectedExpiry?.label || ''}` : 'Choose an underlying to load expiries, strikes, premiums, and lot data.'}</small></div><button type="button" className="icon-btn" disabled={!form.symbol || chainLoading} onClick={() => loadOptionChain(form.symbol, form.expiryTimestamp)} aria-label="Refresh option chain"><RefreshCw size={15} className={chainLoading ? 'spin' : ''}/></button></div>
        {chainLoading && <div className="option-chain-loading"><RefreshCw size={16} className="spin"/> Loading live option chain and lot size…</div>}
        {chainError && <p className="options-message error">{chainError} You can still enter the contract details manually.</p>}
        {chainNotice && <p className="option-chain-notice">{chainNotice}</p>}
        {currentContract && <div className="option-contract-details"><div className="option-contract-symbol"><small>Selected contract</small><b>{currentContract.symbol}</b><span>{currentContract.lotSize ? `FYERS lot size ${Number(currentContract.lotSize).toLocaleString('en-IN')}` : 'Lot size unavailable from contract master; enter it below.'}</span></div><div><small>Underlying LTP</small><b>{chain?.underlyingQuote ? money(chain.underlyingQuote) : '—'}</b></div><div><small>Option LTP</small><b>{money(currentOptionQuote?.price || currentContract.ltp)}</b></div><div><small>Bid · Ask</small><b>{money(currentContract.bid)} · {money(currentContract.ask)}</b></div><div><small>Open interest · Volume</small><b>{Number(currentContract.openInterest).toLocaleString('en-IN')} · {Number(currentContract.volume).toLocaleString('en-IN')}</b></div>{greekSummary(currentContract.greeks) && <div className="option-greeks"><small>Live Greeks snapshot</small><b>{greekSummary(currentContract.greeks)}</b></div>}</div>}
        {chainAsOf && <small className="option-chain-timestamp">Chain snapshot {new Date(chainAsOf).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })} IST · selected option LTP refreshes while this page is open.</small>}
      </section>
      {error && <p className="options-message error" role="alert">{error}</p>}{notice && <p className="options-message success" role="status">{notice}</p>}
      <div className="options-form-actions"><small>Strike fills from the selected contract. TP and SL are optional and only saved when enabled.</small><button className="btn primary" type="submit" disabled={saving || !form.symbol || !form.date || !(Number(form.entry) > 0) || !form.contractSymbol || !(Number(currentContract?.strike) > 0 || Number(form.strike) > 0) || !form.lotSize}>{saving ? 'Saving…' : <><Check size={16}/>{editingId ? 'Save changes' : 'Save option trade'}</>}</button></div>
    </form>
    {linkCandidates.length > 0 && <section className="panel options-link-candidates" aria-label="Available stock trade details">
      <div className="options-link-candidates-head"><div><span className="eyebrow">MATCHED STOCK DETAILS</span><h2>Complete trade details found</h2><p>Matching Win/Loss stock executions from the same symbol and date.</p></div><span>{linkCandidates.length} match{linkCandidates.length === 1 ? '' : 'es'}</span></div>
      <div className="options-link-candidate-list">
        {linkCandidates.map(candidate => {
          const option = entries.find(item => item._id === candidate.optionId);
          const stock = candidate.stock;
          return <article key={`${candidate.optionId}-${stock.itemId}`}>
            <div><b>{stock.stockName || stock.symbol}</b><small>{stock.symbol} · {displayDate(stock.date)} · {stock.direction}</small><small>Entry {stock.entryTime || 'Not available'} IST · Exit {stock.exitTime || 'Not available'} IST</small></div>
            <div><small>Entry / Exit</small><b>{stock.entry ? money(stock.entry) : 'Not available'} / {stock.exit ? money(stock.exit) : 'Not available'}</b></div>
            <div><small>Quantity</small><b>{stock.quantity ? stock.quantity.toLocaleString('en-IN') : 'Not available'}</b></div>
            <div><small>Target / stop loss</small><b>{stock.target ? money(stock.target) : 'Not available'} / {stock.stopLoss ? money(stock.stopLoss) : 'Not available'}</b></div>
            <div><small>Stock P&amp;L</small><b className={stock.pnl > 0 ? 'positive' : stock.pnl < 0 ? 'negative' : ''}>{Number.isFinite(stock.pnl) ? money(stock.pnl) : 'Not available'}</b></div>
            <button type="button" className="btn subtle" onClick={() => linkStockToOption(candidate.optionId, stock.itemId)} disabled={!option}>Link details</button>
          </article>;
        })}
      </div>
    </section>}
    <section className="options-records"><div className="options-records-heading"><div><span className="eyebrow">YOUR OPTIONS JOURNAL</span><h2>Recorded option trades</h2><p>{dateFiltered.length} shown · {entries.length} saved</p></div><button type="button" className="text-btn" onClick={loadEntries} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
      <div className="options-filters">
        <label><Search size={16}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search symbol or strike"/></label>
        <select value={resultFilter} onChange={event => setResultFilter(event.target.value)} aria-label="Filter option results">{['All', 'Pending', 'TP Hit', 'SL Hit', 'Win', 'Loss', 'No Trade'].map(value => <option key={value}>{value}</option>)}</select>
        <label className="options-range-filter"><span>From</span><input type="date" value={historyFrom} max={historyTo || undefined} onChange={event => { setHistoryFrom(event.target.value); setAllDates(true); }}/></label>
        <label className="options-range-filter"><span>To</span><input type="date" value={historyTo} min={historyFrom || undefined} onChange={event => { setHistoryTo(event.target.value); setAllDates(true); }}/></label>
        <button type="button" className={`options-all-dates ${allDates ? 'active' : ''}`} onClick={() => { setHistoryFrom(''); setHistoryTo(''); setAllDates(true); }}>{allDates && !historyFrom && !historyTo ? 'All dates' : 'Clear dates'}</button>
      </div>
      {!loading && sessionCards.length > 0 && <div className="options-session-cards" aria-label="Trading sessions">{sessionCards.map(session => <button type="button" key={session.date} className={`options-session-card ${!allDates && historyDate === session.date ? 'selected' : ''}`} onClick={() => openSession(session.date)}><span className="options-session-card-date"><CalendarDays size={16}/>{displayDate(session.date)}</span><span className="options-session-card-count">{session.count} {session.count === 1 ? 'trade' : 'trades'} · {session.quantity.toLocaleString('en-IN')} qty</span><span className="options-session-card-stats"><span className="positive">{session.wins} wins</span><span className="negative">{session.losses} losses</span><span className="neutral">{session.noTrade} no trade</span><b className={session.pnl > 0 ? 'positive' : session.pnl < 0 ? 'negative' : ''}>{!session.hasExecutedResults ? 'No exits yet' : session.hasCompleteCharges ? money(session.pnl) : 'Charges not synced'}</b></span><span className="options-session-financials"><span>Buy premium paid <b>{money(session.buyPremium)}</b></span><span>Sell premium received <b>{money(session.sellPremium)}</b></span><span>Total investment / margin <b>{session.returnOnCapital === null ? 'Not fully estimated' : money(session.capitalBasis)}</b></span><span>Return on capital <b className={session.returnOnCapital > 0 ? 'positive' : session.returnOnCapital < 0 ? 'negative' : ''}>{session.returnOnCapital === null ? '—' : `${session.returnOnCapital.toFixed(2)}%`}</b></span></span></button>)}</div>}
      {loading ? <div className="panel options-empty"><RefreshCw className="spin" size={19}/> Loading options…</div> : dateFiltered.length ? <div className="options-day-groups" id="options-selected-session">{dayGroups.map(([date, dayEntries]) => {
        const dayChargeRows = dayEntries.filter(item => ['TP Hit','SL Hit','Win','Loss'].includes(item.result) || (item.exitFills || []).length > 0);
        const dayChargesKnown = dayChargeRows.every(item => item.chargesSynced === true);
        const dayPnl = dayEntries.reduce((sum, item) => sum + (pnlFor(item) || 0), 0);
        const dayQuantity = dayEntries.reduce((sum, item) => sum + (Number(item.quantity) || quantityFor(item)), 0);
        return <section className="options-day-group" key={date}>
          <header className="options-day-heading"><div><span className="eyebrow">TRADING SESSION</span><h3>{displayDate(date)}</h3></div><div className="options-day-summary"><span>{dayEntries.length} {dayEntries.length === 1 ? 'trade' : 'trades'}</span><span>{dayQuantity.toLocaleString('en-IN')} quantity</span><b className={dayPnl > 0 ? 'positive' : dayPnl < 0 ? 'negative' : ''}>{dayChargesKnown ? `Net realized ${money(dayPnl)}` : 'Charges not synced'}</b></div></header>
          <div className="options-status-groups">{['Pending', 'Executed'].map(status => { const statusEntries = dayEntries.filter(item => status === 'Pending' ? item.result === 'Pending' : item.result !== 'Pending'); return statusEntries.length > 0 && <section className={`options-status-group ${status === 'Pending' ? 'is-pending' : 'is-executed'}`} key={status}><header><h4>{status}</h4><span>{statusEntries.length}</span></header><div className="options-record-list">{statusEntries.map(item => {
            const pnl = pnlFor(item);
            const quantity = Number(item.quantity) || quantityFor(item);
            const KindIcon = pnl > 0 ? ArrowUpRight : pnl < 0 ? ArrowDownRight : CalendarDays;
            return <article className="panel options-record" key={item._id}>
              <div className="options-record-top"><div className="options-contract-icon">{item.optionType}</div><div className="options-contract-name"><h3>{item.symbol} <span>{item.strike} {item.optionType}</span></h3><p>{item.contractSymbol || item.stockName || 'Option contract'} · {item.action} · Entry {displayDate(item.date)}{item.entryTime ? ` ${item.entryTime} IST` : ''}{item.exitDate ? ` · Exit ${displayDate(item.exitDate)}${item.exitTime ? ` ${item.exitTime} IST` : ''}` : ''} · {item.expiry ? `Exp ${displayDate(item.expiry)}` : 'Expiry not set'}</p>{(item.targetHitDate || item.stopLossHitDate) && <small className="option-level-sub">{item.targetHitDate && `TP reached ${displayDate(item.targetHitDate)}${item.targetHitTime ? ` ${item.targetHitTime} IST` : ''}`}{item.targetHitDate && item.stopLossHitDate ? ' · ' : ''}{item.stopLossHitDate && `SL reached ${displayDate(item.stopLossHitDate)}${item.stopLossHitTime ? ` ${item.stopLossHitTime} IST` : ''}`}</small>}{item.result === 'Pending' && optionQuotes[item.contractSymbol] && <LivePrice compact quote={optionQuotes[item.contractSymbol]}/>}</div><span className={`options-action-badge ${item.action.toLowerCase()}`}>{item.action}</span><label className="options-result-control"><span className={`options-result-badge ${item.result.toLowerCase().replaceAll(' ', '-')}`}>{item.result}</span><select value={item.result} onChange={event => { const nextResult = event.target.value; event.target.value = item.result; markResult(item, nextResult); }} aria-label={`Update result for ${item.symbol}`}>{['Pending', 'TP Hit', 'SL Hit', 'Win', 'Loss', 'No Trade'].map(value => <option key={value}>{value}</option>)}</select></label><div className="options-record-actions"><button type="button" className="icon-btn" onClick={() => editEntry(item)} aria-label={`Edit ${item.symbol} option`}><Pencil size={15}/></button><button type="button" className="icon-btn danger" onClick={() => deleteEntry(item)} aria-label={`Delete ${item.symbol} option`}><Trash2 size={15}/></button></div></div>
               {(() => {
                 const mark = latestEodMark(item);
                 const liveMarkPnl = item.result === 'Pending' && optionQuotes[item.contractSymbol]?.price
                   ? ((item.action === 'Sell' ? Number(item.entry) - Number(optionQuotes[item.contractSymbol].price) : Number(optionQuotes[item.contractSymbol].price) - Number(item.entry)) * (Number(item.remainingQuantity ?? quantity) || quantity))
                   : null;
                 const mtm = liveMarkPnl ?? (item.result === 'Pending' ? mark?.markToMarket : null);
                 const returnValue = pnl ?? mtm;
                 const points = premiumPointsFor(item, item.averageExitPrice || item.exit || (item.result === 'Pending' ? optionQuotes[item.contractSymbol]?.price || mark?.premium : 0));
                 const gross = grossPnlFor(item);
                 const premiumReceived = item.action === 'Sell' ? investedFor(item) : null;
                 const entryCost = item.action === 'Buy' ? investedFor(item) : null;
                 const buybackCost = buybackCostFor(item);
                 const exitValue = item.action === 'Buy' && (item.exitFills || []).length
                   ? item.exitFills.reduce((sum, fill) => sum + Number(fill.price) * Number(fill.quantity), 0)
                   : item.action === 'Buy' && item.exit ? (Number(item.exit) * quantity) : null;
                 const premiumBasis = investedFor(item);
                 const premiumReturn = gross !== null && premiumBasis > 0 ? gross / premiumBasis * 100 : null;
                 const marginReturn = marginReturnFor(item);
                 const chargesSynced = item.chargesSynced === true;
                 return <><details className="options-financial-details" open><summary>Financial breakdown <span>{gross === null ? 'Gross P&L not available' : `Gross ${money(gross)}`} · {pnl === null ? 'Charges not synced' : `Net ${money(pnl)}`}</span></summary><div className="options-record-metrics">
                   <div><small>Entry premium</small><b>{money(item.entry)}</b></div>
                   <div><small>Average exit premium</small><b>{item.averageExitPrice ? money(item.averageExitPrice) : item.exit ? money(item.exit) : 'Not available'}</b></div>
                   <div><small>Lots · total quantity</small><b>{item.lots} · {quantity.toLocaleString('en-IN')}</b></div>
                   {(item.exitFills || []).length > 0 && <><div><small>Exited · remaining</small><b>{(quantity - Number(item.remainingQuantity || 0)).toLocaleString('en-IN')} · {Number(item.remainingQuantity || 0).toLocaleString('en-IN')}</b></div><div><small>Exit fills</small><b>{item.exitFills.length}</b></div></>}
                   <div><small>{item.action === 'Sell' ? 'Premium received' : 'Premium paid'}</small><b>{money(investedFor(item))}</b></div>
                   <div><small>Premium points</small><b>{points === null ? '—' : `${points > 0 ? '+' : ''}${points.toFixed(2)}`}</b></div>
                   <div><small>{item.result === 'Pending' ? 'Unrealized return' : 'Premium return'}</small><b className={returnValue > 0 ? 'positive' : returnValue < 0 ? 'negative' : ''}>{percentReturnFor(item, returnValue) === null ? '—' : `${percentReturnFor(item, returnValue).toFixed(2)}%`}</b></div>
                   {item.action === 'Sell' && <><div><small>Buyback cost</small><b>{buybackCost === null ? 'Not available' : money(buybackCost)}</b></div><div><small>Premium return</small><b>{premiumReturn === null ? '—' : `${premiumReturn.toFixed(2)}%`}</b></div></>}
                   {item.action === 'Buy' && <><div><small>Entry cost</small><b>{entryCost === null ? '—' : money(entryCost)}</b></div><div><small>Exit value</small><b>{exitValue === null ? 'Not available' : money(exitValue)}</b></div><div><small>Premium return</small><b>{premiumReturn === null ? '—' : `${premiumReturn.toFixed(2)}%`}</b></div></>}
                   <div><small>Gross realized P&amp;L</small><b className={gross > 0 ? 'positive' : gross < 0 ? 'negative' : ''}>{gross === null ? '—' : money(gross)}</b></div>
                   <div><small>Total charges</small><b>{chargesSynced ? money(Number(item.charges) || 0) : 'Charges not synced'}</b></div>
                   <div className="options-charge-breakdown"><small>Charge components</small><span>Brokerage: Not available · STT: Not available · Exchange: Not available · GST: Not available · SEBI: Not available · Stamp duty: Not available · Other: Not available</span><b>{chargesSynced ? 'Only the verified total charge is saved.' : 'Charges not synced'}</b></div>
                   <div><small>Net realized P&amp;L</small><b className={pnl > 0 ? 'positive' : pnl < 0 ? 'negative' : ''}>{pnl === null ? '—' : money(pnl)}</b></div>
                   <div><small>Return on margin</small><b>{marginReturn === null ? 'Not available' : `${marginReturn.toFixed(2)}%`}</b></div>
                   <div className="options-level-metric"><small>Option TP · SL</small><b>{item.target ? money(item.target) : '—'} · {item.stopLoss ? money(item.stopLoss) : '—'}</b><small className="option-level-sub">Underlying {item.underlyingTarget ? money(item.underlyingTarget) : '—'} · {item.underlyingStopLoss ? money(item.underlyingStopLoss) : '—'}</small></div>
                   <div className={pnl > 0 ? 'positive' : pnl < 0 ? 'negative' : ''}><small>Realized P&amp;L</small><b>{pnl === null ? '—' : <><KindIcon size={13}/>{money(pnl)}</>}</b></div>
                   {item.result === 'Pending' && <div className={mtm > 0 ? 'positive' : mtm < 0 ? 'negative' : ''}><small>Unrealized · {mark ? `EOD ${displayDate(mark.date)}` : 'Live'}</small><b>{mtm === null ? '—' : money(mtm)}</b></div>}
                   <div className="options-capital-metric"><span><small>{item.action === 'Sell' ? 'FYERS margin required' : 'Premium capital required'}</small><b>{item.action === 'Sell' ? (Number(item.marginRequired) > 0 ? money(Number(item.marginRequired)) : 'Not estimated') : money(investedFor(item))}</b></span>{item.action === 'Sell' && Number(item.availableMargin) > 0 && <span><small>Available margin at estimate</small><b>{money(Number(item.availableMargin))}</b></span>}<span><small>Capital blocked</small><b>{item.action === 'Sell' ? Number(item.marginRequired) > 0 ? money(Number(item.marginRequired)) : 'Not available' : money(investedFor(item))}</b></span><span><small>Margin released</small><b>Not available from broker data</b></span><small className="options-capital-note">Margin is capital blocked, never an expense. It remains separate from premium received.</small></div>
                   <div className="option-greeks"><small>Entry Greeks snapshot</small><b>{greekSummary(item.entryGreeks) || 'Not available'}</b><span>Delta {item.entryGreeks?.delta ?? 'Not available'} · Gamma {item.entryGreeks?.gamma ?? 'Not available'} · Theta {item.entryGreeks?.theta ?? 'Not available'} · Vega {item.entryGreeks?.vega ?? 'Not available'} · IV {item.entryGreeks?.iv ?? 'Not available'}</span></div>
                 </div></details>{item.linkedStock && (() => { const stock = item.linkedStock; const stockCapital = Number(stock.notional) || Number(stock.entry) * Number(stock.quantity) || 0; const optionCapital = item.action === 'Sell' ? Number(item.marginRequired) : investedFor(item); const combinedCapital = stockCapital + (Number(optionCapital) || 0); const combinedNet = pnl !== null ? Number(stock.pnl || 0) + pnl : null; return <aside className="options-combined-card"><div><span className="eyebrow">LINKED STOCK + OPTIONS</span><b>{stock.stockName || stock.symbol} · {displayDate(stock.date)}</b><small>Stock {stock.direction || 'Not available'} · entry {stock.entry ? money(stock.entry) : 'Not available'} at {stock.entryTime || 'Not available'} · exit {stock.exit ? money(stock.exit) : 'Not available'} at {stock.exitTime || 'Not available'} · TP {stock.target ? money(stock.target) : 'Not available'} · SL {stock.stopLoss ? money(stock.stopLoss) : 'Not available'} · Qty {stock.quantity || 'Not available'}</small></div><div><small>Combined investment / margin</small><b>{combinedCapital > 0 ? money(combinedCapital) : 'Not available'}</b></div><div><small>Stock result</small><b className={stock.pnl > 0 ? 'positive' : stock.pnl < 0 ? 'negative' : ''}>{money(stock.pnl || 0)}</b></div><div><small>Combined net P&amp;L</small><b className={combinedNet > 0 ? 'positive' : combinedNet < 0 ? 'negative' : ''}>{combinedNet === null ? 'Charges not synced' : money(combinedNet)}</b></div><div><small>Combined return</small><b>{combinedNet === null || !combinedCapital ? 'Not available' : `${(combinedNet / combinedCapital * 100).toFixed(2)}%`}</b></div></aside>; })()}</>;
               })()}
              {trackingWarnings[item._id] && <p className="options-tracking-warning" role="status">{trackingWarnings[item._id]}</p>}
            </article>;
          })}</div></section>; })}</div>
        </section>;
      })}</div> : <div className="panel options-empty"><Activity size={23}/><b>{search || resultFilter !== 'All' ? 'No matching option records' : allDates ? dateRangeEntries.length ? 'No option trades in this date range' : 'No option trades recorded yet' : `No option trades for ${displayDate(historyDate)}`}</b><span>{sessionCards.length && !allDates ? 'Choose a trading-session card above to open its trades.' : 'Use the form above to record a CE or PE trade. Use the date range or session cards to review earlier sessions.'}</span></div>}
    </section>
    {activeSummary && <div className="options-summary-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setSelectedSummary(''); }}><section className="options-summary-dialog" role="dialog" aria-modal="true" aria-labelledby="options-summary-title"><header><div><span className="eyebrow">OPTIONS OVERVIEW</span><h2 id="options-summary-title">{activeSummary.label}</h2><p>{activeSummary.detail}</p></div><button type="button" className="icon-btn" onClick={() => setSelectedSummary('')} aria-label="Close details"><X size={18}/></button></header><div className="options-summary-total"><span>{activeSummary.rows.length} {activeSummary.rows.length === 1 ? 'record' : 'records'}</span><b>{activeSummary.value}</b></div>{activeSummary.rows.length ? <div className="options-summary-rows">{activeSummary.rows.map(item => { const amount = item.summaryValue ?? investedFor(item); const amountLabel = activeSummary.id === 'pnl' ? 'Realized P&L' : item.summaryValue !== undefined ? 'Unrealized P&L' : item.action === 'Sell' ? 'Premium received' : 'Premium paid'; return <article key={item._id}><div><b>{item.symbol} {item.strike} {item.optionType}</b><small>{displayDate(item.date)} · {item.action} · {item.result}</small><small>{item.contractSymbol || 'Option contract'} · {item.lots} lot · {(Number(item.quantity) || quantityFor(item)).toLocaleString('en-IN')} qty{item.summaryBasis ? ` · ${item.summaryBasis}` : ''}</small></div><div><small>{amountLabel}</small><b className={item.summaryValue > 0 || (activeSummary.id === 'pnl' && pnlFor(item) > 0) ? 'positive' : item.summaryValue < 0 || (activeSummary.id === 'pnl' && pnlFor(item) < 0) ? 'negative' : ''}>{money(activeSummary.id === 'pnl' ? pnlFor(item) : amount)}</b></div></article>; })}</div> : <div className="options-summary-empty">No matching option records yet.</div>}<footer>Buy premium paid and Sell premium received are separate cash flows. They are not the FYERS margin estimate; the estimate appears separately in the trade form.</footer></section></div>}
  </div>;
}
