import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, Plus, Pencil, Trash2, X, RefreshCw, Share2, Download, TrendingUp, ChevronDown, ChevronUp, Target, Activity, Wifi, WifiOff } from 'lucide-react';
import { api } from '../../services/api.js';
import Modal from '../../components/Modal.jsx';
import { indiaDate } from '../../utils/trading.js';
import { isNseHoliday } from '../../utils/nseMarketCalendar.js';
import { calculateSheetAverageExitPrice, calculateSheetRealizedPnl } from '../../utils/calendarPerformance.js';
import StockAutocomplete from '../../components/StockAutocomplete.jsx';
import InvestmentQuantityInput from '../../components/InvestmentQuantityInput.jsx';
import { wholeSharesForBudget } from '../../utils/investment.js';
import useLiveQuotes, { refreshQuoteGroupsNow } from '../../hooks/useLiveQuotes.js';
import { fetchFyersQuote } from '../../services/fyers.js';
import { saveAndOpenExport, shareProtectedExport } from '../../utils/protectedShare.js';
import './sheets.css';

const emptyForm = (date = indiaDate()) => ({ symbol: '', date, entry: '', dayHigh: '', dayLow: '', dayClose: '', dayInstrument: '', dayContractSymbol: '', tp: '', sl: '', quantity: '', quantityMode: 'investment', investmentAmount: '100000', result: 'Pending', exitPrice: '', exitQuantity: '', exitPercent: '100', exitDate: indiaDate() });
const displayDate = value => new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
}).format(new Date(`${value}T12:00:00+05:30`));
const dateInIndia = value => value ? new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date(value)) : '';
const xmlEscape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
const sheetPnl = calculateSheetRealizedPnl;
const sheetAverageExit = calculateSheetAverageExitPrice;
const targetFromDailyRange = (entry, high, low) => {
  const base = Number(entry), dayHigh = Number(high), dayLow = Number(low);
  return base > 0 && dayHigh >= dayLow && dayLow > 0 ? Number((base + (dayHigh - dayLow) / 2).toFixed(2)) : '';
};
const sheetUnrealizedPnl = (entry, quote) => {
  if (entry.result !== 'Pending') return null;
  const ltp = Number(quote?.price);
  const entryPrice = Number(entry.entry);
  const quantity = entry.remainingQuantity !== null && entry.remainingQuantity !== undefined && Number.isFinite(Number(entry.remainingQuantity))
    ? Number(entry.remainingQuantity)
    : Number(entry.quantity);
  return Number.isFinite(ltp) && ltp > 0 && Number.isFinite(entryPrice) && entryPrice > 0
    && Number.isInteger(quantity) && quantity > 0
    ? (ltp - entryPrice) * quantity
    : null;
};
const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(value);
const addDays = (value, count) => {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
};
const weekStart = value => {
  const date = new Date(`${value}T00:00:00Z`);
  const weekday = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - weekday);
  return date.toISOString().slice(0, 10);
};
const isMarketOpenNow = () => {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  const minutes = Number(values.hour) * 60 + Number(values.minute);
  return !['Sat', 'Sun'].includes(values.weekday) && !isNseHoliday(`${values.year}-${values.month}-${values.day}`) && minutes >= 555 && minutes < 930;
};

export default function SheetsPage({ initialEditId = '', onInitialEditHandled = () => {} }) {
  const [entries, setEntries] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState('');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [multiAddEnabled, setMultiAddEnabled] = useState(false);
  const [multiQueue, setMultiQueue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState('');
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dailyPriceLoading, setDailyPriceLoading] = useState(false);
  const [dailyPriceMessage, setDailyPriceMessage] = useState('');
  const [futuresContracts, setFuturesContracts] = useState([]);
  const [futuresLoading, setFuturesLoading] = useState(false);
  const [selectedSheetDate, setSelectedSheetDate] = useState('');
  const [sheetStatusFilter, setSheetStatusFilter] = useState('All');
  const [expandedSheetIds, setExpandedSheetIds] = useState(() => new Set());
  const [showPerformanceDetails, setShowPerformanceDetails] = useState(false);
  const [pnlDetailsType, setPnlDetailsType] = useState('');
  const [rotatingStatIndex, setRotatingStatIndex] = useState(0);
  const [rotatingStatPaused, setRotatingStatPaused] = useState(false);
  const [performanceMetricIndex, setPerformanceMetricIndex] = useState(0);
  const [selectedRotatingStat, setSelectedRotatingStat] = useState(null);
  const [handledEditRequestId, setHandledEditRequestId] = useState('');
  const [fyersConnection, setFyersConnection] = useState({ loading: true, connected: false, message: '' });
  const [quotePoll, setQuotePoll] = useState({ state: 'idle', at: 0, message: '' });
  const [refreshingQuotes, setRefreshingQuotes] = useState(false);
  const [pollCountdown, setPollCountdown] = useState(10);
  const selectedSymbol = useRef('');
  const dailyPriceRequest = useRef(0);
  const entriesListRef = useRef(null);
  const autoResultIds = useRef(new Set());

  async function loadEntries() {
    setLoading(true);
    setError(''); setNotice('');
    try {
      const result = await api('/sheets');
      setEntries(result.entries || []);
    } catch (loadError) {
      setError(loadError.message || 'Could not load your sheets.');
    } finally {
      setLoading(false);
    }
  }

  async function refreshFyersData() {
    setRefreshingQuotes(true);
    try {
      const pending = entries.filter(entry => entry.result === 'Pending');
      const groups = {
        auto: pending.filter(entry => !entry.dayContractSymbol).map(entry => entry.symbol),
        futures: pending.filter(entry => entry.dayContractSymbol).map(entry => entry.dayContractSymbol)
      };
      const [quoteUpdated, status] = await Promise.all([
        refreshQuoteGroupsNow(groups),
        api('/fyers/status')
      ]);
      setFyersConnection({ ...status, loading: false });
      if (!status.connected) setNotice(status.message || 'FYERS is not connected. Connect it in Settings to load current prices.');
      else if (!pendingCount) setNotice('FYERS is connected. There are no pending Sheet positions to refresh.');
      else if (!quoteUpdated) setNotice('FYERS did not return a price for the pending Sheet positions. Try again shortly.');
      else if (!isMarketOpenNow()) setNotice(`Loaded the last completed NSE closing price for ${pendingCount} pending Sheet ${pendingCount === 1 ? 'position' : 'positions'}.`);
      else setNotice(`Refreshed FYERS prices for ${pendingCount} pending Sheet ${pendingCount === 1 ? 'position' : 'positions'}.`);
    } catch (refreshError) {
      setFyersConnection(current => ({ ...current, loading: false, connected: false, message: refreshError.message || 'FYERS refresh failed.' }));
      setNotice(refreshError.message || 'Could not refresh FYERS data.');
    } finally { setRefreshingQuotes(false); }
  }

  useEffect(() => { loadEntries(); }, []);
  useEffect(() => {
    let alive = true;
    const checkConnection = async () => {
      try {
        const status = await api('/fyers/status');
        if (alive) setFyersConnection({ ...status, loading: false });
      } catch (statusError) {
        if (alive) setFyersConnection({ loading: false, connected: false, message: statusError.message || 'Could not check the FYERS connection.' });
      }
    };
    const handlePoll = event => {
      const detail = event.detail || {};
      setQuotePoll({ state: detail.state || 'idle', at: detail.at || Date.now(), message: detail.message || '' });
    };
    checkConnection();
    const interval = window.setInterval(checkConnection, 60000);
    window.addEventListener('record:fyers-poll-status', handlePoll);
    return () => { alive = false; window.clearInterval(interval); window.removeEventListener('record:fyers-poll-status', handlePoll); };
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => {
      const elapsed = quotePoll.at ? Math.floor((Date.now() - quotePoll.at) / 1000) : 0;
      setPollCountdown(Math.max(0, 10 - (elapsed % 10)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [quotePoll.at]);
  useEffect(() => {
    if (!initialEditId || loading || handledEditRequestId === initialEditId) return;
    const entry = entries.find(item => item._id === initialEditId);
    if (entry) editEntry(entry);
    setHandledEditRequestId(initialEditId);
    onInitialEditHandled();
  }, [initialEditId, loading, entries, handledEditRequestId]);
  const pendingCount = useMemo(() => entries.filter(entry => entry.result === 'Pending').length, [entries]);
  const pendingEntries = entries.filter(entry => entry.result === 'Pending');
  const futuresQuoteContracts = pendingEntries.filter(entry => entry.dayContractSymbol).map(entry => entry.dayContractSymbol);
  const autoQuoteSymbols = pendingEntries.filter(entry => !entry.dayContractSymbol).map(entry => entry.symbol);
  const futuresQuotes = useLiveQuotes(futuresQuoteContracts, true, 'futures');
  const autoQuotes = useLiveQuotes(autoQuoteSymbols);
  const liveQuotes = useMemo(() => {
    const result = { ...autoQuotes };
    for (const entry of pendingEntries) {
      if (entry.dayContractSymbol && futuresQuotes[entry.dayContractSymbol]) result[String(entry.symbol || '').toUpperCase()] = futuresQuotes[entry.dayContractSymbol];
    }
    return result;
  }, [pendingEntries, futuresQuotes, autoQuotes]);
  const totalPnl = useMemo(() => entries.reduce((sum, entry) => sum + (sheetPnl(entry) ?? 0), 0), [entries]);
  const realizedRows = useMemo(() => entries.map(entry => ({ entry, value: sheetPnl(entry) })).filter(row => row.value !== null), [entries]);
  const realizedProfit = useMemo(() => realizedRows.reduce((sum, row) => sum + Math.max(0, row.value), 0), [realizedRows]);
  const realizedLoss = useMemo(() => realizedRows.reduce((sum, row) => sum + Math.max(0, -row.value), 0), [realizedRows]);
  const completedRows = useMemo(() => entries.filter(entry => entry.result !== 'Pending' && entry.result !== 'No Trade').map(entry => ({ entry, value: sheetPnl(entry) })).filter(row => row.value !== null), [entries]);
  const winRows = useMemo(() => completedRows.filter(row => row.value > 0), [completedRows]);
  const lossRows = useMemo(() => completedRows.filter(row => row.value < 0), [completedRows]);
  const completedOutcomeCount = winRows.length + lossRows.length;
  const sheetWinRate = completedOutcomeCount ? winRows.length / completedOutcomeCount * 100 : 0;
  const profitLossRatio = realizedLoss > 0 ? realizedProfit / realizedLoss : realizedProfit > 0 ? Infinity : null;
  const rotatingStats = [
    { key: 'stocks', title: 'Total stocks', value: entries.length.toLocaleString('en-IN'), subtitle: `${pendingCount} pending · ${entries.length - pendingCount} completed`, tone: 'blue', icon: FileSpreadsheet, rows: entries.map(entry => ({ entry, value: sheetPnl(entry) })) },
    { key: 'wins', title: 'Winning stocks', value: `${winRows.length} / ${entries.length}`, subtitle: 'Wins out of all saved stocks', tone: 'green', icon: TrendingUp, rows: winRows },
    { key: 'losses', title: 'Losing stocks', value: `${lossRows.length} / ${entries.length}`, subtitle: 'Losses out of all saved stocks', tone: 'red', icon: TrendingUp, rows: lossRows },
    { key: 'win-rate', title: 'Win rate', value: `${sheetWinRate.toFixed(1)}%`, subtitle: `${winRows.length} wins · ${lossRows.length} losses`, tone: 'purple', icon: Target, rows: [...winRows, ...lossRows] },
    { key: 'profit-loss', title: 'Profit / loss ratio', value: profitLossRatio === null ? '—' : Number.isFinite(profitLossRatio) ? `${profitLossRatio.toFixed(2)}×` : '∞', subtitle: <><span className="profit">Profit {money(realizedProfit)}</span><i> · </i><span className="loss">Loss {money(realizedLoss)}</span></>, tone: profitLossRatio !== null && profitLossRatio >= 1 ? 'green' : 'red', icon: Activity, rows: realizedRows }
  ];
  const activeRotatingStat = rotatingStats[rotatingStatIndex];
  const RotatingStatIcon = activeRotatingStat.icon;
  useEffect(() => {
    if (rotatingStatPaused) return undefined;
    const timer = window.setInterval(() => setRotatingStatIndex(index => (index + 1) % rotatingStats.length), 1500);
    return () => window.clearInterval(timer);
  }, [rotatingStatPaused, rotatingStats.length]);
  const unrealizedRows = useMemo(() => entries.filter(entry => entry.result === 'Pending').map(entry => ({
    entry,
    value: sheetUnrealizedPnl(entry, liveQuotes[String(entry.symbol || '').toUpperCase()])
  })), [entries, liveQuotes]);
  const unrealizedTotal = useMemo(() => unrealizedRows.reduce((sum, row) => sum + (row.value ?? 0), 0), [unrealizedRows]);
  const unrealizedProfit = useMemo(() => unrealizedRows.reduce((sum, row) => sum + Math.max(0, row.value || 0), 0), [unrealizedRows]);
  const unrealizedLoss = useMemo(() => unrealizedRows.reduce((sum, row) => sum + Math.max(0, -(row.value || 0)), 0), [unrealizedRows]);
  const unrealizedKnownCount = unrealizedRows.filter(row => row.value !== null).length;
  const unrealizedByDate = useMemo(() => {
    const groups = new Map();
    for (const row of unrealizedRows) {
      const group = groups.get(row.entry.date) || { date: row.entry.date, rows: [], total: 0, known: 0 };
      group.rows.push(row);
      if (row.value !== null) { group.total += row.value; group.known += 1; }
      groups.set(row.entry.date, group);
    }
    return [...groups.values()].sort((a, b) => b.date.localeCompare(a.date));
  }, [unrealizedRows]);
  const sheetSessions = useMemo(() => {
    const grouped = new Map();
    for (const entry of entries) {
      const session = grouped.get(entry.date) || { date: entry.date, count: 0, pending: 0, completed: 0, pnl: 0, invested: 0 };
      session.count += 1;
      if (entry.result === 'Pending') session.pending += 1; else session.completed += 1;
      session.pnl += sheetPnl(entry) ?? 0;
      session.invested += Number(entry.investmentAmount) > 0 ? Number(entry.investmentAmount) : (Number(entry.entry) || 0) * (Number(entry.quantity) || 0);
      grouped.set(entry.date, session);
    }
    return [...grouped.values()].sort((a, b) => b.date.localeCompare(a.date));
  }, [entries]);
  const allDatesInvested = useMemo(() => sheetSessions.reduce((sum, session) => sum + session.invested, 0), [sheetSessions]);
  const periodEntries = useMemo(() => entries.filter(entry => !selectedSheetDate || entry.date === selectedSheetDate), [entries, selectedSheetDate]);
  const periodInvested = useMemo(() => periodEntries.reduce((sum, entry) => sum + (Number(entry.investmentAmount) > 0 ? Number(entry.investmentAmount) : (Number(entry.entry) || 0) * (Number(entry.quantity) || 0)), 0), [periodEntries]);
  const periodRealized = useMemo(() => periodEntries.reduce((sum, entry) => sum + (sheetPnl(entry) ?? 0), 0), [periodEntries]);
  const periodUnrealized = useMemo(() => periodEntries.filter(entry => entry.result === 'Pending').reduce((sum, entry) => sum + (sheetUnrealizedPnl(entry, liveQuotes[String(entry.symbol || '').toUpperCase()]) ?? 0), 0), [periodEntries, liveQuotes]);
  const periodReturn = periodRealized + periodUnrealized;
  const periodRoi = periodInvested > 0 ? periodReturn / periodInvested * 100 : null;
  const performanceMetrics = [
    { label: 'Total return', value: money(periodReturn), tone: periodReturn > 0 ? 'profit' : periodReturn < 0 ? 'loss' : '', detail: `Realized ${money(periodRealized)} · Unrealized ${money(periodUnrealized)}` },
    { label: 'Total ROI', value: periodRoi === null ? '—' : `${periodRoi.toFixed(2)}%`, tone: periodRoi > 0 ? 'profit' : periodRoi < 0 ? 'loss' : '', detail: 'Return ÷ total investment' }
  ];
  const activePerformanceMetric = performanceMetrics[performanceMetricIndex];
  useEffect(() => {
    const timer = window.setInterval(() => setPerformanceMetricIndex(index => (index + 1) % 2), 3000);
    return () => window.clearInterval(timer);
  }, []);
  const periodCurrentCapital = periodInvested + periodReturn;
  const showAllSheetHistory = () => { const closeOpenAllHistory = showPerformanceDetails && !selectedSheetDate; setSelectedSheetDate(''); setSheetStatusFilter('All'); setShowPerformanceDetails(!closeOpenAllHistory); };
  const openSessionHistory = date => { setSelectedSheetDate(date); setSheetStatusFilter('All'); setShowPerformanceDetails(false); };
  const toggleSelectedHistory = () => setShowPerformanceDetails(current => !current);
  const visibleEntries = periodEntries.filter(entry => sheetStatusFilter === 'All'
    || (sheetStatusFilter === 'Pending' ? entry.result === 'Pending' : entry.result !== 'Pending'));
  const periodPendingCount = periodEntries.filter(entry => entry.result === 'Pending').length;
  const periodCompletedCount = periodEntries.length - periodPendingCount;
  const scrollToSheetEntries = status => {
    setSelectedSheetDate('');
    setShowPerformanceDetails(false);
    setSheetStatusFilter(status);
    window.requestAnimationFrame(() => entriesListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const previewPnl = sheetPnl({ ...form, entry: Number(form.entry), tp: Number(form.tp), sl: Number(form.sl), quantity: Number(form.quantity) });
  const exitRemainingPreview = Math.max(0, Number(form.quantity) - (editingId ? (entries.find(entry => entry._id === editingId)?.exitFills || []).reduce((sum, fill) => sum + Number(fill.quantity), 0) : 0));
  const exitQuantityPreview = form.result === 'Exit' && Number(form.exitPercent) > 0 ? Math.min(exitRemainingPreview, Math.max(1, Math.round(exitRemainingPreview * Number(form.exitPercent) / 100))) : 0;

  function updateForm(key, value) {
    setForm(current => key === 'entry'
      ? { ...current, entry: value, dayClose: value, tp: targetFromDailyRange(value, current.dayHigh, current.dayLow) || current.tp }
      : { ...current, [key]: value });
  }

  async function fetchAvailableFutures(symbol) {
    if (!symbol) return [];
    setFuturesLoading(true);
    try {
      const result = await api(`/fyers/futures-contracts?symbol=${encodeURIComponent(symbol)}`);
      const contracts = Array.isArray(result.contracts) ? result.contracts : [];
      setFuturesContracts(contracts);
      if (!contracts.length) setDailyPriceMessage(`FYERS has no active futures contract for ${symbol}. Sheets uses futures only; enter the prices manually.`);
      return contracts;
    } catch (lookupError) {
      setFuturesContracts([]);
      setDailyPriceMessage(lookupError.message || 'Could not load futures contracts. Enter prices manually.');
      return [];
    } finally { setFuturesLoading(false); }
  }

  async function fetchDailyPrices(symbol, date, contractSymbol = '') {
    if (!symbol || !date) return;
    const requestId = ++dailyPriceRequest.current;
    setDailyPriceLoading(true);
    setDailyPriceMessage('Loading that session’s daily prices…');
    try {
      const query = new URLSearchParams({ symbol, date });
      if (contractSymbol) query.set('contractSymbol', contractSymbol);
      const data = await api(`/fyers/daily-candle?${query}`);
      if (requestId !== dailyPriceRequest.current) return;
      const high = Number(data.high), low = Number(data.low), close = Number(data.close);
      if (!(high > 0 && low > 0 && close > 0 && high >= low)) throw new Error('FYERS returned invalid OHLC values; nothing was filled.');
      setForm(current => current.symbol.toUpperCase() === symbol.toUpperCase() && current.date === date
        ? { ...current, dayHigh: String(high), dayLow: String(low), dayClose: String(close), entry: String(close), tp: String(targetFromDailyRange(close, high, low)), sl: String(low) }
        : current);
      setForm(current => current.symbol.toUpperCase() === symbol.toUpperCase() && current.date === date
        ? { ...current, dayInstrument: 'Futures', dayContractSymbol: data.contractSymbol || contractSymbol }
        : current);
      setDailyPriceMessage(`Loaded ${date} OHLC from ${data.contractSymbol}. Entry = close ${close}; TP = close + (high − low) ÷ 2 = ${targetFromDailyRange(close, high, low)}; SL = daily low ${low}. You can edit either level.`);
    } catch (lookupError) {
      if (requestId === dailyPriceRequest.current) setDailyPriceMessage(lookupError.message || 'Could not load daily prices. Enter values manually.');
    } finally {
      if (requestId === dailyPriceRequest.current) setDailyPriceLoading(false);
    }
  }

  async function fetchSheetPositionQuote(entry) {
    if (!entry.dayContractSymbol) return fetchFyersQuote(entry.symbol);
    const query = new URLSearchParams({ symbols: entry.dayContractSymbol, instrument: 'futures' });
    if (!isMarketOpenNow()) query.set('basis', 'close');
    const result = await api(`/fyers/quotes?${query}`);
    const quote = result.quotes?.[entry.dayContractSymbol];
    if (!(Number(quote?.price) > 0)) throw new Error(`FYERS did not return a price for ${entry.dayContractSymbol}. The position is unchanged.`);
    return quote;
  }

  async function loadQueuedPrices(id, symbol, date, contractSymbol = '') {
    setMultiQueue(current => current.map(item => item.id === id ? { ...item, loading: true, error: '' } : item));
    try {
      let selectedContract = contractSymbol;
      let contracts = [];
      if (!selectedContract) {
        const result = await api(`/fyers/futures-contracts?symbol=${encodeURIComponent(symbol)}`);
        contracts = Array.isArray(result.contracts) ? result.contracts : [];
        selectedContract = contracts[0]?.symbol || '';
      }
      if (!selectedContract) throw new Error(`No futures contract is available for ${symbol}. Remove it or add it individually with manual prices.`);
      const query = new URLSearchParams({ symbol, date, contractSymbol: selectedContract });
      const candle = await api(`/fyers/daily-candle?${query}`);
      const high = Number(candle.high), low = Number(candle.low), close = Number(candle.close);
      if (!(high > 0 && low > 0 && close > 0 && high >= low)) throw new Error(`No valid futures prices were returned for ${symbol}.`);
      setMultiQueue(current => current.map(item => item.id === id ? {
        ...item, loading: false, error: '', contracts: contracts.length ? contracts : item.contracts,
        contractSymbol: candle.contractSymbol || selectedContract, dayInstrument: 'Futures',
        dayHigh: String(high), dayLow: String(low), dayClose: String(close), entry: String(close),
        tp: String(targetFromDailyRange(close, high, low)), sl: String(low),
        quantity: String(wholeSharesForBudget(item.investmentAmount, close) || '')
      } : item));
    } catch (loadError) {
      setMultiQueue(current => current.map(item => item.id === id ? { ...item, loading: false, error: loadError.message || 'Could not load futures prices.' } : item));
    }
  }

  async function queueMultiStock(stock) {
    const symbol = String(stock.symbol || '').trim().toUpperCase();
    if (!symbol || multiQueue.some(item => item.symbol === symbol)) return;
    const id = `${symbol}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const queued = { id, symbol, name: stock.name || stock.stockName || symbol, loading: true, error: '', contracts: [], contractSymbol: '', dayInstrument: 'Futures', dayHigh: '', dayLow: '', dayClose: '', entry: '', tp: '', sl: '', quantity: '', investmentAmount: form.investmentAmount || '100000' };
    setMultiQueue(current => [...current, queued]);
    setForm(current => ({ ...current, symbol: '' }));
    selectedSymbol.current = '';
    await loadQueuedPrices(id, symbol, form.date);
  }

  function updateQueuedStock(id, key, value) {
    setMultiQueue(current => current.map(item => {
      if (item.id !== id) return item;
      const next = { ...item, [key]: value };
      const close = Number(next.entry);
      if (key === 'entry') {
        next.dayClose = value;
        next.tp = String(targetFromDailyRange(value, next.dayHigh, next.dayLow) || next.tp);
        next.quantity = String(wholeSharesForBudget(next.investmentAmount, close) || '');
      }
      if (key === 'dayHigh' || key === 'dayLow') {
        next.tp = String(targetFromDailyRange(close, next.dayHigh, next.dayLow) || next.tp);
        if (Number(next.dayLow) > 0) next.sl = String(next.dayLow);
      }
      if (key === 'investmentAmount') next.quantity = String(wholeSharesForBudget(value, close) || '');
      return next;
    }));
  }

  async function saveMultiQueue(event) {
    event.preventDefault();
    if (saving) return;
    if (!multiQueue.length) { setError('Search for and select at least one stock to add.'); return; }
    if (multiQueue.some(item => item.loading || item.error || !(Number(item.entry) > 0 && Number(item.tp) > 0 && Number(item.sl) > 0 && Number(item.quantity) > 0 && Number(item.investmentAmount) > 0))) {
      setError('Wait for each stock’s futures prices to load and check its entry, target, stop loss, and investment amount.');
      return;
    }
    setSaving(true); setError(''); setNotice('');
    const added = [];
    const failedIds = new Set();
    for (const item of multiQueue) {
      try {
        const payload = {
          symbol: item.symbol, date: form.date, entry: Number(item.entry), dayHigh: Number(item.dayHigh), dayLow: Number(item.dayLow),
          dayClose: Number(item.dayClose || item.entry), dayInstrument: item.dayInstrument || 'Futures', dayContractSymbol: item.contractSymbol,
          tp: Number(item.tp), sl: Number(item.sl), quantity: Number(item.quantity), quantityMode: 'investment',
          investmentAmount: Number(item.investmentAmount), result: 'Pending', exitPrice: null, enforceTightLevels: false
        };
        const result = await api('/sheets', { method: 'POST', body: JSON.stringify(payload) });
        added.push(result.entry);
      } catch (saveError) {
        failedIds.add(item.id);
        setError(saveError.message || `Could not add ${item.symbol}.`);
      }
    }
    if (added.length) {
      setEntries(current => [...added, ...current].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)));
      setMultiQueue(current => current.filter(item => failedIds.has(item.id)));
      setNotice(`${added.length} ${added.length === 1 ? 'stock' : 'stocks'} added for ${displayDate(form.date)}${failedIds.size ? `; ${failedIds.size} still need attention` : '.'}`);
    }
    setSaving(false);
  }

  async function saveEntry(event) {
    event.preventDefault();
    if (saving) return;
    if (multiAddEnabled && !editingId) return saveMultiQueue(event);
    if (!Number.isInteger(Number(form.quantity)) || Number(form.quantity) < 1 || (form.quantityMode === 'investment' && !(Number(form.investmentAmount) > 0 && Number(form.entry) > 0))) {
      setError('Enter a budget and entry price that can buy at least one whole share.');
      return;
    }
    const editingEntry = editingId ? entries.find(entry => entry._id === editingId) : null;
    const exitedBefore = Array.isArray(editingEntry?.exitFills)
      ? editingEntry.exitFills.reduce((sum, fill) => sum + Number(fill.quantity), 0)
      : 0;
    const remainingQuantity = Math.max(0, Number(form.quantity) - exitedBefore);
    const exitPercent = Number(form.exitPercent);
    const exitQuantity = form.result === 'Exit' && Number.isFinite(exitPercent) && exitPercent > 0
      ? Math.min(remainingQuantity, Math.max(1, Math.round(remainingQuantity * exitPercent / 100)))
      : null;
    if (form.result === 'Exit' && (!(exitPercent > 0 && exitPercent <= 100) || !Number.isInteger(exitQuantity) || exitQuantity < 1 || exitQuantity > remainingQuantity)) {
      setError(`Choose an exit percentage from 0.1% to 100% of the ${remainingQuantity} remaining shares.`);
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    const payload = {
      ...form,
      symbol: form.symbol.trim().toUpperCase(),
      entry: Number(form.entry),
      dayHigh: form.dayHigh ? Number(form.dayHigh) : null,
      dayLow: form.dayLow ? Number(form.dayLow) : null,
      dayClose: form.dayClose ? Number(form.dayClose) : null,
      dayInstrument: form.dayInstrument || null,
      dayContractSymbol: form.dayContractSymbol || '',
      tp: Number(form.tp),
      sl: Number(form.sl),
      quantity: Number(form.quantity),
      investmentAmount: form.quantityMode === 'investment' ? Number(form.investmentAmount) : null,
      exitPrice: form.result === 'Exit' ? Number(form.exitPrice) : null,
      enforceTightLevels: false,
      exitFill: form.result === 'Exit' ? { quantity: exitQuantity, price: Number(form.exitPrice), date: form.exitDate || indiaDate() } : null
    };
    try {
      const result = await api(editingId ? `/sheets/${editingId}` : '/sheets', {
        method: editingId ? 'PUT' : 'POST', body: JSON.stringify(payload)
      });
      setEntries(current => editingId
        ? current.map(entry => entry._id === editingId ? { ...entry, ...result.entry } : entry).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
        : [result.entry, ...current].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)));
      setForm(multiAddEnabled && !editingId ? emptyForm(form.date) : emptyForm());
      setEditingId('');
      if (!multiAddEnabled || editingId) setIsFormOpen(false);
      setDailyPriceMessage('');
      setNotice(editingId && form.result === 'Exit' ? `Exit recorded: ${exitQuantity} shares (${exitPercent.toFixed(1)}% of the remaining position).` : editingId ? 'Sheet entry updated.' : multiAddEnabled ? 'Stock added. Enter another stock for the same date.' : 'Stock added to Sheets.');
    } catch (saveError) {
      setError(saveError.message || 'Could not save this stock.');
    } finally {
      setSaving(false);
    }
  }

  function editEntry(entry) {
    selectedSymbol.current = entry.symbol;
    setEditingId(entry._id);
    setIsFormOpen(true);
    const exited = Array.isArray(entry.exitFills) ? entry.exitFills.reduce((sum, fill) => sum + Number(fill.quantity), 0) : 0;
    setForm({ symbol: entry.symbol, date: entry.date, entry: entry.entry ? String(entry.entry) : '', dayHigh: entry.dayHigh ? String(entry.dayHigh) : '', dayLow: entry.dayLow ? String(entry.dayLow) : '', dayClose: entry.dayClose ? String(entry.dayClose) : '', dayInstrument: entry.dayInstrument || '', dayContractSymbol: entry.dayContractSymbol || '', tp: String(entry.tp), sl: String(entry.sl), quantity: entry.quantity ? String(entry.quantity) : '', quantityMode: entry.investmentAmount ? 'investment' : 'quantity', investmentAmount: entry.investmentAmount ? String(entry.investmentAmount) : '', result: entry.result || 'Pending', exitPrice: sheetAverageExit(entry) ? String(sheetAverageExit(entry)) : '', exitQuantity: exited > 0 ? '' : String(Math.max(0, Number(entry.quantity) - exited)), exitPercent: '100', exitDate: entry.exitDate || indiaDate() });
    fetchAvailableFutures(entry.symbol);
    setDailyPriceMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function deleteEntry(entry) {
    if (!window.confirm(`Delete ${entry.symbol} from Sheets?`)) return;
    setError('');
    try {
      await api(`/sheets/${entry._id}`, { method: 'DELETE' });
      setEntries(current => current.filter(value => value._id !== entry._id));
      if (editingId === entry._id) { setEditingId(''); setForm(emptyForm()); }
      setNotice(`${entry.symbol} removed from Sheets.`);
    } catch (deleteError) {
      setError(deleteError.message || 'Could not delete this stock.');
    }
  }

  const updateResult = useCallback(async (entry, result, automatic = false) => {
    if (result === entry.result) return false;
    if (!automatic && !window.confirm(`Change ${entry.symbol} from ${entry.result} to ${result}?`)) return false;
    if (result === 'Exit') {
      setUpdatingId(entry._id);
      setError(''); setNotice('');
      try {
        const quote = await fetchSheetPositionQuote(entry);
        if (!(Number(quote?.price) > 0)) throw new Error(`Could not fetch a current price for ${entry.symbol}. The position is unchanged.`);
        const exited = Array.isArray(entry.exitFills) ? entry.exitFills.reduce((sum, fill) => sum + Number(fill.quantity), 0) : 0;
        const remaining = Math.max(0, Number(entry.quantity) - exited);
        if (!remaining) throw new Error('There are no shares left to exit.');
        editEntry(entry);
        setForm(current => ({ ...current, result: 'Exit', exitPrice: String(quote.price), exitQuantity: String(remaining), exitPercent: '100', exitDate: indiaDate() }));
        setNotice(`Current price ${money(quote.price)} loaded. Choose the percentage to exit, review the share count, then save.`);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (exitError) { setError(exitError.message || 'Could not prepare this exit.'); }
      finally { setUpdatingId(''); }
      return;
    }
    setUpdatingId(entry._id);
    setError(''); setNotice('');
    try {
      const saved = await api(`/sheets/${entry._id}`, {
        method: 'PUT',
        body: JSON.stringify({
          symbol: entry.symbol,
          date: entry.date,
          entry: Number(entry.entry),
          dayHigh: entry.dayHigh ?? null,
          dayLow: entry.dayLow ?? null,
          dayClose: entry.dayClose ?? null,
          dayInstrument: entry.dayInstrument || null,
          dayContractSymbol: entry.dayContractSymbol || '',
          tp: Number(entry.tp),
          sl: Number(entry.sl),
          quantity: Number(entry.quantity),
          investmentAmount: entry.investmentAmount ?? null,
          result,
          ...(automatic ? { automatic: true } : {}),
          exitPrice: null,
          exitFill: null
        })
      });
      setEntries(current => current.map(value => value._id === entry._id ? { ...value, ...saved.entry } : value));
      if (automatic && saved.entry?.result === result) {
        const notification = {
          id: `sheet-${entry._id}-${result}`,
          type: 'trade',
          title: `${entry.symbol} · ${result}`,
          body: `The selected FYERS futures contract ${entry.dayContractSymbol || entry.symbol} reached its ${result === 'TP Hit' ? 'target' : 'stop loss'} at ${money(result === 'TP Hit' ? entry.tp : entry.sl)}.`,
          createdAt: new Date().toISOString(),
          read: false
        };
        window.dispatchEvent(new CustomEvent('record:trade-result-notification', { detail: notification }));
      }
      return saved.entry?.result === result;
    } catch (updateError) {
      setError(updateError.message || 'Could not update the result.');
      return false;
    } finally {
      setUpdatingId('');
    }
  }, []);

  useEffect(() => {
    if (!isMarketOpenNow()) return;
    for (const entry of pendingEntries) {
      if (!entry.dayContractSymbol || autoResultIds.current.has(entry._id)) continue;
      const quote = futuresQuotes[entry.dayContractSymbol];
      const contract = String(quote?.contractSymbol || '').toUpperCase();
      const price = Number(quote?.price);
      const fresh = Number(quote?.receivedAt) > 0 && Date.now() - Number(quote.receivedAt) <= 25000;
      if (!fresh || contract !== String(entry.dayContractSymbol).toUpperCase() || !(price > 0)) continue;
      const result = Number(entry.tp) > 0 && price >= Number(entry.tp)
        ? 'TP Hit'
        : Number(entry.sl) > 0 && price <= Number(entry.sl)
          ? 'SL Hit'
          : '';
      if (!result) continue;
      autoResultIds.current.add(entry._id);
      updateResult(entry, result, true).then(saved => {
        if (!saved) autoResultIds.current.delete(entry._id);
      });
    }
    for (const id of [...autoResultIds.current]) {
      if (!pendingEntries.some(entry => entry._id === id)) autoResultIds.current.delete(id);
    }
  }, [pendingEntries, futuresQuotes, updateResult]);

  function createExcelFile() {
    const headers = ['Date', 'Stock name', 'Entry', 'Exit', 'Difference (Points)', 'Quantity', 'Result', 'P&L (₹)'];
    const borders = '<Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#667085"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#667085"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#667085"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#667085"/></Borders>';
    const styles = '<Styles><Style ss:ID="Default" ss:Name="Normal"><Alignment ss:Vertical="Center"/><Font ss:FontName="Arial" ss:Size="10"/><Interior ss:Color="#FFFFFF" ss:Pattern="Solid"/>' + borders + '</Style><Style ss:ID="Header"><Alignment ss:Vertical="Center"/><Font ss:FontName="Arial" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#D9273E" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#8E1428"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#8E1428"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#8E1428"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#8E1428"/></Borders></Style></Styles>';
    const columns = '<Column ss:Width="92"/><Column ss:Width="145"/><Column ss:Width="90"/><Column ss:Width="90"/><Column ss:Width="125"/><Column ss:Width="85"/><Column ss:Width="90"/><Column ss:Width="105"/>';
    const row = (values, style = 'Default', height = 21) => '<Row ss:StyleID="' + style + '" ss:Height="' + height + '">' + values.map(value => '<Cell><Data ss:Type="' + (typeof value === 'number' && Number.isFinite(value) ? 'Number' : 'String') + '">' + xmlEscape(value) + '</Data></Cell>').join('') + '</Row>';
    const rows = [row(headers, 'Header', 27), '<Row ss:Height="10"/>', '<Row ss:Height="10"/>', ...entries.map(entry => {
      const pnl = sheetPnl(entry);
      const result = entry.result === 'TP Hit' || entry.result === 'Win' ? 'TP'
        : entry.result === 'SL Hit' || entry.result === 'Loss' ? 'SL'
          : entry.result || 'Pending';
      const exit = sheetAverageExit(entry);
      const difference = exit !== null && exit !== undefined && Number(entry.entry) > 0 ? Number((Number(exit) - Number(entry.entry)).toFixed(2)) : '';
      return row([entry.date, entry.symbol, entry.entry, exit ?? '', difference, entry.quantity, result, pnl ?? '']);
    })].join('');
    const workbook = '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' + styles + '<Worksheet ss:Name="Sheets"><Table>' + columns + rows + '</Table></Worksheet></Workbook>';
    return new File([workbook], 'RECORD-Sheets-' + indiaDate() + '.xls', { type: 'application/vnd.ms-excel' });
  }

  async function downloadExcel() {
    try {
      setError(''); setNotice('Preparing spreadsheet…');
      await saveAndOpenExport(createExcelFile());
      setNotice('Spreadsheet saved in Downloads. Choose an app to open it.');
    } catch (exportError) { setError(exportError.message || 'Could not save and open the spreadsheet.'); }
  }

  async function shareExcel() {
    if (!entries.length || sharing) return;
    setError(''); setNotice(''); setSharing(true);
    try {
      await shareProtectedExport(createExcelFile(), { title: 'Share protected RECORD Sheets', text: 'RECORD Sheets export. Ask the sender for the password.' });
      setNotice('Protected file is ready. Choose WhatsApp or another app. Password: fourzero');
    } catch (shareError) {
      if (shareError?.name !== 'AbortError') setError(shareError.message || 'Could not share the Excel file. Try Download Excel instead.');
    } finally { setSharing(false); }
  }

  return <div className="sheets-page">
    <header className="page-head sheets-heading">
      <div><div className="eyebrow">METHOD B · SHEET</div><h1>Method B = See Today, Trade Today, Exit Tomorrow</h1><p>Entry is the selected futures candle close. TP uses half the daily range above entry; SL uses that candle’s low. You can edit either level.</p><small className="sheets-auto-result-note">TP = close + (daily high − daily low) ÷ 2 · SL = daily low. Automatic hit alerts use fresh prices for the saved futures contract during NSE market hours.</small></div>
      <div className="sheets-export-actions"><button className="btn primary" type="button" onClick={shareExcel} disabled={!entries.length || sharing}><Share2 size={16}/>{sharing ? 'Preparing file…' : 'Share protected'}</button><button className="btn subtle" type="button" onClick={downloadExcel} disabled={!entries.length}><Download size={16}/> Download &amp; Open</button></div>
    </header>

    <section className="sheets-overview" aria-label="Sheet totals">
      <button type="button" className="panel sheets-count-card sheets-summary-jump" onClick={() => scrollToSheetEntries('All')} aria-label="Show all saved Sheet stocks"><span className="sheets-count-icon"><FileSpreadsheet size={20}/></span><div><small>Total stocks saved</small><strong>{entries.length}</strong><small>View all dates</small></div></button>
      <button type="button" className="panel sheets-count-card sheets-summary-jump" onClick={() => scrollToSheetEntries('Pending')} aria-label="Show pending Sheet results across all dates"><span className="sheets-pending-icon"><RefreshCw size={19}/></span><div><small>Pending results</small><strong>{pendingCount}</strong><small>View pending across all dates</small></div></button>
      <button type="button" className={`panel sheets-count-card sheets-pnl-card ${totalPnl > 0 ? 'profit' : totalPnl < 0 ? 'loss' : ''}`} onClick={() => setPnlDetailsType('realized')} aria-label={`Realized Sheet P&L ${money(totalPnl)}. View per-stock details`}>
        <span className="sheets-pnl-icon">₹</span><div><small>Realized P&amp;L</small><strong>{money(totalPnl)}</strong><small>Profit {money(realizedProfit)} · Loss {money(realizedLoss)} · View details</small></div>
      </button>
      <button type="button" className={`panel sheets-count-card sheets-unrealized-card ${unrealizedTotal > 0 ? 'profit' : unrealizedTotal < 0 ? 'loss' : ''}`} onClick={() => setPnlDetailsType('unrealized')} aria-label={`Unrealized Sheet P&L ${money(unrealizedTotal)}. View stock details`}>
        <span className="sheets-unrealized-icon"><TrendingUp size={19}/></span><div><small>Unrealized P&amp;L</small><strong>{unrealizedKnownCount ? money(unrealizedTotal) : '—'}</strong><small>Profit {money(unrealizedProfit)} · Loss {money(unrealizedLoss)}</small><small>{unrealizedKnownCount} of {pendingCount} priced · View details</small></div>
      </button>
      <article className={`panel sheets-count-card sheets-fyers-status-card${fyersConnection.connected ? ' connected' : ''}`}>
        <span className="sheets-fyers-status-icon">{fyersConnection.connected ? <Wifi size={19}/> : <WifiOff size={19}/>}</span>
        <div><small>FYERS connection</small><strong>{fyersConnection.loading ? 'Checking…' : fyersConnection.connected ? 'Connected' : 'Not connected'}</strong>
          <small>{!fyersConnection.connected ? (fyersConnection.message || 'Connect FYERS in Settings') : !isMarketOpenNow() ? 'Last completed NSE close · tap Fetch now to refresh pending positions' : quotePoll.state === 'error' ? (quotePoll.message || 'Quote request failed') : pendingCount ? `Auto-refresh in ${String(pollCountdown).padStart(2, '0')}s · every 10s` : 'Connected · no open positions to refresh'}</small>
          {quotePoll.at > 0 && <small>Last quote refresh {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(quotePoll.at)}</small>}
        </div>
        <button className="sheets-fyers-refresh" type="button" onClick={refreshFyersData} disabled={refreshingQuotes} aria-label="Refresh FYERS connection and quotes" title="Refresh FYERS connection and live quotes"><RefreshCw size={16} className={refreshingQuotes ? 'spin' : ''}/><span>{refreshingQuotes ? 'Fetching…' : 'Fetch now'}</span></button>
      </article>
      <button type="button" className={`panel sheets-count-card sheets-rotating-stat ${activeRotatingStat.tone}`} aria-label={`${activeRotatingStat.title}: ${activeRotatingStat.value}. Open details`} onClick={() => setSelectedRotatingStat(activeRotatingStat)} onMouseEnter={() => setRotatingStatPaused(true)} onMouseLeave={() => setRotatingStatPaused(false)} onFocus={() => setRotatingStatPaused(true)} onBlur={() => setRotatingStatPaused(false)}>
        <span className="sheets-rotating-icon"><RotatingStatIcon size={20}/></span><div className="sheets-rotating-copy"><small>{activeRotatingStat.title}</small><strong>{activeRotatingStat.value}</strong><small className="sheets-rotating-subtitle">{activeRotatingStat.subtitle}</small></div><span className="sheets-rotating-position">{rotatingStatIndex + 1}/5</span>
      </button>
    </section>

    {selectedRotatingStat && <Modal title={selectedRotatingStat.title} subtitle={`${selectedRotatingStat.rows.length} Sheet ${selectedRotatingStat.rows.length === 1 ? 'record' : 'records'} · all dates`} onClose={() => setSelectedRotatingStat(null)} className="sheets-rotating-stat-modal">
      {selectedRotatingStat.key === 'profit-loss' && <div className="sheets-rotating-ratio-detail"><div><small>Total realized profit</small><b className="profit">{money(realizedProfit)}</b></div><div><small>Total realized loss</small><b className="loss">{money(realizedLoss)}</b></div><div><small>Profit / loss ratio</small><b>{profitLossRatio === null ? '—' : Number.isFinite(profitLossRatio) ? `${profitLossRatio.toFixed(2)}×` : '∞'}</b></div></div>}
      {selectedRotatingStat.key === 'win-rate' && <div className="sheets-rotating-ratio-detail"><div><small>Winning results</small><b className="profit">{winRows.length}</b></div><div><small>Losing results</small><b className="loss">{lossRows.length}</b></div><div><small>Win rate</small><b>{sheetWinRate.toFixed(1)}%</b></div></div>}
      <div className="sheets-rotating-detail-list">{selectedRotatingStat.rows.length ? selectedRotatingStat.rows.map(({ entry, value }) => <article key={entry._id}><div><b>{entry.stockName || entry.symbol}</b><small>{displayDate(entry.date)} · {entry.result || 'Pending'} · Qty {Number(entry.quantity || 0).toLocaleString('en-IN')}</small></div><strong className={value === null ? 'waiting' : value > 0 ? 'profit' : value < 0 ? 'loss' : ''}>{value === null ? 'P&L not realized' : money(value)}</strong></article>) : <p>No Sheet records in this category yet.</p>}</div>
    </Modal>}

    <section className="panel sheets-investment-summary" aria-label="Investment summary"><div className="sheets-investment-summary-heading"><div><span className="eyebrow">SHEETS PERFORMANCE</span><h2>{selectedSheetDate ? displayDate(selectedSheetDate) : 'All dates'}</h2></div><button type="button" className={`sheets-period-chip ${showPerformanceDetails ? 'active' : ''}`} onClick={selectedSheetDate ? toggleSelectedHistory : showAllSheetHistory} aria-expanded={showPerformanceDetails}>{showPerformanceDetails ? 'Hide full history' : selectedSheetDate ? 'Open selected date details' : 'Open full history for all dates'}</button></div><div className="sheets-investment-summary-grid"><article><small>Total investment</small><strong>{money(periodInvested)}</strong><span>{periodEntries.length} {periodEntries.length === 1 ? 'stock' : 'stocks'}</span></article><article className="sheets-summary-rotating" aria-live="off"><small>{activePerformanceMetric.label}</small><strong className={activePerformanceMetric.tone}>{activePerformanceMetric.value}</strong><span>{activePerformanceMetric.detail}</span></article><article className="sheets-summary-capital"><small>Current capital</small><strong className={periodCurrentCapital >= periodInvested ? 'profit' : 'loss'}>{money(periodCurrentCapital)}</strong><span>Investment {money(periodInvested)} + return {money(periodReturn)}</span></article></div></section>


    {pnlDetailsType && <SheetPnlDetails type={pnlDetailsType} realizedRows={realizedRows} realizedTotal={totalPnl} realizedProfit={realizedProfit} realizedLoss={realizedLoss} unrealizedRows={unrealizedRows} unrealizedTotal={unrealizedTotal} unrealizedProfit={unrealizedProfit} unrealizedLoss={unrealizedLoss} unrealizedKnownCount={unrealizedKnownCount} pendingCount={pendingCount} liveQuotes={liveQuotes} onClose={() => setPnlDetailsType('')}/>}

    {!isFormOpen && !editingId && <button className="panel sheets-add-stock-trigger" type="button" onClick={() => setIsFormOpen(true)}><span className="sheets-add-stock-icon"><Plus size={21}/></span><span><b>Add a stock</b><small>Open the entry form to add one or queue multiple stocks for a date.</small></span><Plus size={19}/></button>}
    {isFormOpen && <form className={`panel sheets-entry-form${multiAddEnabled && !editingId ? ' is-multi-add' : ''}`} onSubmit={saveEntry}>
      <div className="panel-head"><div><h2>{editingId ? 'Update stock' : 'Add a stock'}</h2><p>Prices are loaded from the nearest futures contract by default. Choose from up to three available expiries and edit every level.</p><small>Choose whole-share quantity or enter a budget. Budget sizing rounds down using your entry price.</small></div><button className="icon-btn" type="button" onClick={() => { setEditingId(''); setForm(emptyForm()); setIsFormOpen(false); setMultiAddEnabled(false); setMultiQueue([]); }} aria-label="Close stock form"><X size={17}/></button></div>
      <div className="sheets-form-grid">
        <div className="sheets-symbol-field"><label>Stock name / symbol<StockAutocomplete required={!multiAddEnabled || Boolean(editingId)} maxLength="30" value={form.symbol} onChange={event => updateForm('symbol', event.target.value)} onSelect={async stock => { if (multiAddEnabled && !editingId) { await queueMultiStock(stock); return; } const changedSymbol = form.symbol && form.symbol.toUpperCase() !== stock.symbol.toUpperCase(); selectedSymbol.current = stock.symbol; const date = form.date; setForm(current => ({ ...current, symbol: stock.symbol, entry: changedSymbol ? '' : current.entry, dayHigh: changedSymbol ? '' : current.dayHigh, dayLow: changedSymbol ? '' : current.dayLow, dayClose: changedSymbol ? '' : current.dayClose, dayInstrument: '', dayContractSymbol: '', tp: changedSymbol ? '' : current.tp, sl: changedSymbol ? '' : current.sl, quantity: '', quantityMode: current.quantityMode, investmentAmount: current.investmentAmount || '100000' })); const contracts = await fetchAvailableFutures(stock.symbol); if (contracts[0]) { setForm(current => ({ ...current, dayContractSymbol: contracts[0].symbol, dayInstrument: 'Futures' })); fetchDailyPrices(stock.symbol, date, contracts[0].symbol); } }} placeholder={multiAddEnabled ? 'Search and select a stock to queue' : 'Type a company name or symbol'} autoComplete="off"/></label>{!editingId && <label className="sheets-multi-add-toggle"><input type="checkbox" checked={multiAddEnabled} disabled={saving || (multiAddEnabled && multiQueue.length > 0)} onChange={event => { setMultiAddEnabled(event.target.checked); setForm(current => emptyForm(current.date)); selectedSymbol.current = ''; }}/> Add multiple stocks for this date</label>}</div>
        <label className="sheets-date-field">Trading date<input type="date" required disabled={multiAddEnabled && multiQueue.length > 0} value={form.date} onChange={event => { const date = event.target.value; updateForm('date', date); if (form.symbol) fetchDailyPrices(form.symbol, date, form.dayContractSymbol); }}/></label>
        <label>Futures expiry<select value={form.dayContractSymbol} disabled={futuresLoading || !futuresContracts.length} onChange={event => { const contractSymbol = event.target.value; setForm(current => ({ ...current, dayContractSymbol: contractSymbol, dayInstrument: 'Futures' })); fetchDailyPrices(form.symbol, form.date, contractSymbol); }}><option value="">{futuresLoading ? 'Loading futures…' : futuresContracts.length ? 'Select futures contract' : 'Choose a stock first'}</option>{futuresContracts.map((contract, index) => <option key={contract.symbol} value={contract.symbol}>{index === 0 ? 'Nearest · ' : ''}{contract.expiryDate} · {contract.symbol}</option>)}</select></label>
        <label>Closing price · entry<input type="number" required={!multiAddEnabled} min="0.01" step="any" value={form.entry} onChange={event => updateForm('entry', event.target.value)} placeholder="Fetched from FYERS"/></label>
        <label>Target price (TP)<input type="number" required={!multiAddEnabled} min="0.01" step="any" value={form.tp} onChange={event => updateForm('tp', event.target.value)} placeholder="0.00"/></label>
        <label>Stop loss (SL)<input type="number" required={!multiAddEnabled} min="0.01" step="any" value={form.sl} onChange={event => updateForm('sl', event.target.value)} placeholder="0.00"/></label>
        <InvestmentQuantityInput quantity={form.quantity} investmentAmount={form.investmentAmount} quantityMode={form.quantityMode} price={form.entry} onChange={patch => setForm(current => ({ ...current, ...patch }))} quantityLabel="Share quantity · F&O lot auto-fills" showNextShareTip/>
        <label>Result<select value={form.result} onChange={event => updateForm('result', event.target.value)}><option>Pending</option><option>TP Hit</option><option>SL Hit</option>{form.result === 'Exit' && <option>Exit</option>}{['Win','Loss','No Trade'].includes(form.result) && <option>{form.result}</option>}</select></label>
        {form.result === 'Exit' && <><label>Exit percentage of remaining shares<input type="number" required min="0.1" max="100" step="0.1" value={form.exitPercent} onChange={event => updateForm('exitPercent', event.target.value)} placeholder="100"/></label><div className="sheets-exit-quantity-preview" aria-live="polite"><b>This exit will sell {exitQuantityPreview} of {exitRemainingPreview} remaining shares</b><small>At {form.exitPrice ? money(Number(form.exitPrice)) : 'the current market price'} each. Any shares left stay Pending. TP Hit and SL Hit close all remaining shares.</small></div></>}
        {form.result === 'Exit' && <label>Exit price<input type="number" required min="0.01" step="any" value={form.exitPrice} onChange={event => updateForm('exitPrice', event.target.value)} placeholder="Captured LTP"/></label>}
        {form.result === 'Exit' && <label>Exit date<input type="date" required value={form.exitDate} onChange={event => updateForm('exitDate', event.target.value)}/></label>}
      </div>
      {multiAddEnabled && !editingId && <section className="sheets-multi-queue" aria-live="polite"><div className="sheets-multi-queue-heading"><b>Stocks to add</b><span>{multiQueue.length} selected · {displayDate(form.date)}</span></div>{multiQueue.length ? <div className="sheets-multi-queue-list">{multiQueue.map(item => <article className="sheets-multi-queue-item" key={item.id}><div className="sheets-multi-queue-top"><div><b>{item.name}</b><small>{item.symbol}{item.loading ? ' · Loading futures prices…' : item.contractSymbol ? ` · ${item.contractSymbol}` : ''}</small></div><button type="button" className="icon-btn sheets-delete" disabled={saving} onClick={() => setMultiQueue(current => current.filter(row => row.id !== item.id))} aria-label={`Remove ${item.symbol} from the list`}><X size={15}/></button></div>{item.error ? <p className="sheets-message error">{item.error}<button type="button" className="text-btn" disabled={item.loading} onClick={() => loadQueuedPrices(item.id, item.symbol, form.date, item.contractSymbol)}>Retry</button></p> : item.loading ? <p className="muted">Fetching this date’s futures OHLC and nearest expiry…</p> : <><div className="sheets-queue-contract"><small>Futures expiry</small><select value={item.contractSymbol} disabled={!item.contracts.length || saving} onChange={event => loadQueuedPrices(item.id, item.symbol, form.date, event.target.value)}>{item.contracts.length ? item.contracts.map((contract, index) => <option key={contract.symbol} value={contract.symbol}>{index === 0 ? 'Nearest · ' : ''}{contract.expiryDate} · {contract.symbol}</option>) : <option value={item.contractSymbol}>{item.contractSymbol}</option>}</select></div><div className="sheets-queue-fields"><label>Entry<input type="number" min="0.01" step="any" value={item.entry} onChange={event => updateQueuedStock(item.id, 'entry', event.target.value)}/></label><label>High<input type="number" min="0.01" step="any" value={item.dayHigh} onChange={event => updateQueuedStock(item.id, 'dayHigh', event.target.value)}/></label><label>Low<input type="number" min="0.01" step="any" value={item.dayLow} onChange={event => updateQueuedStock(item.id, 'dayLow', event.target.value)}/></label><label>Target<input type="number" min="0.01" step="any" value={item.tp} onChange={event => updateQueuedStock(item.id, 'tp', event.target.value)}/></label><label>Stop loss<input type="number" min="0.01" step="any" value={item.sl} onChange={event => updateQueuedStock(item.id, 'sl', event.target.value)}/></label><label>Investment<input type="number" min="0.01" step="any" value={item.investmentAmount} onChange={event => updateQueuedStock(item.id, 'investmentAmount', event.target.value)}/></label></div><small className="sheets-queue-quantity">Quantity: {Number(item.quantity) > 0 ? `${Number(item.quantity).toLocaleString('en-IN')} whole shares` : 'budget is below one share'}</small></>}</article>)}</div> : <p className="muted">Search above and select each stock. Each one will appear here with its own fetched prices before you add them.</p>}</section>}
      {dailyPriceMessage && !multiAddEnabled && <p className={`sheets-message ${dailyPriceLoading ? '' : /loaded/i.test(dailyPriceMessage) ? 'success' : 'error'}`} role="status">{dailyPriceLoading && <span className="loading-ring"/>}{dailyPriceMessage}</p>}
      {form.symbol && form.date && <button className="text-btn" type="button" onClick={() => fetchDailyPrices(form.symbol, form.date, form.dayContractSymbol)} disabled={dailyPriceLoading}><RefreshCw size={15}/>{dailyPriceLoading ? ' Fetching futures prices…' : ' Fetch futures prices for selected date'}</button>}
      {form.result !== 'Pending' && <div className={`sheets-pnl-preview ${previewPnl === null ? 'unavailable' : previewPnl > 0 ? 'profit' : previewPnl < 0 ? 'loss' : 'flat'}`} aria-live="polite"><span>{previewPnl === null ? 'Enter entry, target, stop loss, and quantity to calculate P&L.' : previewPnl > 0 ? 'Calculated profit' : previewPnl < 0 ? 'Calculated loss' : 'Break-even'}</span>{previewPnl !== null && <b>{money(previewPnl)}</b>}</div>}
      {error && <p className="sheets-message error" role="alert">{error}</p>}
      {notice && <p className="sheets-message success" role="status">{notice}</p>}
      <div className="sheets-form-actions"><span>{multiAddEnabled && !editingId ? 'Review the list above; each stock keeps its own prices and budget.' : 'Saved privately to your account'}</span><button className="btn primary" type="submit" disabled={saving || (multiAddEnabled && !editingId ? !multiQueue.length || multiQueue.some(item => item.loading || item.error || !(Number(item.entry) > 0 && Number(item.tp) > 0 && Number(item.sl) > 0 && Number(item.quantity) > 0)) : !form.symbol.trim() || !form.date || !form.entry || !form.tp || !form.sl || !Number.isInteger(Number(form.quantity)) || Number(form.quantity)<1)}>{saving ? 'Saving…' : <><Plus size={16}/>{multiAddEnabled && !editingId ? `Add ${multiQueue.length || ''} ${multiQueue.length === 1 ? 'stock' : 'stocks'}` : editingId ? 'Save changes' : 'Add stock'}</>}</button></div>
    </form>}

    <section className="sheets-list-section" ref={entriesListRef}>
      <div className="sheets-list-heading"><div><h2>All stocks</h2><p>{entries.length} {entries.length === 1 ? 'stock' : 'stocks'} saved</p></div><button className="text-btn" type="button" onClick={loadEntries} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
      {!loading && sheetSessions.length > 0 && <div className="sheets-session-picker"><button type="button" className={`sheets-session-card ${!selectedSheetDate ? 'selected' : ''}`} onClick={showAllSheetHistory}><b>All dates · Full history</b><span>{entries.length} stocks · {pendingCount} pending · Invested {money(allDatesInvested)}</span><strong>{money(totalPnl)}</strong></button>{sheetSessions.map(session => <button type="button" key={session.date} className={`sheets-session-card ${selectedSheetDate === session.date ? 'selected' : ''}`} onClick={() => openSessionHistory(session.date)}><b>{displayDate(session.date)}</b><span>{session.count} stocks · Invested {money(session.invested)} · {session.pending} pending · {session.completed} completed</span><strong className={session.pnl > 0 ? 'profit' : session.pnl < 0 ? 'loss' : ''}>{money(session.pnl)}</strong></button>)}</div>}
      {showPerformanceDetails && <SheetHistoryDetails entries={periodEntries} liveQuotes={liveQuotes} selectedDate={selectedSheetDate} onClose={() => setShowPerformanceDetails(false)}/>}
      {!loading && periodEntries.length > 0 && <div className="sheets-status-tabs" role="group" aria-label={`Filter ${selectedSheetDate ? displayDate(selectedSheetDate) : 'all dates'} stocks by status`}>{['All', 'Pending', 'Completed'].map(status => <button type="button" key={status} className={sheetStatusFilter === status ? 'active' : ''} onClick={() => setSheetStatusFilter(status)}>{status}<span>{status === 'All' ? periodEntries.length : status === 'Pending' ? periodPendingCount : periodCompletedCount}</span></button>)}</div>}
      {loading ? <div className="panel sheets-empty"><span className="loading-ring"/><b>Loading your sheets…</b></div>
        : visibleEntries.length ? <div className="sheets-entry-list">{visibleEntries.map(entry => {
          const quote = liveQuotes[String(entry.symbol || '').toUpperCase()];
          const unrealizedPnl = sheetUnrealizedPnl(entry, quote);
          const isExpanded = expandedSheetIds.has(String(entry._id));
          const exitedQuantity = (entry.exitFills || []).reduce((sum, fill) => sum + Number(fill.quantity || 0), 0);
          const remainingQuantity = entry.remainingQuantity ?? Math.max(0, Number(entry.quantity || 0) - exitedQuantity);
          const quoteChange = Number(quote?.change || 0);
          const livePrice = Number.isFinite(Number(quote?.price)) && Number(quote?.price) > 0 ? Number(quote.price) : null;
          const targetGap = livePrice === null ? null : Number(entry.tp) - livePrice;
          const stopGap = livePrice === null ? null : livePrice - Number(entry.sl);
          const targetGapPercent = targetGap === null || livePrice <= 0 ? null : Math.abs(targetGap) / livePrice * 100;
          const stopGapPercent = stopGap === null || livePrice <= 0 ? null : Math.abs(stopGap) / livePrice * 100;
          const levelsRange = Number(entry.tp) - Number(entry.sl);
          const levelProgress = livePrice === null || levelsRange <= 0 ? null : Math.max(0, Math.min(100, (livePrice - Number(entry.sl)) / levelsRange * 100));
          return <article className={`panel sheets-entry-card${isExpanded ? ' is-expanded' : ''}`} key={entry._id}>
          <div className="sheets-stock-identity"><span className="sheets-symbol-mark">{entry.symbol.slice(0, 1)}</span><div className="sheets-identity-copy"><h3>{entry.symbol}</h3><small>{displayDate(entry.date)}{entry.dayInstrument === 'Futures' ? ' · Futures' : ''}</small>{entry.result !== 'Pending' && (entry.exitDate || entry.updatedAt) && <small>Exited {displayDate(entry.exitDate || dateInIndia(entry.updatedAt))}</small>}{entry.result === 'Pending' && <div className={`sheets-live-quote${quoteChange > 0 ? ' up' : quoteChange < 0 ? ' down' : ''}`} aria-live="polite"><span className="sheets-live-dot"/><span><small>{quote?.priceBasis ? 'CLOSE' : `LTP · ${quote?.instrumentType === 'Futures' ? 'FUTURES' : 'LIVE'}`}</small><b>{Number.isFinite(Number(quote?.price)) ? money(quote.price) : 'Waiting for quote'}</b></span></div>}</div></div>
          <div className="sheets-price"><small>ENTRY</small><b>{entry.entry ? money(entry.entry) : '—'}</b></div>
          <div className="sheets-price"><small>TP</small><b>{Number(entry.tp).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></div>
          <div className="sheets-price"><small>SL</small><b>{Number(entry.sl).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></div>
          <div className="sheets-price"><small>QTY · SHARES</small><b>{entry.quantity || '—'}</b>{entry.investmentAmount && <small>BUDGET {money(entry.investmentAmount)}</small>}</div>
          <div className="sheets-result-block"><select className={`sheets-result sheets-result-select ${entry.result.toLowerCase().replaceAll(' ', '-')}`} aria-label={`Result for ${entry.symbol}`} value={entry.result} disabled={updatingId === entry._id} onChange={event => { const nextResult = event.target.value; event.target.value = entry.result; updateResult(entry, nextResult); }}><option>Pending</option><option>TP Hit</option><option>SL Hit</option><option>Exit</option>{['Win','Loss','No Trade'].includes(entry.result) && <option>{entry.result}</option>}</select>{Array.isArray(entry.exitFills) && entry.exitFills.length > 0 && <small className="sheets-exit-price">Avg exit {money(sheetAverageExit(entry))} · {entry.remainingQuantity > 0 ? `${entry.remainingQuantity} shares still open` : 'fully exited'}</small>}{entry.result === 'Exit' && !(entry.averageExitPrice > 0) && entry.exitPrice > 0 && <small className="sheets-exit-price">Exited at {money(entry.exitPrice)}</small>}{sheetPnl(entry) !== null && <b className={`sheets-realized ${sheetPnl(entry) > 0 ? 'profit' : sheetPnl(entry) < 0 ? 'loss' : 'flat'}`}>Realized {money(sheetPnl(entry))}</b>}{entry.result === 'Pending' && <div className="sheets-unrealized" aria-live="polite"><small>Unrealized P&amp;L · {entry.remainingQuantity !== null && entry.remainingQuantity !== undefined && Number.isFinite(Number(entry.remainingQuantity)) ? `${entry.remainingQuantity} shares` : 'open position'}</small><b className={unrealizedPnl === null ? '' : unrealizedPnl > 0 ? 'profit' : unrealizedPnl < 0 ? 'loss' : 'flat'}>{unrealizedPnl === null ? 'Waiting for live price' : money(unrealizedPnl)}</b></div>}</div>
          <div className="sheets-entry-actions"><button className="icon-btn sheets-expand-toggle" type="button" aria-expanded={isExpanded} aria-controls={`sheet-details-${entry._id}`} onClick={() => setExpandedSheetIds(current => { const next = new Set(current); if (next.has(String(entry._id))) next.delete(String(entry._id)); else next.add(String(entry._id)); return next; })} aria-label={`${isExpanded ? 'Hide' : 'Show'} full details for ${entry.symbol}`}>{isExpanded ? <ChevronUp size={16}/> : <ChevronDown size={16}/>}</button><button className="icon-btn" type="button" onClick={() => editEntry(entry)} aria-label={`Edit ${entry.symbol}`}><Pencil size={15}/></button><button className="icon-btn sheets-delete" type="button" onClick={() => deleteEntry(entry)} aria-label={`Delete ${entry.symbol}`}><Trash2 size={15}/></button></div>
          {isExpanded && <section className="sheets-expanded-details" id={`sheet-details-${entry._id}`} aria-label={`${entry.symbol} full trade details`}>
            <div className="sheets-expanded-heading"><div><span className="eyebrow">TRADE DETAILS</span><h4>{entry.symbol} · {displayDate(entry.date)}</h4></div><span className={`sheets-detail-status ${entry.result.toLowerCase().replaceAll(' ', '-')}`}>{entry.result}</span></div>
            <div className="sheets-expanded-grid">
              <div><small>{quote?.priceBasis ? 'Last NSE close' : 'Live futures price'}</small><b className={quoteChange > 0 ? 'profit' : quoteChange < 0 ? 'loss' : ''}>{entry.result === 'Pending' && livePrice !== null ? money(livePrice) : entry.result === 'Pending' ? 'Unavailable' : 'Closed'}</b><span>{quote?.priceBasis || (quote?.instrumentType === 'Futures' ? `FYERS · ${quote.expiry ? `expires ${new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(quote.expiry))}` : 'futures contract'}` : quote ? 'FYERS quote' : 'Refreshes about every 10 seconds')}</span></div>
              <div><small>Contract</small><b>{entry.dayContractSymbol || 'Not recorded'}</b><span>{entry.dayInstrument || 'Instrument not recorded'}</span></div>
              <div><small>Entry · Target · Stop</small><b>{money(entry.entry)} · {money(entry.tp)} · {money(entry.sl)}</b><span>Trade levels per share</span></div>
              <div><small>Quantity remaining</small><b>{Number(remainingQuantity).toLocaleString('en-IN')} / {Number(entry.quantity || 0).toLocaleString('en-IN')} shares</b><span>{entry.investmentAmount ? `Investment budget ${money(entry.investmentAmount)}` : `Position value ${money(Number(entry.entry || 0) * Number(entry.quantity || 0))}`}</span></div>
              <div><small>Day high · low · close</small><b>{entry.dayHigh ? money(entry.dayHigh) : '—'} · {entry.dayLow ? money(entry.dayLow) : '—'}</b><span>Close {entry.dayClose ? money(entry.dayClose) : 'Not recorded'}</span></div>
              <div><small>Realized P&amp;L</small><b className={(sheetPnl(entry) || 0) > 0 ? 'profit' : (sheetPnl(entry) || 0) < 0 ? 'loss' : ''}>{sheetPnl(entry) === null ? 'Not realized' : money(sheetPnl(entry))}</b><span>{entry.exitDate ? `Last exit ${displayDate(entry.exitDate)}` : 'Final result not recorded'}</span></div>
              <div><small>Unrealized P&amp;L</small><b className={unrealizedPnl === null ? '' : unrealizedPnl > 0 ? 'profit' : unrealizedPnl < 0 ? 'loss' : ''}>{unrealizedPnl === null ? 'Unavailable' : money(unrealizedPnl)}</b><span>{entry.result === 'Pending' ? `Based on ${quote?.priceBasis ? 'last close' : 'LTP'} × ${remainingQuantity} remaining shares` : 'No open quantity'}</span></div>
            </div>
            {entry.result === 'Pending' && <section className="sheets-level-tracker" aria-label="Live price distance to target and stop loss">
              <div className="sheets-level-tracker-head"><div><span className="eyebrow">PRICE LEVEL TRACKER</span><h5>How far are TP and SL from the market price?</h5></div><span>{livePrice === null ? 'Waiting for FYERS price' : `${quote?.priceBasis ? 'Close' : 'LTP'} ${money(livePrice)}`}</span></div>
              <div className="sheets-level-distance-grid">
                <article className="target"><div><small>TAKE PROFIT</small><b>{money(entry.tp)}</b></div><strong>{targetGap === null ? '—' : `${targetGap < 0 ? 'Passed by' : 'Remaining'} ${money(Math.abs(targetGap))}`}</strong><span>{targetGapPercent === null ? 'Distance unavailable' : `${targetGapPercent.toFixed(2)}% ${targetGap < 0 ? 'above target' : 'to target'}`}</span></article>
                <article className="stop"><div><small>STOP LOSS</small><b>{money(entry.sl)}</b></div><strong>{stopGap === null ? '—' : `${stopGap < 0 ? 'Below stop by' : 'Remaining'} ${money(Math.abs(stopGap))}`}</strong><span>{stopGapPercent === null ? 'Distance unavailable' : `${stopGapPercent.toFixed(2)}% ${stopGap < 0 ? 'below stop' : 'to stop'}`}</span></article>
              </div>
              <div className="sheets-level-range"><div className="sheets-level-range-labels"><span>SL {money(entry.sl)}</span><span>TP {money(entry.tp)}</span></div><div className="sheets-level-range-track"><i style={{ left: `${levelProgress ?? 50}%` }} className={levelProgress === null ? 'unknown' : ''}/></div><small>{levelProgress === null ? 'Price position between levels appears when a live quote is available.' : `LTP is ${levelProgress.toFixed(1)}% of the way from stop loss to target.`}</small></div>
            </section>}
            {entry.exitFills?.length > 0 && <div className="sheets-exit-fills"><h5>Exit fills <span>{entry.exitFills.length} recorded</span></h5><div className="sheets-exit-fill-list">{entry.exitFills.map((fill, index) => <div key={`${entry._id}-fill-${index}`}><b>Exit {index + 1}</b><span>{displayDate(fill.date || entry.exitDate || entry.date)}</span><span>{Number(fill.quantity).toLocaleString('en-IN')} shares</span><strong>{money(fill.price)}</strong><em>{money((Number(fill.price) - Number(entry.entry || 0)) * Number(fill.quantity || 0))}</em></div>)}</div></div>}
            {entry.result === 'Pending' && !quote && <p className="sheets-quote-note">Live quote hasn’t arrived yet. It refreshes automatically while this page is open.</p>}
          </section>}
        </article>})}</div>
        : <div className="panel sheets-empty"><span className="sheets-empty-icon"><FileSpreadsheet size={22}/></span><b>{periodEntries.length ? `No ${sheetStatusFilter.toLowerCase()} stocks for ${selectedSheetDate ? displayDate(selectedSheetDate) : 'these dates'}` : 'No stocks in Sheets yet'}</b><p>{periodEntries.length ? 'Choose another status or select a different date card.' : 'Add your first stock above. Your saved plans will appear here.'}</p></div>}
    </section>
  </div>;
}

function SheetHistoryDetails({ entries, liveQuotes, selectedDate, onClose }) {
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('return-desc');
  const allRows = useMemo(() => entries.map(entry => {
    const invested = Number(entry.investmentAmount) > 0 ? Number(entry.investmentAmount) : (Number(entry.entry) || 0) * (Number(entry.quantity) || 0);
    const realized = sheetPnl(entry);
    const unrealized = entry.result === 'Pending' ? sheetUnrealizedPnl(entry, liveQuotes[String(entry.symbol || '').toUpperCase()]) : 0;
    const value = (realized ?? 0) + (unrealized ?? 0);
    return { entry, invested, realized: realized ?? 0, unrealized, value, roi: invested > 0 ? value / invested * 100 : null };
  }), [entries, liveQuotes]);
  const rows = useMemo(() => allRows.filter(row => filter === 'all'
    || (filter === 'pending' && row.entry.result === 'Pending')
    || (filter === 'completed' && row.entry.result !== 'Pending')
    || (filter === 'profit' && row.value > 0)
    || (filter === 'loss' && row.value < 0)), [allRows, filter]);
  const sortedRows = useMemo(() => [...rows].sort((a, b) => {
    if (sort === 'return-asc') return a.value - b.value;
    if (sort === 'profit-desc') return Math.max(0, b.value) - Math.max(0, a.value);
    if (sort === 'loss-desc') return Math.max(0, -b.value) - Math.max(0, -a.value);
    if (sort === 'roi-desc') return (b.roi ?? -Infinity) - (a.roi ?? -Infinity);
    if (sort === 'investment-desc') return b.invested - a.invested;
    if (sort === 'date-desc') return b.entry.date.localeCompare(a.entry.date);
    return b.value - a.value;
  }), [rows, sort]);
  const totalInvestment = entries.reduce((sum, row) => sum + (Number(row.investmentAmount) > 0 ? Number(row.investmentAmount) : (Number(row.entry) || 0) * (Number(row.quantity) || 0)), 0);
  const totalRealized = entries.reduce((sum, row) => sum + (sheetPnl(row) ?? 0), 0);
  const totalUnrealized = entries.filter(row => row.result === 'Pending').reduce((sum, row) => sum + (sheetUnrealizedPnl(row, liveQuotes[String(row.symbol || '').toUpperCase()]) ?? 0), 0);
  const totalReturn = totalRealized + totalUnrealized;
  const profit = allRows.reduce((sum, row) => sum + Math.max(0, row.value), 0);
  const loss = allRows.reduce((sum, row) => sum + Math.max(0, -row.value), 0);
  const totalRoi = totalInvestment > 0 ? totalReturn / totalInvestment * 100 : null;
  const moneyLabel = value => money(value);
  return <section className="panel sheets-history-details" aria-label="Full Sheet history details">
    <header className="sheets-history-details-head"><div><span className="eyebrow">{selectedDate ? displayDate(selectedDate) : 'ALL DATES'}</span><h2>Stock-by-stock performance</h2><p>Investment, realized and unrealized return, profit/loss and ROI for each Sheet entry.</p></div><button className="icon-btn" type="button" onClick={onClose} aria-label="Close history details"><X size={17}/></button></header>
    <div className="sheets-history-metrics"><article><small>Total investment</small><b>{moneyLabel(totalInvestment)}</b></article><article><small>Total return</small><b className={totalReturn > 0 ? 'profit' : totalReturn < 0 ? 'loss' : ''}>{moneyLabel(totalReturn)}</b><span>Realized {moneyLabel(totalRealized)} · Unrealized {moneyLabel(totalUnrealized)}</span></article><article><small>Total profit</small><b className="profit">{moneyLabel(profit)}</b></article><article><small>Total loss</small><b className="loss">{moneyLabel(loss)}</b></article><article><small>Total ROI</small><b className={totalRoi > 0 ? 'profit' : totalRoi < 0 ? 'loss' : ''}>{totalRoi === null ? '—' : `${totalRoi.toFixed(2)}%`}</b></article></div>
    <div className="sheets-history-controls"><label>Show<select value={filter} onChange={event => setFilter(event.target.value)}><option value="all">All stocks</option><option value="pending">Pending</option><option value="completed">Completed</option><option value="profit">Profitable</option><option value="loss">Losing</option></select></label><label>Sort by<select value={sort} onChange={event => setSort(event.target.value)}><option value="return-desc">Highest total return</option><option value="return-asc">Lowest total return</option><option value="profit-desc">Most profit</option><option value="loss-desc">Largest loss</option><option value="roi-desc">Highest ROI</option><option value="investment-desc">Highest investment</option><option value="date-desc">Newest date</option></select></label><span>{sortedRows.length} of {entries.length} stocks</span></div>
    {sortedRows.length ? <div className="sheets-history-table-wrap"><table className="sheets-history-table"><thead><tr><th>Stock / date</th><th>Status</th><th>Investment</th><th>Realized P&amp;L</th><th>Unrealized P&amp;L</th><th>Total return</th><th>ROI</th></tr></thead><tbody>{sortedRows.map(({ entry, invested, realized, unrealized, value, roi }) => <tr key={entry._id}><td><b>{entry.symbol}</b><small>{displayDate(entry.date)} · Qty {entry.quantity || '—'}</small></td><td><span className={`sheets-history-status ${entry.result === 'Pending' ? 'pending' : 'completed'}`}>{entry.result}</span></td><td>{moneyLabel(invested)}</td><td className={realized > 0 ? 'profit' : realized < 0 ? 'loss' : ''}>{moneyLabel(realized)}</td><td className={unrealized === null ? 'waiting' : unrealized > 0 ? 'profit' : unrealized < 0 ? 'loss' : ''}>{unrealized === null ? 'Waiting for quote' : moneyLabel(unrealized)}</td><td className={value > 0 ? 'profit' : value < 0 ? 'loss' : ''}>{unrealized === null && entry.result === 'Pending' ? 'Partial / awaiting quote' : moneyLabel(value)}</td><td className={roi > 0 ? 'profit' : roi < 0 ? 'loss' : ''}>{roi === null || (unrealized === null && entry.result === 'Pending') ? '—' : `${roi.toFixed(2)}%`}</td></tr>)}</tbody></table></div> : <div className="sheets-details-empty">No stocks match this filter.</div>}
  </section>;
}

function SheetPnlDetails({ type, realizedRows, realizedTotal, realizedProfit, realizedLoss, unrealizedRows, unrealizedTotal, unrealizedProfit, unrealizedLoss, unrealizedKnownCount, pendingCount, liveQuotes, onClose }) {
  const realized = type === 'realized';
  const rows = realized
    ? realizedRows.map(row => ({ ...row, date: row.entry.exitDate || row.entry.date }))
    : unrealizedRows.map(row => ({ ...row, date: row.entry.date }));
  const total = realized ? realizedTotal : unrealizedTotal;
  const profit = realized ? realizedProfit : unrealizedProfit;
  const loss = realized ? realizedLoss : unrealizedLoss;
  const pricedCount = realized ? realizedRows.length : unrealizedKnownCount;
  const groups = new Map();
  for (const row of rows) {
    const group = groups.get(row.date) || { date: row.date, rows: [], total: 0, known: 0 };
    group.rows.push(row);
    if (row.value !== null) { group.total += row.value; group.known += 1; }
    groups.set(row.date, group);
  }
  const dates = [...groups.values()].sort((a, b) => b.date.localeCompare(a.date));
  return <div className="sheets-details-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="sheets-details-dialog" role="dialog" aria-modal="true" aria-labelledby="sheets-pnl-details-title">
      <header><div><span className="eyebrow">SHEETS · {realized ? 'REALIZED RESULTS' : 'LIVE MARK TO MARKET'}</span><h2 id="sheets-pnl-details-title">{realized ? 'Realized P&L' : 'Unrealized P&L'}</h2><p>{realized ? 'Recorded Sheet exits across every date, grouped by exit date.' : 'Open Sheet positions across every date, marked with the latest available quote.'}</p></div><button className="icon-btn" type="button" onClick={onClose} aria-label="Close P&L details"><X size={18}/></button></header>
      <div className={`sheets-details-total ${total > 0 ? 'profit' : total < 0 ? 'loss' : ''}`}><span>{realized ? `${pricedCount} priced Sheet results` : `${pricedCount} priced of ${pendingCount} pending positions`}</span><strong>{realized || pricedCount ? money(total) : 'Waiting for live prices'}</strong></div>
      <div className="sheets-pnl-breakdown"><div><small>Total profit</small><b className="profit">{money(profit)}</b></div><div><small>Total loss</small><b className="loss">{money(loss)}</b></div><div><small>Net P&amp;L</small><b className={total > 0 ? 'profit' : total < 0 ? 'loss' : ''}>{money(total)}</b></div></div>
      <div className="sheets-details-scroll">{dates.length ? dates.map(group => <section className="sheets-details-day" key={group.date}>
        <div className="sheets-details-day-heading"><b>{displayDate(group.date)}</b><strong className={group.total > 0 ? 'profit' : group.total < 0 ? 'loss' : ''}>{group.known ? money(group.total) : '—'}</strong></div>
        {group.rows.map(({ entry, value }) => {
          const quote = liveQuotes[String(entry.symbol || '').toUpperCase()];
          const exitedQuantity = (entry.exitFills || []).reduce((sum, fill) => sum + Number(fill.quantity || 0), 0);
          const exit = sheetAverageExit(entry) || entry.tp || entry.sl;
          return <article className="sheets-details-row" key={entry._id}><div><b>{entry.stockName || entry.symbol}</b><small>{entry.symbol} · Entry {money(Number(entry.entry) || 0)} · Qty {Number(entry.quantity) || 0}{realized ? ` · ${entry.result}${exitedQuantity ? ` · ${exitedQuantity} exited` : ''}${exit ? ` · Exit ${money(Number(exit))}` : ''}` : quote?.price > 0 ? ` · LTP ${money(quote.price)}` : ''}</small></div><strong className={value === null ? 'waiting' : value > 0 ? 'profit' : value < 0 ? 'loss' : 'flat'}>{value === null ? 'Price unavailable' : money(value)}</strong></article>;
        })}
      </section>) : <div className="sheets-details-empty">{realized ? 'No realized Sheet results yet.' : 'No pending Sheet positions. Unrealized P&L will appear here while positions are open.'}</div>}</div>
      <footer>{realized ? 'Realized Sheet P&L includes recorded exits only. Pending open quantities are excluded.' : 'Unrealized P&L is an estimate based on current quotes and stays separate from realized Sheet P&L.'}</footer>
    </section>
  </div>;
}
