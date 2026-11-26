import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowUpRight, BarChart3, BookOpen, CalendarDays, CalendarPlus, Check, ChevronDown, Download, Plus, RefreshCw, Search, X, Share2, FileUp, CalendarOff, ImagePlus } from 'lucide-react';
import { api } from '../../services/api.js';
import StockCard from './components/StockCard.jsx';
import StockQuickAdd from './components/StockQuickAdd.jsx';
import WatchlistCard from './components/WatchlistCard.jsx';
import WatchlistFilters from './components/WatchlistFilters.jsx';
import { dayForDate, displayDate, localDate, STOCK_STATUSES, TRADING_TYPES } from './constants.js';
import { calculateRecordedStockPnl } from '../../utils/calendarPerformance.js';
import { indiaDate, nextTradingDate, shiftDateOnly } from '../../utils/trading.js';
import './watchlist.css';

const emptyFilters = { search: '', type: '', date: '', from: '', to: '', marker: '', status: '', sort: 'date-desc' };
const errorText = error => error instanceof Error ? error.message : 'Something went wrong.';
const shiftDate = (value, days) => shiftDateOnly(value, days);
const csvCell = value => `"${String(value ?? '').replaceAll('"', '""')}"`;

export default function WatchlistDashboard({ pro, strategies, trades, onRecordTrade, onOpenLibrary, initialAction, onActionHandled }) {
  const [watchlists, setWatchlists] = useState([]);
  const [liveDate, setLiveDate] = useState(localDate());
  const [todayItems, setTodayItems] = useState([]);
  const [todayLoading, setTodayLoading] = useState(false);
  const [workspace, setWorkspace] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [outcomeEntry, setOutcomeEntry] = useState(null);
  const [outcomeSaving, setOutcomeSaving] = useState(false);
  const [filters, setFilters] = useState(emptyFilters);
  const [showCreate, setShowCreate] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const [library, setLibrary] = useState([]);
  const [selectedLibrary, setSelectedLibrary] = useState([]);
  const [bulkText, setBulkText] = useState('');
  const [photoDraft, setPhotoDraft] = useState(null);
  const [form, setForm] = useState({ name: '', tradingDate: localDate(), tradingType: 'Intraday', description: '' });
  const [shareScope, setShareScope] = useState('day');
  const [shareBusy, setShareBusy] = useState(false);
  const [holidayDate, setHolidayDate] = useState(shiftDate(localDate(), 1));
  const [marketDays, setMarketDays] = useState([]);

  useEffect(() => () => { if (photoDraft?.url) URL.revokeObjectURL(photoDraft.url); }, [photoDraft?.url]);

  useEffect(() => {
    const timer = window.setInterval(() => setLiveDate(localDate()), 30000);
    return () => window.clearInterval(timer);
  }, []);


  const loadWatchlists = useCallback(async () => {
    setError('');
    setLoading(true);
    try {
      const result = await api('/watchlists');
      setWatchlists(result.watchlists);
    } catch (loadError) {
      setError(errorText(loadError));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadWorkspace = useCallback(async id => {
    setWorkspaceLoading(true);
    setError('');
    try {
      const result = await api(`/watchlists/${id}`);
      setWorkspace(result.watchlist);
      setItems(result.items);
    } catch (loadError) {
      setError(errorText(loadError));
      setWorkspace(null);
    } finally {
      setWorkspaceLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWatchlists();
    api('/market-days').then(result => setMarketDays(result.days || [])).catch(() => {});
  }, [loadWatchlists]);

  useEffect(() => {
    let cancelled = false;
    async function loadTodayItems() {
      const todaysLists = watchlists.filter(list => list.tradingDate === liveDate);
      if (!todaysLists.length) { setTodayItems([]); return; }
      setTodayLoading(true);
      try {
        const workspaces = await Promise.all(todaysLists.map(list => api(`/watchlists/${list._id}`)));
        if (!cancelled) setTodayItems(workspaces.flatMap(result => result.items.map(item => ({
          ...item, watchlistId: result.watchlist._id, watchlistName: result.watchlist.name,
          tradingDate: result.watchlist.tradingDate, day: result.watchlist.day,
          tradingType: result.watchlist.tradingType
        }))));
      } catch (loadError) {
        if (!cancelled) setError(errorText(loadError));
      } finally {
        if (!cancelled) setTodayLoading(false);
      }
    }
    loadTodayItems();
    return () => { cancelled = true; };
  }, [watchlists, liveDate]);

  useEffect(() => {
    const refresh = () => {
      loadWatchlists();
      if (workspace?._id) loadWorkspace(workspace._id);
    };
    window.addEventListener('record:watchlists-refresh', refresh);
    return () => window.removeEventListener('record:watchlists-refresh', refresh);
  }, [loadWatchlists, loadWorkspace, workspace?._id]);

  const filteredWatchlists = useMemo(() => {
    const search = filters.search.trim().toLowerCase();
    const result = watchlists.filter(list => {
      if (filters.type && list.tradingType !== filters.type) return false;
      if (!pro && filters.date && list.tradingDate !== filters.date) return false;
      if (pro && filters.from && list.tradingDate < filters.from) return false;
      if (pro && filters.to && list.tradingDate > filters.to) return false;
      if (pro && filters.marker && !list.markers?.includes(filters.marker)) return false;
      if (pro && filters.status && list.status !== filters.status) return false;
      if (search && ![list.name, list.tradingDate, ...(list.symbols || [])].some(value => String(value).toLowerCase().includes(search))) return false;
      return true;
    });
    const sorters = {
      'date-asc': (a, b) => a.tradingDate.localeCompare(b.tradingDate) || a.name.localeCompare(b.name),
      'created-desc': (a, b) => b.createdAt.localeCompare(a.createdAt),
      'stocks-desc': (a, b) => b.stockCount - a.stockCount
    };
    return result.sort(sorters[filters.sort] || ((a, b) => b.tradingDate.localeCompare(a.tradingDate) || b.createdAt.localeCompare(a.createdAt)));
  }, [filters, pro, watchlists]);

  async function createWatchlist(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const result = await api('/watchlists', { method: 'POST', body: JSON.stringify(form) });
      setWatchlists(current => [result.watchlist, ...current]);
      setForm({ name: '', tradingDate: localDate(), tradingType: 'Intraday', description: '' });
      setShowCreate(false);
      setWorkspace(result.watchlist);
      setItems([]);
    } catch (saveError) {
      setError(errorText(saveError));
    } finally {
      setSaving(false);
    }
  }


  async function createTomorrowWatchlist() {
    let currentMarketDays = marketDays;
    try {
      const result = await api('/market-days');
      currentMarketDays = result.days || [];
      setMarketDays(currentMarketDays);
    } catch {
      // Use the last loaded account calendar if the refresh is temporarily unavailable.
    }
    const holidaySet = new Set(currentMarketDays.filter(day => day.isHoliday).map(day => day.date));
    const tomorrow = nextTradingDate(liveDate, [...holidaySet]);
    const existing = watchlists.find(list => list.tradingDate === tomorrow && ["Tomorrow's Stocks", "Next Trading Day's Stocks", "Today's Stocks"].includes(list.name) && list.tradingType === 'Intraday');
    if (existing) {
      await loadWorkspace(existing._id);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const result = await api('/watchlists', {
        method: 'POST',
        body: JSON.stringify({ name: "Next Trading Day's Stocks", tradingDate: tomorrow, tradingType: 'Intraday', description: 'Stocks selected for the next trading day. Results become editable on the trading date.' })
      });
      setWatchlists(current => [result.watchlist, ...current]);
      await loadWorkspace(result.watchlist._id);
    } catch (createError) {
      setError(errorText(createError));
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (!initialAction || loading) return;
    async function runInitialAction() {
      if (initialAction.action === 'tomorrow') {
        await createTomorrowWatchlist();
      } else if (initialAction.action === 'today') {
        document.getElementById('today-stocks')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      onActionHandled?.(initialAction.requestId);
    }
    runInitialAction();
  }, [initialAction, loading]);

  async function createShare(scope, list = null) {
    setShareBusy(true); setError('');
    try {
      const payload = list ? { scope: 'watchlist', watchlistId: list._id } : (() => {
        let start = liveDate, end = liveDate;
        if (scope === 'week') {
          const date = new Date(`${liveDate}T12:00:00`); const weekday = (date.getDay() + 6) % 7;
          start = shiftDate(liveDate, -weekday); end = shiftDate(start, 6);
        } else if (scope === 'month') {
          start = `${liveDate.slice(0,7)}-01`;
          const date = new Date(`${start}T12:00:00`); date.setMonth(date.getMonth()+1); date.setDate(0);
          end = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
        }
        return { scope, startDate: start, endDate: end };
      })();
      const result = await api('/shares', { method: 'POST', body: JSON.stringify(payload) });
      try { await navigator.clipboard.writeText(result.url); } catch {}
      window.prompt('Share this read-only RECORD link:', result.url);
    } catch (shareError) { setError(errorText(shareError)); }
    finally { setShareBusy(false); }
  }

  async function toggleMarketHoliday() {
    const existing = marketDays.find(day => day.date === holidayDate && day.isHoliday);
    try {
      await api(`/market-days/${holidayDate}`, { method: 'PUT', body: JSON.stringify({ isHoliday: !existing, note: 'User-marked market holiday' }) });
      const result = await api('/market-days'); setMarketDays(result.days || []);
      setError('');
    } catch (holidayError) { setError(errorText(holidayError)); }
  }

  async function importStocksFile(file) {
    if (!file || !workspace) return;
    setSaving(true); setError('');
    try {
      let payload;
      if (file.name.toLowerCase().endsWith('.pdf')) {
        const base64 = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1] || ''); reader.onerror = reject; reader.readAsDataURL(file); });
        payload = { format: 'pdf', base64 };
      } else {
        payload = { format: 'csv', text: await file.text() };
      }
      const result = await api(`/watchlists/${workspace._id}/import`, { method: 'POST', body: JSON.stringify(payload) });
      await loadWorkspace(workspace._id); await loadWatchlists();
      setError(`Import complete: ${result.imported} added, ${result.skipped} duplicates skipped.`);
    } catch (importError) { setError(errorText(importError)); }
    finally { setSaving(false); }
  }

  async function selectStockPhoto(file) {
    if (!file || !workspace) return;
    if (!file.type.startsWith('image/')) { setError('Choose a photo image to continue.'); return; }
    if (file.size > 12 * 1024 * 1024) { setError('Choose a photo smaller than 12 MB.'); return; }
    const url = URL.createObjectURL(file);
    setPhotoDraft({ url, name: file.name, text: '', recognizing: false, message: 'Review the image and enter one stock symbol per line.' });
    if (!('TextDetector' in window) || typeof createImageBitmap !== 'function') return;
    setPhotoDraft(current => current?.url === url ? { ...current, recognizing: true, message: 'Reading text from the photo…' } : current);
    try {
      const bitmap = await createImageBitmap(file);
      const detector = new window.TextDetector();
      const blocks = await detector.detect(bitmap);
      bitmap.close?.();
      const text = blocks.map(block => block.rawValue?.trim()).filter(Boolean).join('\n');
      setPhotoDraft(current => current?.url === url ? { ...current, text, recognizing: false, message: text ? 'Text detected. Review symbols before adding them.' : 'No stock symbols were detected. Enter them below to continue.' } : current);
    } catch {
      setPhotoDraft(current => current?.url === url ? { ...current, recognizing: false, message: 'Text recognition is unavailable in this browser. Enter the symbols shown in the image below.' } : current);
    }
  }

  async function importPhotoStocks() {
    if (!photoDraft?.text.trim() || !workspace) return;
    const rows = photoDraft.text.split(/[\r\n,;]+/).map(line => line.trim()).filter(Boolean).map(line => {
      const [symbol, ...name] = line.split('|').map(value => value.trim());
      return `${csvCell(symbol)},${csvCell(name.join(' '))}`;
    });
    setSaving(true); setError('');
    try {
      const result = await api(`/watchlists/${workspace._id}/import`, { method: 'POST', body: JSON.stringify({ format: 'csv', text: `Symbol,Stock Name\n${rows.join('\n')}` }) });
      await loadWorkspace(workspace._id); await loadWatchlists();
      setPhotoDraft(null);
      setError(`Photo import complete: ${result.imported} added, ${result.skipped} duplicates skipped.`);
    } catch (importError) { setError(errorText(importError)); }
    finally { setSaving(false); }
  }

  async function saveOutcome(item, outcome, actualTrade = null) {
    if (outcomeSaving) return false;
    setOutcomeSaving(true);
    setError('');
    try {
      const result = await api(`/watchlists/${item.watchlistId}/items/${item._id}/outcome`, {
        method: 'PUT',
        body: JSON.stringify({
          outcome,
          ...(actualTrade ? {
            actualEntry: Number(actualTrade.actualEntry),
            actualExit: Number(actualTrade.actualExit),
            actualQuantity: Number(actualTrade.actualQuantity),
            actualDirection: actualTrade.actualDirection,
            actualCharges: Number(actualTrade.actualCharges || 0)
          } : {})
        })
      });
      setTodayItems(current => current.map(row => row._id === item._id ? { ...row, ...result.item } : row));
      if (workspace?._id === item.watchlistId) setItems(current => current.map(row => row._id === item._id ? { ...row, ...result.item } : row));
      window.dispatchEvent(new Event('record:watchlists-refresh'));
      return true;
    } catch (saveError) {
      setError(errorText(saveError));
      return false;
    } finally {
      setOutcomeSaving(false);
    }
  }

  function requestOutcome(item, outcome) {
    if (outcome === 'No Trade') {
      setOutcomeEntry(null);
      saveOutcome(item, outcome);
      return;
    }
    setError('');
    setOutcomeEntry({
      item,
      outcome,
      actualEntry: item.actualEntry ?? '',
      actualExit: item.actualExit ?? '',
      actualQuantity: item.actualQuantity ?? '',
      actualDirection: item.actualDirection || 'Buy',
      actualCharges: item.actualCharges ?? '0'
    });
  }

  function updateOutcomeEntry(key, value) {
    setOutcomeEntry(current => current ? { ...current, [key]: value } : current);
  }

  async function submitOutcomeEntry(event) {
    event.preventDefault();
    if (!outcomeEntry || outcomeSaving) return;
    const saved = await saveOutcome(outcomeEntry.item, outcomeEntry.outcome, outcomeEntry);
    if (saved) setOutcomeEntry(null);
  }

  async function exportDailyResults() {
    setError('');
    try {
      const result = await api('/watchlist-backup');
      const rows = (result.watchlists || []).flatMap(list => (list.items || []).map(item => ({
        symbol: item.symbol, stockName: item.stockName || '', date: list.tradingDate,
        day: list.day || dayForDate(list.tradingDate), tradingType: list.tradingType,
        outcome: item.outcome || 'Pending',
        direction: item.actualDirection || '',
        actualEntry: item.actualEntry ?? '',
        actualExit: item.actualExit ?? '',
        actualQuantity: item.actualQuantity ?? '',
        actualCharges: item.actualCharges ?? '',
        netPnl: calculateRecordedStockPnl(item) ?? '',
        summary: `${item.outcome || 'Pending'} — ${list.tradingType} — ${list.name}`
      })));
      const header = ['Symbol', 'Stock Name', 'Date', 'Day', 'Trading Type', 'Result', 'Direction', 'Actual Entry', 'Actual Exit', 'Quantity / Lot Size', 'Charges', 'Net P&L', 'Summary'];
      const csv = [header, ...rows.map(row => [row.symbol, row.stockName, row.date, row.day, row.tradingType, row.outcome, row.direction, row.actualEntry, row.actualExit, row.actualQuantity, row.actualCharges, row.netPnl, row.summary])]
        .map(row => row.map(csvCell).join(',')).join('\r\n');
      const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `RECORD-stock-results-${liveDate}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (exportError) {
      setError(errorText(exportError));
    }
  }

  async function updateWatchlist(list, changes) {
    setError('');
    try {
      const result = await api(`/watchlists/${list._id}`, { method: 'PUT', body: JSON.stringify(changes) });
      setWatchlists(current => current.map(value => value._id === list._id ? { ...value, ...result.watchlist } : value));
      if (workspace?._id === list._id) setWorkspace(current => ({ ...current, ...result.watchlist }));
    } catch (updateError) {
      setError(errorText(updateError));
    }
  }

  async function deleteWatchlist(list) {
    if (!window.confirm(`Delete "${list.name}" and all ${list.stockCount || 0} stocks in it? Your permanent Stock Library will not be changed.`)) return;
    setError('');
    try {
      await api(`/watchlists/${list._id}`, { method: 'DELETE' });
      setWatchlists(current => current.filter(value => value._id !== list._id));
      if (workspace?._id === list._id) {
        setWorkspace(null);
        setItems([]);
      }
    } catch (deleteError) {
      setError(errorText(deleteError));
    }
  }

  async function addStock(stock) {
    if (!workspace || saving) return false;
    setSaving(true);
    setError('');
    try {
      const enteredValue = String(stock.symbol || '').trim();
      const hasName = enteredValue.includes(' ');
      const normalized = {
        symbol: (hasName ? enteredValue.split(/\s+/)[0] : enteredValue).toUpperCase(),
        stockName: String(stock.stockName || '').trim() || (hasName ? enteredValue : '')
      };
      const result = await api(`/watchlists/${workspace._id}/items`, { method: 'POST', body: JSON.stringify(normalized) });
      setItems(current => [...current, result.item]);
      setWatchlists(current => current.map(list => list._id === workspace._id ? {
        ...list,
        stockCount: (list.stockCount || 0) + 1,
        symbols: [...new Set([...(list.symbols || []), result.item.symbol])],
        statuses: [...(list.statuses || []), result.item.status],
        markers: result.item.marker ? [...new Set([...(list.markers || []), result.item.marker])] : (list.markers || [])
      } : list));
      return true;
    } catch (addError) {
      setError(errorText(addError));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function updateStock(item, changes) {
    setError('');
    try {
      const result = await api(`/watchlists/${workspace._id}/items/${item._id}`, { method: 'PUT', body: JSON.stringify(changes) });
      const nextItems = items.map(value => value._id === item._id ? result.item : value);
      setItems(nextItems);
      setWatchlists(current => current.map(list => list._id === workspace._id ? {
        ...list,
        symbols: [...new Set(nextItems.map(value => value.symbol))],
        markers: [...new Set(nextItems.map(value => value.marker).filter(Boolean))],
        statuses: nextItems.map(value => value.status)
      } : list));
      return true;
    } catch (updateError) {
      setError(errorText(updateError));
      return false;
    }
  }

  async function deleteStock(item) {
    if (!window.confirm(`Remove ${item.symbol} from this dated watchlist? It will remain in your Stock Library.`)) return;
    setError('');
    try {
      await api(`/watchlists/${workspace._id}/items/${item._id}`, { method: 'DELETE' });
      setItems(current => current.filter(value => value._id !== item._id));
      setWatchlists(current => current.map(list => list._id === workspace._id ? {
        ...list,
        stockCount: Math.max(0, (list.stockCount || 0) - 1),
        symbols: (list.symbols || []).filter(symbol => symbol !== item.symbol),
        statuses: items.filter(value => value._id !== item._id).map(value => value.status),
        markers: [...new Set(items.filter(value => value._id !== item._id).map(value => value.marker).filter(Boolean))]
      } : list));
    } catch (deleteError) {
      setError(errorText(deleteError));
    }
  }

  async function toggleLibrary() {
    if (!showLibrary) {
      setSaving(true);
      setError('');
      try {
        const result = await api('/stock-library');
        setLibrary(result.stocks);
      } catch (loadError) {
        setError(errorText(loadError));
        return;
      } finally {
        setSaving(false);
      }
    }
    setSelectedLibrary([]);
    setShowLibrary(value => !value);
  }

  async function addSelectedLibrary() {
    if (!selectedLibrary.length) return;
    setSaving(true);
    setError('');
    try {
      const stocks = library.filter(stock => selectedLibrary.includes(stock._id)).map(({ symbol, stockName }) => ({ symbol, stockName }));
      const result = await api(`/watchlists/${workspace._id}/items/bulk`, { method: 'POST', body: JSON.stringify({ items: stocks }) });
      await loadWorkspace(workspace._id);
      await loadWatchlists();
      setShowLibrary(false);
      setError('');
      if (result.existingCount) setError(`${result.addedCount} added; ${result.existingCount} already in this watchlist.`);
    } catch (addError) {
      setError(errorText(addError));
    } finally {
      setSaving(false);
    }
  }

  async function addBulkSymbols(event) {
    event.preventDefault();
    const entries = bulkText.split(/[\n,;]+/).map(line => line.trim()).filter(Boolean).map(line => {
      const [symbol, ...name] = line.split('|');
      return { symbol: symbol.trim().toUpperCase(), stockName: name.join('|').trim() };
    });
    if (!entries.length) return;
    setSaving(true);
    setError('');
    try {
      const result = await api(`/watchlists/${workspace._id}/items/bulk`, { method: 'POST', body: JSON.stringify({ items: entries }) });
      setBulkText('');
      await loadWorkspace(workspace._id);
      await loadWatchlists();
      setError(result.existingCount ? `${result.addedCount} added; ${result.existingCount} duplicates skipped.` : '');
    } catch (addError) {
      setError(errorText(addError));
    } finally {
      setSaving(false);
    }
  }

  if (workspaceLoading) return <section className="panel watchlist-loading"><RefreshCw className="spin" size={20}/> Loading watchlist workspace…</section>;

  if (workspace) {
    const isTodayWorkspace = workspace.tradingDate === liveDate;
    const isPastWorkspace = workspace.tradingDate < liveDate;
    const workspaceName = isTodayWorkspace && ["Tomorrow's Stocks", "Next Trading Day's Stocks", "Today's Stocks"].includes(workspace.name)
      ? "Today's Stocks"
      : workspace.tradingDate > liveDate && ["Tomorrow's Stocks", "Next Trading Day's Stocks"].includes(workspace.name)
        ? "Next Trading Day's Stocks"
        : workspace.name;
    const linkedTrades = trades.filter(trade => String(trade.watchlistId || '') === String(workspace._id));
    const closedTrades = linkedTrades.filter(trade => trade.status === 'Closed');
    const linkedPnl = closedTrades.reduce((total, trade) => {
      const quantity = Number(trade.quantity) || 0;
      const entry = Number(trade.entry) || 0;
      const exit = Number(trade.exit) || 0;
      return total + (trade.direction === 'Short' ? entry - exit : exit - entry) * quantity - (Number(trade.charges) || 0);
    }, 0);
    return (
      <div className="watchlist-workspace">
        <div className="watchlist-workspace-toolbar">
          <button className="btn subtle" type="button" onClick={() => { setWorkspace(null); setShowLibrary(false); }}><ArrowLeft size={16}/> All watchlists</button>
          <button className="text-btn" type="button" onClick={() => createShare('watchlist', workspace)} disabled={shareBusy}><Share2 size={15}/> Share watchlist</button><button className="text-btn" type="button" onClick={onOpenLibrary}><BookOpen size={15}/> Stock Library</button>
        </div>
        <div className="watchlist-workspace-heading">
          <div><div className="eyebrow">{workspace.tradingType} · {workspace.day}</div><h1>{workspaceName}</h1><p><CalendarDays size={15}/>{displayDate(workspace.tradingDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>{workspace.description && <span>{workspace.description}</span>}</div>
          <div className="watchlist-workspace-total"><strong>{items.length}</strong><span>STOCKS</span></div>
        </div>
        {isTodayWorkspace && <section className="panel daily-result-lock"><div><b>Today's stocks — result entry only</b><p>This list was prepared earlier. You cannot add, edit or remove stocks today. Mark each one as Win, Loss or No Trade.</p></div><span className="pill locked-pill">LOCKED FOR EDITING</span></section>}
        {isPastWorkspace && <section className="panel daily-result-lock"><div><b>Historical watchlist — read only</b><p>This date has passed. Its stocks and recorded results are preserved and cannot be changed.</p></div><span className="pill locked-pill">READ ONLY</span></section>}
        {error && <div className="watchlist-error" role="alert">{error}<button type="button" onClick={() => setError('')} aria-label="Dismiss error"><X size={15}/></button></div>}
        {pro && <section className="panel planned-actual-panel"><div className="panel-head"><div><h3><BarChart3 size={16}/> Planned vs actual</h3><p>Actual trades recorded from this workspace</p></div></div><div className="planned-actual-metrics"><div><small>Planned stocks</small><b>{items.length}</b></div><div><small>Trade records</small><b>{linkedTrades.length}</b></div><div><small>Closed trades</small><b>{closedTrades.length}</b></div><div><small>Linked realized P&amp;L</small><b className={linkedPnl >= 0 ? 'positive' : 'negative'}>{linkedPnl.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 })}</b></div></div></section>}
        {!isTodayWorkspace && !isPastWorkspace && <section className="panel workspace-add-panel">
          <div className="panel-head"><div><h3>Quick add stocks</h3><p>Date and {workspace.tradingType} type are inherited from this watchlist.</p></div><span className="pill">{items.length} saved</span></div>
          <StockQuickAdd onAdd={addStock} busy={saving}/><label className="import-stock-file"><FileUp size={15}/> Import stocks from CSV or PDF<input type="file" accept=".csv,.pdf,text/csv,application/pdf" disabled={saving} onChange={event => { importStocksFile(event.target.files?.[0]); event.target.value = ''; }}/></label><label className="import-stock-photo"><ImagePlus size={15}/> Add stocks from a photo<input type="file" accept="image/*" capture="environment" disabled={saving} onChange={event => { selectStockPhoto(event.target.files?.[0]); event.target.value = ''; }}/></label>
          {photoDraft && <div className="photo-stock-import"><div className="photo-stock-preview"><img src={photoDraft.url} alt={`Stock list photo: ${photoDraft.name}`}/><button className="icon-btn" type="button" onClick={() => setPhotoDraft(null)} aria-label="Remove photo"><X size={15}/></button></div><div className="photo-stock-editor"><b>Review stocks from photo</b><small>{photoDraft.recognizing ? 'Reading text…' : photoDraft.message}</small><textarea rows="4" value={photoDraft.text} onChange={event => setPhotoDraft(current => ({ ...current, text: event.target.value }))} placeholder={'One symbol per line, e.g.\nRELIANCE\nTCS | Tata Consultancy Services'}/><button className="btn primary" type="button" onClick={importPhotoStocks} disabled={saving || photoDraft.recognizing || !photoDraft.text.trim()}>{saving ? 'Adding stocks…' : 'Add reviewed stocks'}</button></div></div>}
          {pro && <details className="bulk-stock-add"><summary><Plus size={14}/> Bulk add stocks <ChevronDown size={14}/></summary><form onSubmit={addBulkSymbols}><label>One symbol per line; optional name after a pipe (e.g. RELIANCE | Reliance Industries)<textarea rows="4" value={bulkText} onChange={event => setBulkText(event.target.value)} placeholder={'RELIANCE | Reliance Industries\\nTCS\\nINFY'} /></label><button className="btn subtle" type="submit" disabled={saving || !bulkText.trim()}>Add list</button></form></details>}
          <button className="library-toggle" type="button" onClick={toggleLibrary}><BookOpen size={15}/>{showLibrary ? 'Hide Stock Library' : 'Add from Stock Library'}<ArrowUpRight size={14}/></button>
          {showLibrary && <div className="workspace-library-picker">{library.length ? <><div className="workspace-library-list">{library.map(stock => <label key={stock._id}><input type="checkbox" checked={selectedLibrary.includes(stock._id)} onChange={event => setSelectedLibrary(value => event.target.checked ? [...value, stock._id] : value.filter(id => id !== stock._id))}/><b>{stock.symbol}</b><span>{stock.stockName}</span></label>)}</div><button className="btn primary" type="button" onClick={addSelectedLibrary} disabled={saving || !selectedLibrary.length}>Add {selectedLibrary.length} selected</button></> : <p className="muted">Your Stock Library is empty. <button className="text-btn" type="button" onClick={onOpenLibrary}>Save favourite stocks</button></p>}</div>}
        </section>}
        {isTodayWorkspace && <section className="panel daily-results-list"><div className="panel-head"><div><h3>Set today's result</h3><p>{items.length} planned stocks · choose one result for each stock</p></div></div>{items.length ? items.map(item => {
          const resultItem = { ...item, watchlistId: workspace._id };
          return <React.Fragment key={item._id}>
            <div className="daily-result-row"><div><b>{item.symbol}</b><small>{item.stockName || workspace.name} · {workspace.tradingType}</small></div><div className="result-actions">{['Win','Loss','No Trade'].map(outcome => <button key={outcome} type="button" disabled={outcomeSaving} className={`result-btn ${outcome.toLowerCase()} ${item.outcome===outcome?'selected':''}`} onClick={() => requestOutcome(resultItem, outcome)}>{outcome}</button>)}</div></div>
            {outcomeEntry?.item._id === item._id && <OutcomeEntryForm entry={outcomeEntry} saving={outcomeSaving} onChange={updateOutcomeEntry} onCancel={() => setOutcomeEntry(null)} onSubmit={submitOutcomeEntry}/>}
          </React.Fragment>;
        }) : <p className="muted">No stocks were planned for this date.</p>}</section>}
        {isPastWorkspace && <section className="panel daily-results-list"><div className="panel-head"><div><h3>Recorded results</h3><p>Historical results are locked.</p></div></div>{items.map(item => <div className="daily-result-row" key={item._id}><div><b>{item.symbol}</b><small>{item.stockName || workspace.name}</small></div><span className={`result-badge ${(item.outcome||'Pending').toLowerCase().replaceAll(' ','-')}`}>{item.outcome || 'Pending'}</span></div>)}</section>}
        {!isTodayWorkspace && !isPastWorkspace && <><div className="stock-list-heading"><div><h2>Stocks in this workspace</h2><span>{items.length} stocks · duplicate symbols are prevented within this watchlist</span></div><label className="stock-search"><Search size={15}/><input placeholder="Filter this watchlist" onChange={event => setFilters(current => ({ ...current, workspaceSearch: event.target.value }))} /></label></div>
        {items.length ? <div className="stock-workspace-list">{items.filter(item => !filters.workspaceSearch || `${item.symbol} ${item.stockName}`.toLowerCase().includes(filters.workspaceSearch.toLowerCase())).map(item => (
          <StockCard key={item._id} item={item} pro={pro} strategies={strategies} onUpdate={updateStock} onDelete={deleteStock} onRecordTrade={() => onRecordTrade(item, workspace)}/>
        ))}</div> : <section className="panel watchlist-empty-stocks"><div className="watchlist-empty-icon"><Plus size={21}/></div><h3>No stocks yet</h3><p>Type the first symbol above and press Enter. Your trading date and type are already set.</p></section>}</>}
      </div>
    );
  }

  const totalStocks = watchlists.reduce((total, list) => total + (list.stockCount || 0), 0);
  const totalActual = trades.filter(trade => trade.watchlistId).length;
  const statusCounts = STOCK_STATUSES.map(status => ({ status, count: watchlists.reduce((total, list) => total + (list.statuses || []).filter(value => value === status).length, 0) }));
  return (
    <div className="watchlist-dashboard">
      <div className="page-head"><div><div className="eyebrow">DATE-WISE WORKSPACES</div><h1>Watchlists</h1><p>Today is {displayDate(liveDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}. Plan the next trading day, then record only the result on the trading date. The next session is {displayDate(nextTradingDate(liveDate, marketDays.filter(day => day.isHoliday).map(day => day.date)), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.</p></div><div className="watchlist-header-actions"><button className="btn primary" type="button" disabled={saving} onClick={createTomorrowWatchlist}><CalendarPlus size={17}/> Add Stock for Next Trading Day</button><button className="btn subtle" type="button" onClick={() => setShowCreate(value => !value)}><Plus size={17}/>{showCreate ? 'Close form' : 'Create Watchlist'}</button></div></div>
      <section className="panel share-holiday-tools"><div><b><Share2 size={15}/> Share your trading records</b><p>Create a read-only link for your day, week or month. Anyone with the link can view that snapshot.</p><div className="share-controls"><select value={shareScope} onChange={event => setShareScope(event.target.value)}><option value="day">Today</option><option value="week">This week</option><option value="month">This month</option></select><button className="btn subtle" type="button" disabled={shareBusy} onClick={() => createShare(shareScope)}>{shareBusy ? 'Creating link…' : 'Create share link'}</button></div></div><div><b><CalendarOff size={15}/> Market holiday calendar</b><p>Weekends are skipped automatically. Mark an extra exchange holiday here.</p><div className="share-controls"><input type="date" value={holidayDate} onChange={event => setHolidayDate(event.target.value)}/><button className="btn subtle" type="button" onClick={toggleMarketHoliday}>{marketDays.some(day => day.date === holidayDate && day.isHoliday) ? 'Remove holiday' : 'Mark as holiday'}</button></div></div></section>
      <section className="panel today-stocks-panel" id="today-stocks">
        <div className="panel-head"><div><div className="eyebrow">LIVE DATE SYNC · {dayForDate(liveDate).toUpperCase()}</div><h3>Today's Stocks</h3><p>Stocks planned for today appear here automatically when the date changes.</p></div><button className="btn subtle" type="button" onClick={exportDailyResults}><Download size={15}/> Export all results</button></div>
        {todayItems.length > 0 && <div className="today-result-counts"><span><b>{todayItems.filter(item => item.outcome === 'Win').length}</b> Wins</span><span><b>{todayItems.filter(item => item.outcome === 'Loss').length}</b> Losses</span><span><b>{todayItems.filter(item => item.outcome === 'No Trade').length}</b> No Trade</span><span><b>{todayItems.filter(item => !item.outcome || item.outcome === 'Pending').length}</b> Pending</span></div>}
        {todayLoading ? <p className="muted">Loading today's stocks…</p> : todayItems.length ? <div className="today-stock-chips">{todayItems.map(item => <div className="today-stock-entry-wrap" key={item._id}>
          <div className="today-stock-chip"><b>{item.symbol}</b><span>{item.tradingType}</span><span className={`result-badge ${(item.outcome||'Pending').toLowerCase().replaceAll(' ','-')}`}>{item.outcome || 'Pending'}</span><div className="result-actions compact">{['Win','Loss','No Trade'].map(outcome => <button key={outcome} className={`result-btn ${outcome.toLowerCase()} ${item.outcome===outcome?'selected':''}`} type="button" disabled={outcomeSaving} onClick={() => requestOutcome(item, outcome)}>{outcome}</button>)}</div></div>
          {outcomeEntry?.item._id === item._id && <OutcomeEntryForm entry={outcomeEntry} saving={outcomeSaving} onChange={updateOutcomeEntry} onCancel={() => setOutcomeEntry(null)} onSubmit={submitOutcomeEntry}/>}
        </div>)}</div> : <div className="today-empty"><span>No planned stocks for today yet.</span><small>Use “Add Stock for Tomorrow” today. The list will move here automatically tomorrow.</small></div>}
      </section>

      {showCreate && <form className="panel watchlist-create-panel" onSubmit={createWatchlist}>
        <div className="panel-head"><div><h3>Create a watchlist workspace</h3><p>Set the date and trading type once. Stocks inherit both.</p></div><button className="icon-btn" type="button" onClick={() => setShowCreate(false)} aria-label="Close create form"><X size={17}/></button></div>
        <div className="form-grid">
          <label>Watchlist name<input autoFocus required maxLength="100" value={form.name} onChange={event => setForm(value => ({ ...value, name: event.target.value }))} placeholder="e.g. Tomorrow's Intraday"/></label>
          <label>Trading date<input required type="date" value={form.tradingDate} onChange={event => setForm(value => ({ ...value, tradingDate: event.target.value }))}/></label>
          <label>Day<input readOnly value={dayForDate(form.tradingDate)} aria-label="Automatically calculated day"/></label>
          <label>Trading type<select value={form.tradingType} onChange={event => setForm(value => ({ ...value, tradingType: event.target.value }))}>{TRADING_TYPES.map(type => <option key={type}>{type}</option>)}</select></label>
          <label className="watchlist-description-field">Description <span className="muted">optional</span><textarea rows="2" maxLength="1000" value={form.description} onChange={event => setForm(value => ({ ...value, description: event.target.value }))} placeholder="A short note about this plan"/></label>
        </div>
        <div className="watchlist-create-actions"><span>{form.tradingDate ? `${dayForDate(form.tradingDate)} · ${form.tradingType}` : 'Choose a trading date'}</span><button className="btn primary" disabled={saving || !form.name.trim() || !form.tradingDate}><Check size={16}/>{saving ? 'Creating…' : 'Create Watchlist'}</button></div>
      </form>}
      {error && <div className="watchlist-error" role="alert">{error}<button type="button" onClick={() => setError('')} aria-label="Dismiss error"><X size={15}/></button></div>}
      {pro && <div className="watchlist-pro-summary"><section className="panel"><span>Total workspaces</span><b>{watchlists.length}</b></section><section className="panel"><span>Planned stocks</span><b>{totalStocks}</b></section><section className="panel"><span>Linked actual trades</span><b>{totalActual}</b></section><section className="panel"><span>Trade-taken ideas</span><b>{statusCounts.find(value => value.status === 'Trade Taken')?.count || 0}</b></section></div>}
      <WatchlistFilters filters={filters} onChange={setFilters} pro={pro} onReset={() => setFilters(emptyFilters)}/>
      <div className="watchlist-results-heading"><div><h2>Watchlist history</h2><span>{filteredWatchlists.length} of {watchlists.length} workspaces · records remain available until deleted</span></div><button className="text-btn" type="button" onClick={loadWatchlists}><RefreshCw size={14}/> Refresh</button></div>
      {loading ? <section className="panel watchlist-loading"><RefreshCw className="spin" size={20}/> Loading your watchlists…</section>
        : filteredWatchlists.length ? <div className="watchlist-workspace-grid">{filteredWatchlists.map(list => <WatchlistCard key={list._id} watchlist={list} pro={pro} onOpen={value => loadWorkspace(value._id)} onStatus={updateWatchlist} onDelete={deleteWatchlist}/>)}</div>
          : <section className="panel watchlist-empty"><div className="watchlist-empty-icon"><CalendarDays size={21}/></div><h3>{watchlists.length ? 'No matching watchlists' : 'Create your first watchlist'}</h3><p>{watchlists.length ? 'Adjust your filters or clear them to see your full history.' : 'Choose a name, trading date, and type. Then open it to quickly add stocks.'}</p>{!watchlists.length && <button className="btn primary" type="button" onClick={() => setShowCreate(true)}><Plus size={16}/> Create Watchlist</button>}</section>}
    </div>
  );
}

function OutcomeEntryForm({ entry, saving, onChange, onCancel, onSubmit }) {
  const actualEntry = Number(entry.actualEntry);
  const actualExit = Number(entry.actualExit);
  const actualQuantity = Number(entry.actualQuantity);
  const actualCharges = Number(entry.actualCharges || 0);
  const valid = Number.isFinite(actualEntry) && actualEntry > 0
    && Number.isFinite(actualExit) && actualExit > 0
    && Number.isInteger(actualQuantity) && actualQuantity >= 1
    && Number.isFinite(actualCharges) && actualCharges >= 0;
  const gross = entry.actualDirection === 'Sell'
    ? (actualEntry - actualExit) * actualQuantity
    : (actualExit - actualEntry) * actualQuantity;
  const net = gross - actualCharges;
  const formattedPnl = new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', maximumFractionDigits: 2
  }).format(valid ? net : 0);

  return <form className="outcome-entry-form" onSubmit={onSubmit}>
    <div><b>Record trade — {entry.item.symbol}</b><small>Net P&amp;L determines whether this is saved as a Win or Loss.</small></div>
    <div className="form-grid">
      <label>Trade direction<select value={entry.actualDirection} onChange={event => onChange('actualDirection', event.target.value)}><option value="Buy">Buy</option><option value="Sell">Sell</option></select></label>
      <label>Entry price (₹)<input type="number" min="0.01" step="0.01" required value={entry.actualEntry} onChange={event => onChange('actualEntry', event.target.value)}/></label>
      <label>Exit price (₹)<input type="number" min="0.01" step="0.01" required value={entry.actualExit} onChange={event => onChange('actualExit', event.target.value)}/></label>
      <label>Quantity / lot size<input type="number" min="1" step="1" required value={entry.actualQuantity} onChange={event => onChange('actualQuantity', event.target.value)}/></label>
      <label>Charges (₹)<input type="number" min="0" step="0.01" value={entry.actualCharges} onChange={event => onChange('actualCharges', event.target.value)}/></label>
    </div>
    <div className={`outcome-pnl-preview ${valid ? net > 0 ? 'positive' : net < 0 ? 'negative' : 'neutral' : ''}`} aria-live="polite">
      <span>{valid ? net > 0 ? 'Calculated profit' : net < 0 ? 'Calculated loss' : 'Break-even' : 'Enter prices and quantity to calculate P&L'}</span>
      {valid && <b>{formattedPnl}</b>}
    </div>
    <div className="outcome-entry-actions">
      <button className="btn subtle" type="button" onClick={onCancel}>Cancel</button>
      <button className="btn primary" type="submit" disabled={!valid || saving}>{saving ? 'Saving…' : `Save ${entry.outcome}`}</button>
    </div>
  </form>;
}
