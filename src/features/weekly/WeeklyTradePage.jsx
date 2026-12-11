import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, AlertCircle, ArrowDownRight, ArrowUpRight, CalendarDays, Check, ChevronDown, Clock3, Download, Share2, FileSpreadsheet, Filter, Info, Plus, RefreshCw, Search, Trash2, TrendingDown, TrendingUp, Wallet, X } from 'lucide-react';
import { api } from '../../services/api.js';
import StockAutocomplete from '../../components/StockAutocomplete.jsx';
import useLiveQuotes from '../../hooks/useLiveQuotes.js';
import { indiaDate, indiaTime, money } from '../../utils/trading.js';
import { saveAndOpenExport, shareProtectedExport } from '../../utils/protectedShare.js';
import './weekly-trade.css';

const addDays = (date, amount) => { const next = new Date(`${date}T00:00:00.000Z`); next.setUTCDate(next.getUTCDate() + amount); return next.toISOString().slice(0, 10); };
const isWeekend = date => [0, 6].includes(new Date(`${date}T12:00:00.000Z`).getUTCDay());
const readableDate = date => date ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${date}T12:00:00+05:30`)) : '—';
const intradayTime = value => value ? `${new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(Number(value) * 1000))} IST` : `${indiaTime()} IST`;
const readableDateTime = value => { const date = value ? new Date(value) : null; return date && Number.isFinite(date.valueOf()) ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date) + ' IST' : 'Not recorded'; };
const price = value => Number.isFinite(Number(value)) && Number(value) > 0 ? `₹${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—';
const quantity = value => Number(value || 0).toLocaleString('en-IN');
const quoteKey = trade => trade.contractSymbol || trade.symbol;
const dailyCandle = async (symbol, date, contractSymbol, levels) => {
  const query = new URLSearchParams({ symbol, date, contractSymbol });
  if (levels) { query.set('stop', String(levels.stop)); query.set('target', String(levels.target)); }
  return api(`/fyers/daily-candle?${query}`);
};
const weeklyCandle = async (symbol, date, contractSymbol) => {
  const query = new URLSearchParams({ symbol, date, contractSymbol });
  return api(`/fyers/weekly-candle?${query}`);
};
const latestDailyCandle = async (symbol, contractSymbol) => {
  const today = indiaDate();
  const lastAllowed = indiaTime() >= '15:35' ? today : addDays(today, -1);
  for (let offset = 0; offset < 10; offset += 1) {
    const date = addDays(lastAllowed, -offset);
    if (isWeekend(date)) continue;
    try { return await dailyCandle(symbol, date, contractSymbol); }
    catch (error) { if (!/no .*daily candle|market holiday|no data/i.test(error.message || '')) break; }
  }
  return null;
};

export default function WeeklyTradePage({ entries = [], onEntriesChange }) {
  const [symbol, setSymbol] = useState('');
  const [selectedStock, setSelectedStock] = useState(null);
  const [contracts, setContracts] = useState([]);
  const [contractSymbol, setContractSymbol] = useState('');
  const [candle, setCandle] = useState(null);
  const [targetPreset, setTargetPreset] = useState('10000');
  const [customTargetAmount, setCustomTargetAmount] = useState('10000');
  const [manualStopLoss, setManualStopLoss] = useState('');
  const [margin, setMargin] = useState(null);
  const [loading, setLoading] = useState(false);
  const [marginLoading, setMarginLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [expanded, setExpanded] = useState(() => new Set());
  const [downloadFrom, setDownloadFrom] = useState('');
  const [downloadTo, setDownloadTo] = useState('');
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [resultFilter, setResultFilter] = useState('all');
  const [historyFrom, setHistoryFrom] = useState('');
  const [historyTo, setHistoryTo] = useState('');
  const [sortMode, setSortMode] = useState('newest');
  const [levelsFlip, setLevelsFlip] = useState(false);
  useEffect(() => { const timer = window.setInterval(() => setLevelsFlip(value => !value), 3000); return () => window.clearInterval(timer); }, []);
  const [marketHolidays, setMarketHolidays] = useState(() => new Set());
  const [marketClock, setMarketClock] = useState(() => new Date());
  const entriesRef = useRef(entries);
  const processing = useRef(false);
  const requestRef = useRef(0);
  const legacyRefreshAttempts = useRef(new Set());
  entriesRef.current = entries;
  const pending = useMemo(() => entries.filter(item => item.result === 'Pending'), [entries]);
  const quotes = useLiveQuotes(pending.map(quoteKey), true, 'futures');
  useEffect(() => {
    let active = true;
    const loadHolidays = () => api('/market-days').then(result => {
      if (active) setMarketHolidays(new Set((result.days || []).filter(day => day.isHoliday).map(day => day.date)));
    }).catch(() => {});
    loadHolidays();
    window.addEventListener('record:market-days-refresh', loadHolidays);
    const timer = window.setInterval(() => setMarketClock(new Date()), 15000);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('record:market-days-refresh', loadHolidays); };
  }, []);
  const todayKey = indiaDate(marketClock);
  const marketTime = indiaTime(marketClock);
  const isWeekday = !isWeekend(todayKey);
  const marketOpen = isWeekday && !marketHolidays.has(todayKey) && marketTime >= '09:15' && marketTime < '15:30';
  const targetProfitAmount = targetPreset === 'custom' ? Number(customTargetAmount) : Number(targetPreset);
  const targetPerLot = candle && Number(candle.lotSize) > 0 ? targetProfitAmount / Number(candle.lotSize) : 0;
  const calculatedTarget = candle ? Number((Number(candle.close) + targetPerLot).toFixed(2)) : 0;
  const effectiveStopLoss = candle ? (manualStopLoss.trim() !== '' ? Number(manualStopLoss) : Number(candle.low)) : 0;

  const loadCandle = useCallback(async (stock, contract) => {
    if (!stock?.symbol || !contract?.symbol) return;
    const requestId = ++requestRef.current;
    setLoading(true); setCandle(null); setMargin(null); setError(''); setNotice('');
    try {
      const [found, lastDaily] = await Promise.all([weeklyCandle(stock.symbol, indiaDate(), contract.symbol), latestDailyCandle(stock.symbol, contract.symbol)]);
      if (requestId !== requestRef.current) return;
      if (!found) throw new Error(`FYERS has no completed weekly candle for ${stock.symbol}.`);
      const lotSize = Number(contract.lotSize || found.lotSize);
      const close = Number(found.close), low = Number(found.low);
      if (!(close > 0 && low > 0 && Number.isInteger(lotSize) && lotSize > 0)) throw new Error('FYERS returned incomplete close, low, or lot-size data.');
      setCandle({ ...found, interval: '1W', latestDailyClose: lastDaily, lotSize, entry: close });
      setLoading(false);
      setMarginLoading(true);
      try {
        const estimate = await api('/fyers/futures-margin-estimate', { method: 'POST', body: JSON.stringify({ symbol: stock.symbol, contractSymbol: contract.symbol, side: 'Buy' }) });
        if (requestId === requestRef.current) setMargin(estimate);
      } catch (marginError) {
        if (requestId === requestRef.current) setNotice(marginError.message || 'FYERS margin is unavailable right now. You can still save the setup.');
      } finally { if (requestId === requestRef.current) setMarginLoading(false); }
    } catch (loadError) {
      if (requestId === requestRef.current) { setError(loadError.message || 'Could not load the FYERS futures candle.'); setLoading(false); }
    }
  }, []);

  const chooseStock = async stock => {
    const lookupId = ++requestRef.current;
    const chosen = { symbol: String(stock.symbol || '').toUpperCase(), name: stock.name || stock.symbol };
    setSymbol(chosen.symbol); setSelectedStock(chosen); setContracts([]); setContractSymbol(''); setCandle(null); setMargin(null); setManualStopLoss(''); setError(''); setNotice('');
    setLoading(true);
    try {
      const result = await api(`/fyers/futures-contracts?symbol=${encodeURIComponent(chosen.symbol)}`);
      if (lookupId !== requestRef.current) return;
      const available = result.contracts || [];
      if (!available.length) throw new Error(`FYERS has no active futures contract for ${chosen.symbol}.`);
      setContracts(available); setContractSymbol(available[0].symbol);
      await loadCandle(chosen, available[0]);
    } catch (loadError) { if (lookupId === requestRef.current) { setError(loadError.message || 'Could not load FYERS futures contracts.'); setLoading(false); } }
  };

  useEffect(() => {
    if (!selectedStock || !contractSymbol || !contracts.length) return;
    const contract = contracts.find(item => item.symbol === contractSymbol);
    if (contract && !candle && !loading) loadCandle(selectedStock, contract);
  }, [selectedStock, contractSymbol, contracts, candle, loading, loadCandle]);

  const saveSetup = async () => {
    if (!selectedStock || !candle || !contractSymbol) return;
    if (!(targetProfitAmount > 0) || !(calculatedTarget > Number(candle.close))) { setError('Enter a valid target profit amount greater than zero.'); return; }
    if (!(effectiveStopLoss > 0 && effectiveStopLoss < Number(candle.close))) { setError('Stop loss must be above zero and below the weekly closing entry.'); return; }
    const contract = contracts.find(item => item.symbol === contractSymbol);
    const newEntry = {
      id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      symbol: selectedStock.symbol, name: selectedStock.name, date: candle.weekEnd || candle.date,
      contractSymbol, expiryDate: contract?.expiryDate || contract?.expiry || candle.expiry, contracts,
      candleInterval: '1W', weekStart: candle.weekStart, weekEnd: candle.weekEnd || candle.date,
      entry: candle.close, high: candle.high, low: candle.low, close: candle.close,
      lotSize: Number(contract?.lotSize || candle.lotSize), quantity: Number(contract?.lotSize || candle.lotSize),
      tp: calculatedTarget, targetProfitAmount,
      sl: effectiveStopLoss, stopLossMode: manualStopLoss.trim() !== '' ? 'manual' : 'weeklyLow', marginPerLot: Number(margin?.marginPerLot) || null,
      marginTotal: Number(margin?.marginPerLot) || null,
      result: 'Pending', exitPrice: null, realizedPnl: null, autoDetectionEnabled: true,
      lastCheckedDate: candle.weekEnd || candle.date, lastMarketClose: Number(candle.latestDailyClose?.close || candle.close), lastMarketCloseDate: candle.latestDailyClose?.date || candle.weekEnd || candle.date, createdAt: new Date().toISOString(), orderPlacedAt: new Date().toISOString(), resultDate: null, resultTime: null, resultSource: null
    };
    const next = [newEntry, ...entriesRef.current];
    onEntriesChange(next);
    entriesRef.current = next;
    setNotice(`${newEntry.symbol} saved using ${contractSymbol}.`);
    setSymbol(''); setSelectedStock(null); setContracts([]); setContractSymbol(''); setCandle(null); setMargin(null);
  };

  const checkEndOfDay = useCallback(async () => {
    if (processing.current || indiaTime() < '15:35') return;
    processing.current = true;
    try {
      const today = indiaDate();
      const current = entriesRef.current;
      let changed = false;
      const next = await Promise.all(current.map(async item => {
        if (item.result !== 'Pending' || (item.lastCheckedDate || item.date) >= today) return item;
        let date = addDays(item.lastCheckedDate || item.date, 1);
        let updated = item;
        while (date <= today) {
          if (isWeekend(date)) { date = addDays(date, 1); continue; }
          try {
            const bar = await dailyCandle(item.symbol, date, item.contractSymbol);
            const close = Number(bar.close);
            if (close > 0) updated = { ...updated, lastMarketClose: close, lastMarketCloseDate: date };
            if (item.autoDetectionEnabled === false) { date = addDays(date, 1); continue; }
            const hitSl = Number(bar.low) <= Number(item.sl);
            const hitTp = Number(bar.high) >= Number(item.tp);
            if (hitSl && hitTp) {
              // Daily OHLC cannot reveal which level was reached first. Ask FYERS for 1-minute bars; never guess from the daily candle.
              let firstHit = null, firstHitTimestamp = null;
              try { const intraday = await dailyCandle(item.symbol, date, item.contractSymbol, { stop: item.sl, target: item.tp }); firstHit = intraday.firstHit; firstHitTimestamp = intraday.firstHitTimestamp; } catch { /* Keep the trade pending when intraday order cannot be verified. */ }
              if (!['SL Hit', 'TP Hit'].includes(firstHit)) { date = addDays(date, 1); continue; }
              const result = firstHit;
              const exitPrice = result === 'SL Hit' ? Number(item.sl) : Number(item.tp);
              const realizedPnl = (exitPrice - Number(item.entry)) * Number(item.quantity);
              changed = true;
              return { ...updated, result, exitPrice, realizedPnl, autoDetectionEnabled: false, lastCheckedDate: date, resultDate: date, resultTime: intradayTime(firstHitTimestamp), resultSource: 'FYERS 1-minute candles', resultDetectedAt: new Date().toISOString(), autoDetected: true };
            }
            if (hitSl || hitTp) {
              const result = hitSl ? 'SL Hit' : 'TP Hit';
              const exitPrice = hitSl ? Number(item.sl) : Number(item.tp);
              const realizedPnl = (exitPrice - Number(item.entry)) * Number(item.quantity);
              changed = true;
              return { ...updated, result, exitPrice, realizedPnl, autoDetectionEnabled: false, lastCheckedDate: date, resultDate: date, resultTime: `${indiaTime()} IST`, resultSource: 'FYERS daily candle', resultDetectedAt: new Date().toISOString(), autoDetected: true };
            }
          } catch (candleError) {
            if (!/no .*daily candle|market holiday|no data/i.test(candleError.message || '')) return item;
          }
          date = addDays(date, 1);
        }
        changed = true;
        return { ...updated, lastCheckedDate: today };
      }));
      if (changed) { entriesRef.current = next; onEntriesChange(next); }
    } finally { processing.current = false; }
  }, [onEntriesChange]);

  useEffect(() => {
    checkEndOfDay();
    const timer = window.setInterval(checkEndOfDay, 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [checkEndOfDay]);

  const realized = entries.reduce((sum, item) => sum + (Number(item.realizedPnl) || 0), 0);
  const marginTotal = entries.reduce((sum, item) => sum + (Number(item.marginTotal) || 0), 0);
  const unrealized = pending.reduce((sum, item) => {
    const live = Number(quotes[quoteKey(item)]?.price);
    const ltp = marketOpen ? live : Number(item.lastMarketClose || item.close || item.entry);
    return sum + (ltp > 0 ? (ltp - Number(item.entry)) * Number(item.quantity) : 0);
  }, 0);
  const wins = entries.filter(item => item.result === 'TP Hit' || item.result === 'Win').length;
  const losses = entries.filter(item => item.result === 'SL Hit' || item.result === 'Loss').length;
  const realizedProfit = entries.reduce((sum, item) => sum + Math.max(0, Number(item.realizedPnl) || 0), 0);
  const realizedLoss = entries.reduce((sum, item) => sum + Math.max(0, -(Number(item.realizedPnl) || 0)), 0);
  const totalProfit = realizedProfit + Math.max(0, unrealized);
  const totalLoss = realizedLoss + Math.max(0, -unrealized);
  const totalReturn = totalProfit - totalLoss;
  const totalRoi = marginTotal > 0 ? totalReturn / marginTotal * 100 : 0;
  const profitLossRatio = totalLoss > 0 ? `${(totalProfit / totalLoss).toFixed(2)} : 1` : totalProfit > 0 ? 'No losses' : '—';
  const pnlFor = item => item.result === 'Pending'
    ? (() => { const quote = Number(quotes[quoteKey(item)]?.price); const mark = marketOpen ? quote : Number(item.lastMarketClose || item.close || item.entry); return mark > 0 ? (mark - Number(item.entry)) * Number(item.quantity) : null; })()
    : Number.isFinite(Number(item.realizedPnl)) ? Number(item.realizedPnl) : null;
  const filteredEntries = entries.filter(item => {
    const matchesText = !searchText || `${item.symbol} ${item.name} ${item.contractSymbol}`.toLowerCase().includes(searchText.trim().toLowerCase());
    const matchesStatus = resultFilter === 'all' || (resultFilter === 'pending' ? item.result === 'Pending' : resultFilter === 'wins' ? ['TP Hit', 'Win'].includes(item.result) : ['SL Hit', 'Loss'].includes(item.result));
    return matchesText && matchesStatus && (!historyFrom || item.date >= historyFrom) && (!historyTo || item.date <= historyTo);
  }).sort((a, b) => sortMode === 'oldest' ? a.date.localeCompare(b.date) : sortMode === 'profit' ? (pnlFor(b) ?? -Infinity) - (pnlFor(a) ?? -Infinity) : sortMode === 'loss' ? (pnlFor(a) ?? Infinity) - (pnlFor(b) ?? Infinity) : b.date.localeCompare(a.date));

  const groupedEntries = useMemo(() => {
    const groups = new Map();
    for (const item of filteredEntries) {
      const key = item.date || 'Undated';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    return [...groups.entries()].sort(([a], [b]) => sortMode === 'oldest' ? a.localeCompare(b) : b.localeCompare(a));
  }, [filteredEntries, sortMode]);

  const changeResult = (item, result) => {
    const exitPrice = result === 'TP Hit' || result === 'Win' ? Number(item.tp) : result === 'SL Hit' || result === 'Loss' ? Number(item.sl) : null;
    const realizedPnl = exitPrice ? (exitPrice - Number(item.entry)) * Number(item.quantity) : null;
    const next = entriesRef.current.map(row => row.id === item.id ? { ...row, result, exitPrice, realizedPnl, autoDetectionEnabled: false, autoDetected: false, resultDate: result === 'Pending' ? null : indiaDate(), resultTime: result === 'Pending' ? null : `${indiaTime()} IST`, resultSource: result === 'Pending' ? null : 'Manual update', resultDetectedAt: result === 'Pending' ? null : new Date().toISOString() } : row);
    entriesRef.current = next; onEntriesChange(next);
  };

  const deleteEntry = item => {
    if (!window.confirm(`Delete ${item.symbol} from Weekly Trade?`)) return;
    const next = entriesRef.current.filter(row => row.id !== item.id);
    entriesRef.current = next; onEntriesChange(next);
  };

  const changeFuture = async (item, nextSymbol) => {
    const chosen = item.contracts?.find(contract => contract.symbol === nextSymbol);
    if (!chosen) return;
    try {
      const [result, lastDaily] = await Promise.all([weeklyCandle(item.symbol, indiaDate(), chosen.symbol), latestDailyCandle(item.symbol, chosen.symbol)]);
      const lotSize = Number(chosen.lotSize || result.lotSize);
      const close = Number(result.close);
      const targetProfitAmount = Number(item.targetProfitAmount) > 0 ? Number(item.targetProfitAmount) : 15000;
      const target = Number((close + targetProfitAmount / lotSize).toFixed(2));
      const estimate = await api('/fyers/futures-margin-estimate', { method: 'POST', body: JSON.stringify({ symbol: item.symbol, contractSymbol: chosen.symbol, side: 'Buy' }) }).catch(() => null);
      const next = entriesRef.current.map(row => row.id === item.id ? { ...row, contractSymbol: chosen.symbol, expiryDate: chosen.expiryDate || chosen.expiry, entry: close, close, high: Number(result.high), low: Number(result.low), sl: row.stopLossMode === 'manual' && Number(row.sl) > 0 && Number(row.sl) < close ? Number(row.sl) : Number(result.low), stopLossMode: row.stopLossMode === 'manual' && Number(row.sl) > 0 && Number(row.sl) < close ? 'manual' : 'weeklyLow', tp: target, targetProfitAmount, lotSize, quantity: lotSize, marginPerLot: Number(estimate?.marginPerLot) || null, marginTotal: Number(estimate?.marginPerLot) || null, result: 'Pending', exitPrice: null, realizedPnl: null, autoDetectionEnabled: true, lastCheckedDate: result.weekEnd || result.date, lastMarketClose: Number(lastDaily?.close || close), lastMarketCloseDate: lastDaily?.date || result.weekEnd || result.date, autoDetected: false, resultDate: null, resultTime: null, resultSource: null, resultDetectedAt: null, date: result.weekEnd || result.date, weekStart: result.weekStart, weekEnd: result.weekEnd || result.date, candleInterval: '1W' } : row);
      entriesRef.current = next; onEntriesChange(next);
    } catch (changeError) { setError(changeError.message || 'Could not load data for that futures expiry.'); }
  };

  const refreshWeeklySetup = item => changeFuture(item, item.contractSymbol);

  useEffect(() => {
    entries.filter(item => item.result === 'Pending' && item.candleInterval !== '1W' && item.contractSymbol && !legacyRefreshAttempts.current.has(item.id)).forEach(item => {
      legacyRefreshAttempts.current.add(item.id);
      refreshWeeklySetup(item);
    });
  }, [entries]);

  async function exportData(range = {}) {
    if (range.from && range.to && range.from > range.to) { setError('The start date must be on or before the end date.'); return; }
    setDownloadBusy(true); setError('');
    try {
      const rows = entries.filter(item => (!range.from || item.date >= range.from) && (!range.to || item.date <= range.to));
      const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[ch]);
      const cols = '<Column ss:Width="105"/><Column ss:Width="135"/><Column ss:Width="250"/><Column ss:Width="115"/><Column ss:Width="115"/><Column ss:Width="115"/><Column ss:Width="125"/><Column ss:Width="120"/><Column ss:Width="85"/><Column ss:Width="115"/><Column ss:Width="165"/><Column ss:Width="115"/><Column ss:Width="100"/><Column ss:Width="165"/><Column ss:Width="130"/><Column ss:Width="130"/><Column ss:Width="110"/><Column ss:Width="100"/>';
      const headers = ['Trade date', 'Symbol', 'Future contract', 'Entry', 'Target', 'Stop loss', 'Target profit goal', 'Stop basis', 'Quantity', 'Result', 'Setup recorded (IST)', 'Outcome date', 'Outcome time', 'Outcome source', 'Margin invested', 'Realized P&L', 'Unrealized P&L', 'ROI on margin'];
      const head = '<Row ss:StyleID="Header" ss:Height="30">' + headers.map(value => `<Cell ss:StyleID="Header"><Data ss:Type="String">${esc(value)}</Data></Cell>`).join('') + '</Row>';
      const body = rows.map(item => { const quote = Number(quotes[quoteKey(item)]?.price); const mark = marketOpen ? quote : Number(item.lastMarketClose || item.close || item.entry); const upnl = item.result === 'Pending' && mark > 0 ? (mark - Number(item.entry)) * Number(item.quantity) : ''; const pnl = item.result === 'Pending' ? upnl : Number(item.realizedPnl); const roi = Number(item.marginTotal) > 0 && Number.isFinite(pnl) ? pnl / Number(item.marginTotal) : ''; const values = [item.date, item.symbol, item.contractSymbol, item.entry, item.tp, item.sl, Number(item.targetProfitAmount) || 15000, item.stopLossMode === 'manual' ? 'Manual override' : 'FYERS weekly low', item.quantity, item.result, readableDateTime(item.orderPlacedAt || item.createdAt), item.resultDate || '', item.resultTime || '', item.resultSource || '', item.marginTotal ?? '', item.realizedPnl ?? '', upnl, roi]; return '<Row ss:Height="25">' + values.map((value, index) => { const type = typeof value === 'number' && Number.isFinite(value) ? 'Number' : 'String'; const style = index === 0 || index === 11 ? 'Date' : [3,4,5,6,14,15,16].includes(index) ? 'Money' : index === 8 ? 'Qty' : index === 17 ? 'Percent' : 'Default'; const cellValue = type === 'Number' ? String(Number(value.toFixed(4))) : esc(value); return `<Cell ss:StyleID="${style}"><Data ss:Type="${type}">${cellValue}</Data></Cell>`; }).join('') + '</Row>'; }).join('');
      const styles = '<Styles><Style ss:ID="Default"><Font ss:FontName="Aptos" ss:Size="11" ss:Color="#243247"/><Alignment ss:Vertical="Center"/></Style><Style ss:ID="Header"><Font ss:FontName="Aptos Display" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#263B63" ss:Pattern="Solid"/><Alignment ss:Vertical="Center"/></Style><Style ss:ID="Date"><NumberFormat ss:Format="dd-mmm-yyyy"/><Alignment ss:Vertical="Center"/></Style><Style ss:ID="Money"><NumberFormat ss:Format="#,##0.00;[Red]-#,##0.00"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/></Style><Style ss:ID="Qty"><NumberFormat ss:Format="#,##0"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/></Style><Style ss:ID="Percent"><NumberFormat ss:Format="0.00%"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/></Style></Styles>';
      const xml = '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' + styles + '<Worksheet ss:Name="Weekly Trade"><Table>' + cols + head + body + '</Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><FreezePanes/><FrozenNoSplit/><SplitHorizontal>1</SplitHorizontal><TopRowBottomPane>1</TopRowBottomPane><ActivePane>2</ActivePane></WorksheetOptions></Worksheet></Workbook>';
      const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8' }); const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = range.from || range.to ? `RECORD-weekly-${range.from || 'start'}-to-${range.to || 'latest'}.xls` : `RECORD-weekly-trade-${indiaDate()}.xls`; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1200);
    } catch (downloadError) { setError(downloadError.message || 'Could not create the spreadsheet.'); }
    finally { setDownloadBusy(false); }
  }

  return <div className="weekly-trade-page">
    <header className="page-head"><div><span className="eyebrow">WORKSPACE · FUTURES JOURNAL</span><h1>Weekly Trade</h1><p>Add a stock to load the latest completed FYERS weekly futures candle. Choose your target profit; entry and stop default to the weekly close and low.</p></div><span className="weekly-live-pill"><i/>FYERS futures</span></header>
    <section className="weekly-stats" aria-label="Weekly trade totals">
      <article><span><Wallet size={17}/> Total margin invested</span><b>{money(marginTotal)}</b><small>{entries.length} futures · captured one-lot margin</small></article>
      <article><span><TrendingUp size={17}/> Total profit</span><b className="positive">{money(totalProfit)}</b><small>Realized {money(realizedProfit)} · open {money(Math.max(0, unrealized))}</small></article>
      <article><span><TrendingDown size={17}/> Total loss</span><b className="negative">{money(totalLoss)}</b><small>Realized {money(realizedLoss)} · open {money(Math.min(0, unrealized))}</small></article>
      <article><span><Activity size={17}/> Net return</span><b className={totalReturn < 0 ? 'negative' : 'positive'}>{money(totalReturn)}</b><small>Realized {money(realized)} · unrealized {money(unrealized)}</small></article>
      <article><span><TrendingUp size={17}/> Return on margin · ROI</span><b className={totalRoi < 0 ? 'negative' : 'positive'}>{totalRoi.toFixed(2)}%</b><small>Net return ÷ total margin</small></article>
      <article><span><Activity size={17}/> Profit / loss ratio</span><b className="weekly-ratio-value"><i>{totalProfit > 0 ? money(totalProfit) : '₹0.00'}</i><em> / </em><strong>{totalLoss > 0 ? money(totalLoss) : '₹0.00'}</strong></b><small>{profitLossRatio} · profit compared with loss</small></article>
      <article><span><Check size={17}/> Trades and results</span><b>{entries.length} <small>trades</small></b><small>{wins} wins · {losses} losses · {pending.length} pending</small></article>
      <article><span><TrendingDown size={17}/> Unrealized P&amp;L</span><b className={unrealized < 0 ? 'negative' : unrealized > 0 ? 'positive' : ''}>{money(unrealized)}</b><small>{marketOpen ? 'Live futures price · open positions' : 'Last FYERS close · open positions'}</small></article>
    </section>

    <section className="panel weekly-add-card"><div className="weekly-section-heading"><span className="weekly-icon"><Plus size={20}/></span><div><h2>Add a weekly trade</h2><p>Entry uses the completed weekly close. Choose a rupee profit goal and we calculate target points from the futures lot size.</p></div></div>
      <label className="weekly-symbol-label">Stock name / symbol</label>
      <StockAutocomplete value={symbol} onChange={event => { requestRef.current += 1; setLoading(false); setSymbol(event.target.value); setSelectedStock(null); setContracts([]); setContractSymbol(''); setCandle(null); setMargin(null); setManualStopLoss(''); setError(''); setNotice(''); }} onSelect={chooseStock} placeholder="Search and select a stock" aria-label="Search a stock for weekly futures"/>
      {selectedStock && <div className="weekly-contract-picker"><label><span>FYERS futures contract</span><select value={contractSymbol} onChange={event => { setContractSymbol(event.target.value); setCandle(null); setMargin(null); }}><option value="">Choose contract</option>{contracts.map(contract => <option key={contract.symbol} value={contract.symbol}>{contract.expiryDate || contract.expiry || 'Expiry'} · {contract.symbol} · Lot {quantity(contract.lotSize)}</option>)}</select></label><button className="btn subtle" type="button" disabled={loading || marginLoading} onClick={() => contracts.find(item => item.symbol === contractSymbol) && loadCandle(selectedStock, contracts.find(item => item.symbol === contractSymbol))}><RefreshCw size={15}/> Refresh FYERS</button></div>}
      {selectedStock && <div className="weekly-target-controls"><div className="weekly-target-choice"><div><b>Target profit goal</b><small>Target points = amount ÷ one-lot size</small></div><div className="weekly-target-presets" role="group" aria-label="Choose target profit amount">{[['5000','₹5,000'],['10000','₹10,000'],['15000','₹15,000'],['custom','Custom']].map(([value,label])=><button key={value} type="button" className={targetPreset===value?'active':''} aria-pressed={targetPreset===value} onClick={()=>setTargetPreset(value)}>{label}</button>)}</div>{targetPreset==='custom'&&<label className="weekly-custom-target">Custom target amount (₹)<input type="number" min="1" step="1" value={customTargetAmount} onChange={event=>setCustomTargetAmount(event.target.value)} placeholder="Enter profit amount"/></label>}</div><label className="weekly-stop-override">Stop-loss override <span>Optional · blank uses FYERS weekly low ({candle?price(candle.low):'loading'})</span><input type="number" min="0.01" step="0.05" value={manualStopLoss} onChange={event=>setManualStopLoss(event.target.value)} placeholder={candle?`Weekly low ${Number(candle.low).toFixed(2)}`:'Uses weekly candle low'}/></label></div>}
      {loading && <p className="weekly-loading"><RefreshCw size={15} className="spin"/> Finding the latest completed weekly futures candle…</p>}
      {error && <p className="weekly-message error" role="alert"><AlertCircle size={15}/>{error}</p>}
      {notice && <p className="weekly-message info" role="status"><Info size={15}/>{notice}</p>}
      {candle && <div className="weekly-preview"><div className="weekly-preview-top"><div><span className="eyebrow">LATEST COMPLETED · 1 WEEK CANDLE</span><h3>{selectedStock.name} <small>{selectedStock.symbol}</small></h3><p>{candle.contractSymbol} · week ending {readableDate(candle.weekEnd || candle.date)} · lot {quantity(candle.lotSize)}</p></div><span className="weekly-source-badge"><Check size={14}/> FYERS 1W</span></div>
        <div className="weekly-level-grid"><div><small>Entry · weekly close</small><b>{price(candle.close)}</b></div><div><small>Stop loss · {manualStopLoss.trim()!==''?'manual override':'weekly low'}</small><b className="negative">{price(effectiveStopLoss)}</b></div><div><small>Target · {money(targetProfitAmount)} ÷ lot size</small><b className="positive">{price(calculatedTarget)}</b><small>{price(targetPerLot)} target points</small></div><div><small>Weekly high</small><b>{price(candle.high)}</b></div></div>
        {Number(manualStopLoss)>0&&effectiveStopLoss>=Number(candle.close)&&<p className="weekly-message error" role="alert"><AlertCircle size={15}/> Stop loss must be below the weekly closing entry.</p>}
        {!(targetProfitAmount>0)&&<p className="weekly-message error" role="alert"><AlertCircle size={15}/> Enter a target amount greater than zero.</p>}
        <div className="weekly-preview-bottom"><span><Wallet size={15}/>{marginLoading ? 'Checking FYERS margin…' : margin ? `${money(margin.marginPerLot)} margin for 1 lot` : 'Margin estimate unavailable'}</span><button className="btn primary" type="button" disabled={!(targetProfitAmount>0&&effectiveStopLoss>0&&effectiveStopLoss<Number(candle.close))} onClick={saveSetup}><Plus size={16}/> Add weekly trade</button></div>
      </div>}
    </section>

    <section className="panel weekly-download-card"><div><span className="weekly-icon"><Download size={19}/></span><div><h2>Download data</h2><p>Formatted spreadsheet for all weekly trades or a custom date range.</p></div></div><button className="btn primary" type="button" disabled={downloadBusy} onClick={() => exportData()}><FileSpreadsheet size={16}/>{downloadBusy ? 'Preparing…' : 'Download all data'}</button><div className="weekly-date-range"><b>Custom dates</b><label>From<input type="date" value={downloadFrom} onChange={event => setDownloadFrom(event.target.value)}/></label><label>To<input type="date" value={downloadTo} onChange={event => setDownloadTo(event.target.value)}/></label><button className="btn subtle" type="button" disabled={downloadBusy || (!downloadFrom && !downloadTo)} onClick={() => exportData({ from: downloadFrom, to: downloadTo })}><Download size={15}/> Download selected dates</button></div></section>

    <section className="weekly-records-section"><header className="weekly-records-heading"><div><span className="eyebrow">YOUR FUTURES JOURNAL</span><h2>Weekly trade records</h2><p>{entries.length} saved · daily FYERS candles are checked after 3:35 PM IST while this page is available.</p></div><span className="weekly-count">{pending.length} open</span></header>
      {entries.length > 0 && <div className="weekly-history-tools"><label className="weekly-history-search"><Search size={16}/><input value={searchText} onChange={event => setSearchText(event.target.value)} placeholder="Search symbol, name or contract" aria-label="Search weekly trades"/></label><label><Filter size={15}/><select value={resultFilter} onChange={event => setResultFilter(event.target.value)} aria-label="Filter by result"><option value="all">All results</option><option value="pending">Pending</option><option value="wins">Wins</option><option value="losses">Losses</option></select></label><label>From<input type="date" value={historyFrom} onChange={event => setHistoryFrom(event.target.value)}/></label><label>To<input type="date" value={historyTo} onChange={event => setHistoryTo(event.target.value)}/></label><label>Sort<select value={sortMode} onChange={event => setSortMode(event.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="profit">Highest P&amp;L</option><option value="loss">Lowest P&amp;L</option></select></label><button type="button" className="btn subtle" onClick={() => { setSearchText(''); setResultFilter('all'); setHistoryFrom(''); setHistoryTo(''); setSortMode('newest'); }}>Clear filters</button></div>}
      {entries.length ? filteredEntries.length ? <div className="weekly-record-days">{groupedEntries.map(([date, dayEntries]) => <section className="weekly-date-group" key={date}><header><b>{readableDate(date)}</b><span>{dayEntries.length} {dayEntries.length === 1 ? 'trade' : 'trades'}</span></header><div className="weekly-record-list">{dayEntries.map(item => {
        const quote = quotes[quoteKey(item)]; const quoteTime = Number(quote?.timestamp || 0); const quoteFresh = quote?.contractSymbol === item.contractSymbol && quoteTime > 0 && Date.now() - quoteTime * 1000 < 45000; const livePrice = quoteFresh ? Number(quote.price) : 0; const fallbackPrice = Number(item.lastMarketClose || item.close || item.entry); const ltp = marketOpen ? (livePrice > 0 ? livePrice : null) : (fallbackPrice > 0 ? fallbackPrice : null); const isOpen = expanded.has(item.id); const unrealizedPnl = item.result === 'Pending' && ltp > 0 ? (ltp - Number(item.entry)) * Number(item.quantity) : null; const pnl = item.result === 'Pending' ? unrealizedPnl : Number(item.realizedPnl); const distance = level => ltp > 0 ? { points: Math.abs(level - ltp), percent: Math.abs(level - ltp) / ltp * 100, reached: (level === Number(item.tp) && ltp >= level) || (level === Number(item.sl) && ltp <= level) } : null;
        const tpDistance = distance(Number(item.tp)), slDistance = distance(Number(item.sl));
        return <article className={`weekly-record ${isOpen ? 'expanded' : ''}`} key={item.id}><div className="weekly-record-main"><button className="weekly-record-title" type="button" onClick={() => setExpanded(current => { const next = new Set(current); next.has(item.id) ? next.delete(item.id) : next.add(item.id); return next; })}><span className="weekly-symbol-mark">{item.symbol.slice(0,1)}</span><span><b>{item.symbol}</b><small>{item.name} · week ended {readableDate(item.weekEnd || item.date)}</small><small className="weekly-contract-label">{item.contractSymbol} · {item.candleInterval === '1W' ? '1W' : 'legacy setup'}</small></span><ChevronDown size={17}/></button><div className="weekly-record-level"><small>Weekly close entry / {money(Number(item.targetProfitAmount) || 15000)} target goal / {item.stopLossMode === 'manual' ? 'custom stop' : 'weekly low stop'}</small><b>{price(item.entry)} <i>/</i> {price(item.tp)} <i>/</i> {price(item.sl)}</b><small>{quantity(item.lotSize)} units · {item.expiryDate || 'Futures'}</small></div><div className="weekly-record-price"><small>{item.result === 'Pending' ? marketOpen ? (livePrice > 0 ? 'Live futures price' : 'Waiting for live futures quote') : `Last daily close · ${readableDate(item.lastMarketCloseDate || item.date)}` : `Exit · ${readableDate(item.resultDate || item.date)}`}</small><b>{item.result === 'Pending' ? (ltp ? price(ltp) : '—') : price(item.exitPrice)}</b><span className={pnl > 0 ? 'positive' : pnl < 0 ? 'negative' : ''}>{pnl === null || !Number.isFinite(pnl) ? 'Waiting for current quote' : money(pnl)}</span></div><span className={`weekly-result-badge ${item.result === 'Pending' ? 'pending' : item.result.includes('SL') || item.result === 'Loss' ? 'loss' : 'win'}`}>{item.result}</span><div className="weekly-record-actions"><button type="button" className="icon-btn" title="Open details" onClick={() => setExpanded(current => new Set(current).add(item.id))}><Info size={16}/></button><button type="button" className="icon-btn danger" title="Delete weekly trade" onClick={() => deleteEntry(item)}><Trash2 size={16}/></button></div></div>
          {isOpen && <div className="weekly-detail-panel"><div className="weekly-detail-contract"><label>Futures contract<select value={item.contractSymbol} disabled={item.result !== 'Pending'} onChange={event => changeFuture(item, event.target.value)}>{(item.contracts || [{ symbol: item.contractSymbol, expiryDate: item.expiryDate, lotSize: item.lotSize }]).map(contract => <option key={contract.symbol} value={contract.symbol}>{contract.expiryDate || contract.expiry || 'Expiry'} · {contract.symbol}</option>)}</select></label><button type="button" className="btn subtle" disabled={item.result !== 'Pending'} onClick={() => refreshWeeklySetup(item)}><RefreshCw size={15}/> Refresh weekly candle</button><button type="button" className="text-btn" onClick={() => setExpanded(current => { const next = new Set(current); next.delete(item.id); return next; })}><X size={15}/> Close details</button></div><div className="weekly-summary-cards" aria-live="polite"><div className="weekly-summary-flip"><div className={levelsFlip?'weekly-summary-face is-hidden':'weekly-summary-face'}><small>TAKE PROFIT · {money(Number(item.targetProfitAmount) || 15000)} GOAL</small><b className="positive">{price(item.tp)}</b><span>{price(Number(item.tp)-Number(item.entry))} points above entry</span></div><div className={levelsFlip?'weekly-summary-face':'weekly-summary-face is-hidden'}><small>STOP LOSS · {item.stopLossMode === 'manual' ? 'CUSTOM' : 'WEEKLY LOW'}</small><b className="negative">{price(item.sl)}</b><span>{price(Number(item.entry)-Number(item.sl))} points below entry</span></div></div><div className="weekly-summary-card"><small>TOTAL INVESTMENT · FYERS MARGIN</small><b>{Number(item.marginTotal)>0?money(item.marginTotal):'—'}</b><span>{quantity(item.quantity)} units · Margin</span></div><div className="weekly-summary-card"><small>TOTAL RETURN · {item.result==='Pending'?'LIVE / LAST CLOSE':'REALIZED'}</small><b className={pnl>0?'positive':pnl<0?'negative':''}>{pnl===null||!Number.isFinite(pnl)?'—':money(pnl)}</b><span>ROI {pnl===null||!Number.isFinite(pnl)||!(Number(item.marginTotal)>0)?'—':(pnl/Number(item.marginTotal)*100).toFixed(2)+'%'}</span></div><div className="weekly-summary-card"><small>TOTAL BALANCE · INVESTMENT + P/L</small><b className={pnl>0?'positive':pnl<0?'negative':''}>{Number(item.marginTotal)>0&&pnl!==null&&Number.isFinite(pnl)?money(Number(item.marginTotal)+pnl):'—'}</b><span>Capital plus current return</span></div></div><div className="weekly-timeline"><div><i className="recorded"/><span><b>Setup recorded</b><small>{readableDateTime(item.orderPlacedAt || item.createdAt)}</small></span></div><div><i className="candle"/><span><b>FYERS 1W source candle</b><small>{readableDate(item.weekEnd || item.date)} · {item.contractSymbol}</small></span></div><div className={item.result === 'Pending' ? 'is-pending' : item.result.includes('SL') || item.result === 'Loss' ? 'is-loss' : 'is-win'}><i/><span><b>{item.result === 'Pending' ? 'Outcome pending' : `${item.result} · ${item.resultSource || (item.autoDetected ? 'FYERS daily candle' : 'Manual update')}`}</b><small>{item.result === 'Pending' ? 'No TP/SL outcome recorded yet' : `${readableDate(item.resultDate || item.date)} · ${item.resultTime || readableDateTime(item.resultDetectedAt)}`}</small></span></div></div><p className="weekly-timeline-note">Entry, stop, and target come from the completed weekly candle. TP/SL monitoring checks each daily candle after market close; daily candles confirm the hit date but cannot show the exact intraday touch time.</p><div className="weekly-detail-grid"><span><small>Weekly high / low / close</small><b>{price(item.high)} / {price(item.low)} / {price(item.close)}</b></span><span><small>Daily close used for latest mark</small><b>{price(item.lastMarketClose)} · {readableDate(item.lastMarketCloseDate)}</b></span><span><small>Target profit goal · one lot</small><b>{money(Number(item.targetProfitAmount) || 15000)} · {price(Number(item.tp) - Number(item.entry))} points</b></span><span><small>Stop-loss basis</small><b>{item.stopLossMode === 'manual' ? 'Manual override' : 'FYERS weekly candle low'} · {price(item.sl)}</b></span><span><small>Target distance from current price</small><b>{tpDistance ? `${tpDistance.reached ? 'Reached' : price(tpDistance.points)} · ${tpDistance.percent.toFixed(2)}%` : 'Waiting for quote'}</b></span><span><small>Stop distance from current price</small><b>{slDistance ? `${slDistance.reached ? 'Reached' : price(slDistance.points)} · ${slDistance.percent.toFixed(2)}%` : 'Waiting for quote'}</b></span><span><small>Auto EOD detection</small><b>{item.autoDetectionEnabled ? 'On · checks after market close' : 'Off · manual result'}</b></span><span><small>Trade P&amp;L</small><b className={pnl > 0 ? 'positive' : pnl < 0 ? 'negative' : ''}>{pnl === null || !Number.isFinite(pnl) ? 'Unavailable' : money(pnl)}</b></span><span><small>ROI on margin</small><b className={pnl > 0 ? 'positive' : pnl < 0 ? 'negative' : ''}>{pnl === null || !Number.isFinite(pnl) || !Number(item.marginTotal) ? 'Unavailable' : `${(pnl / Number(item.marginTotal) * 100).toFixed(2)}%`}</b></span></div><div className="weekly-detail-actions"><label>Set result<select value={item.result} onChange={event => changeResult(item, event.target.value)}><option value="Pending">Pending</option><option value="TP Hit">TP Hit · Win</option><option value="SL Hit">SL Hit · Loss</option></select></label>{item.autoDetected && <p><Check size={14}/> Automatically marked from FYERS daily high/low. Editing disables automatic checks.</p>}</div></div>}
        </article>;
      })}</div></section>)}</div> : <div className="panel weekly-empty"><span className="weekly-icon"><Search size={21}/></span><h3>No matching weekly trades</h3><p>Try a different search, date range, or result filter.</p></div> : <div className="panel weekly-empty"><span className="weekly-icon"><CalendarDays size={21}/></span><h3>No weekly trades yet</h3><p>Search a stock above to load its latest completed future candle and one-lot FYERS margin.</p></div>}
    </section>
  </div>;
}
