import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowUpRight, BarChart3, BookOpen, CalendarDays, Check, ChevronDown, Clock3, Download, Share2, Plus, RefreshCw, Search, X, FileUp, ImagePlus } from 'lucide-react';
import { api } from '../../services/api.js';
import StockCard from './components/StockCard.jsx';
import StockQuickAdd from './components/StockQuickAdd.jsx';
import WatchlistCard from './components/WatchlistCard.jsx';
import OutcomeEntryForm from './components/OutcomeEntryForm.jsx';
import FuturesMarginEstimate from './components/FuturesMarginEstimate.jsx';
import WatchlistFilters from './components/WatchlistFilters.jsx';
import { dayForDate, displayCreatedDate, displayDate, localDate, TRADING_TYPES } from './constants.js';
import { calculateRecordedStockPnl } from '../../utils/calendarPerformance.js';
import { exitPriceFromPnl } from '../../utils/watchlistTradeMath.js';
import { indiaDate, nextTradingDate } from '../../utils/trading.js';
import useLiveQuotes from '../../hooks/useLiveQuotes.js';
import LivePrice from '../../components/LivePrice.jsx';
import { isNativeAndroidApp } from '../../native/androidShell.js';
import { saveAndOpenExport, shareProtectedExport } from '../../utils/protectedShare.js';
import './watchlist.css';

const emptyFilters = { search: '', date: '', from: '', to: '', sort: 'date-desc' };
const errorText = error => error instanceof Error ? error.message : 'Something went wrong.';
const formatRupees = value => Number(value || 0).toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const outcomeLabel = outcome => outcome === 'Traded' || !outcome ? 'Pending' : outcome;
const xmlEscape = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]);
const calendarTomorrow = date => { const [year, month, day] = date.split('-').map(Number); return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10); };
const calendarDaysBetween = (from, to) => { const parts = value => value.split('-').map(Number); const [fy, fm, fd] = parts(from); const [ty, tm, td] = parts(to); return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000); };
const optionQuantity = option => Number(option.quantity) || (Number(option.lots) || 0) * (Number(option.lotSize) || 0);
const optionRealizedPnl = option => {
  if (!['Win', 'Loss', 'TP Hit', 'SL Hit'].includes(option.result)) return null;
  const entry = Number(option.entry);
  const exit = Number(option.exit) || (option.result === 'TP Hit' ? Number(option.target) : option.result === 'SL Hit' ? Number(option.stopLoss) : 0);
  const quantity = optionQuantity(option);
  if (!(entry > 0 && exit > 0 && quantity > 0)) return null;
  return (option.action === 'Sell' ? entry - exit : exit - entry) * quantity - (Number(option.charges) || 0);
};

export default function WatchlistDashboard({ pro, strategies, trades, onRecordTrade, onOpenLibrary, initialAction, onActionHandled }) {
  const [watchlists, setWatchlists] = useState([]);
  const [liveDate, setLiveDate] = useState(localDate());
  const [todayItems, setTodayItems] = useState([]);
  const [todayLoading, setTodayLoading] = useState(false);
  const [workspace, setWorkspace] = useState(null);
  const [items, setItems] = useState([]);
  const [optionEntries, setOptionEntries] = useState([]);
  const [optionLoading, setOptionLoading] = useState(false);
  const [optionLinkingId, setOptionLinkingId] = useState('');
  const [optionLinkNotice, setOptionLinkNotice] = useState('');
  const activeTodaySymbols = todayItems.filter(item => !['Win','Loss','No Trade'].includes(item.outcome)).map(item => item.symbol);
  const activeWorkspaceSymbols = workspace && !['Completed','Archived'].includes(workspace.status)
    ? items.filter(item => !['Skipped','Cancelled'].includes(item.status)).map(item => item.symbol)
    : [];
  const todayQuotes = useLiveQuotes([...activeTodaySymbols, ...activeWorkspaceSymbols]);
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
  const [marketDays, setMarketDays] = useState([]);
  const [holidaySaving, setHolidaySaving] = useState(false);
  const [downloadFrom, setDownloadFrom] = useState('');
  const [downloadTo, setDownloadTo] = useState('');
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [exportNotice, setExportNotice] = useState('');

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
      setOptionLoading(true);
      try {
        const optionResult = await api('/options');
        setOptionEntries(optionResult.entries || []);
      } catch {
        setOptionEntries([]);
      } finally {
        setOptionLoading(false);
      }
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
  }, [loadWatchlists, liveDate]);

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
    const refresh = event => {
      if (event.detail?.source === 'WatchlistDashboard') return;
      loadWatchlists();
      if (workspace?._id) loadWorkspace(workspace._id);
    };
    window.addEventListener('record:watchlists-refresh', refresh);
    return () => window.removeEventListener('record:watchlists-refresh', refresh);
  }, [loadWatchlists, loadWorkspace, workspace?._id]);

  useEffect(() => {
    const refreshOptions = async () => {
      if (!workspace?._id) return;
      setOptionLoading(true);
      try { const result = await api('/options'); setOptionEntries(result.entries || []); }
      catch { setOptionEntries([]); }
      finally { setOptionLoading(false); }
    };
    window.addEventListener('record:options-refresh', refreshOptions);
    return () => window.removeEventListener('record:options-refresh', refreshOptions);
  }, [workspace?._id]);

  async function linkSessionOption(option, stock) {
    if (!['Win', 'Loss'].includes(stock.outcome)) return;
    if (!window.confirm(`Link this same-date trade pair?\n\nStock: ${stock.stockName || stock.symbol} · ${stock.outcome}\nOption: ${option.symbol} ${option.strike || ''} ${option.optionType} · ${option.result}\nDate: ${displayDate(workspace.tradingDate)}\n\nStock and option P&L will remain separate.`)) return;
    const optionId = String(option._id);
    setOptionLinkingId(optionId);
    setOptionLinkNotice('');
    try {
      const result = await api(`/options/${optionId}/link-stock`, { method: 'PUT', body: JSON.stringify({ itemId: stock._id }) });
      setOptionEntries(current => current.map(entry => String(entry._id) === optionId ? result.entry : entry));
      setOptionLinkNotice(`${option.symbol} linked to its stock result. Their P&L stays separate.`);
    } catch (linkError) {
      setOptionLinkNotice(errorText(linkError));
    } finally { setOptionLinkingId(''); }
  }

  const filteredWatchlists = useMemo(() => {
    const search = filters.search.trim().toLowerCase();
    const result = watchlists.filter(list => {
      if (!pro && filters.date && list.tradingDate !== filters.date) return false;
      if (pro && filters.from && list.tradingDate < filters.from) return false;
      if (pro && filters.to && list.tradingDate > filters.to) return false;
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

  async function setTomorrowHoliday(isHoliday) {
    const date = calendarTomorrow(liveDate);
    setHolidaySaving(true);
    setError('');
    try {
      await api(`/market-days/${date}`, { method: 'PUT', body: JSON.stringify({ isHoliday, note: 'Holiday marked from Watchlists' }) });
      const result = await api('/market-days');
      const updatedMarketDays = result.days || [];
      setMarketDays(updatedMarketDays);
      const updatedHolidayDates = updatedMarketDays.filter(day => day.isHoliday).map(day => day.date);
      const targetDate = nextTradingDate(liveDate, updatedHolidayDates);
      const sourceDate = isHoliday ? date : nextSessionDate;
      const standardPlanNames = ["Tomorrow's Stocks", "Next Trading Day's Stocks", "Today's Stocks"];
      const plan = watchlists.find(list => list.tradingDate === sourceDate && standardPlanNames.includes(list.name) && list.tradingType === 'Intraday');
      const targetAlreadyPlanned = watchlists.some(list => list.tradingDate === targetDate && standardPlanNames.includes(list.name) && list.tradingType === 'Intraday');
      if (plan && targetDate !== sourceDate && !targetAlreadyPlanned) {
        const moved = await api(`/watchlists/${plan._id}`, { method: 'PUT', body: JSON.stringify({ tradingDate: targetDate }) });
        setWatchlists(current => current.map(list => list._id === plan._id ? { ...list, ...moved.watchlist } : list));
        setWorkspace(current => current?._id === plan._id ? { ...current, ...moved.watchlist } : current);
      }
      window.dispatchEvent(new Event('record:market-days-refresh'));
    } catch (saveError) {
      setError(errorText(saveError));
    } finally {
      setHolidaySaving(false);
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
            actualQuantity: Number(actualTrade.actualQuantity),
            actualDirection: actualTrade.actualDirection,
            actualCharges: Number(actualTrade.actualCharges || 0),
            actualExit: exitPriceFromPnl(actualTrade) ?? Number(actualTrade.actualExit),
            actualExitFill: actualTrade.partialExitQuantity && actualTrade.partialExitPrice ? {
              quantity: Number(actualTrade.partialExitQuantity),
              price: Number(actualTrade.partialExitPrice),
              date: actualTrade.partialExitDate || actualTrade.item?.date || actualTrade.item?.tradingDate || indiaDate()
            } : null
          } : {})
        })
      });
      setTodayItems(current => current.map(row => row._id === item._id ? { ...row, ...result.item } : row));
      if (workspace?._id === item.watchlistId) setItems(current => current.map(row => row._id === item._id ? { ...row, ...result.item } : row));
      setWatchlists(current => current.map(list => {
        if (String(list._id) !== String(item.watchlistId)) return list;
        const summary = { wins: 0, losses: 0, noTrades: 0, pending: 0, ...(list.resultSummary || {}) };
        const countKey = value => ({ Win: 'wins', Loss: 'losses', 'No Trade': 'noTrades' }[outcomeLabel(value)] || 'pending');
        const oldKey = countKey(item.outcome);
        const newKey = countKey(result.item.outcome);
        if (oldKey !== newKey) {
          summary[oldKey] = Math.max(0, (summary[oldKey] || 0) - 1);
          summary[newKey] = (summary[newKey] || 0) + 1;
        }
        const oldPnl = calculateRecordedStockPnl(item);
        const newPnl = calculateRecordedStockPnl(result.item);
        if (oldPnl !== null || newPnl !== null) summary.netPnl = (Number(summary.netPnl) || 0) - (oldPnl || 0) + (newPnl || 0);
        const completed = summary.pending === 0 && (summary.wins + summary.losses + summary.noTrades) > 0;
        return { ...list, status: completed ? 'Completed' : list.status === 'Completed' ? 'Active' : list.status, resultSummary: summary };
      }));
      window.dispatchEvent(new CustomEvent('record:watchlists-refresh', { detail: { source: 'WatchlistDashboard' } }));
      return true;
    } catch (saveError) {
      setError(errorText(saveError));
      return false;
    } finally {
      setOutcomeSaving(false);
    }
  }

  function requestOutcome(item, outcome) {
    const currentOutcome = outcomeLabel(item.outcome);
    if (outcome === currentOutcome && ['Pending', 'No Trade'].includes(outcome)) return;
    if (outcome === 'Pending' && currentOutcome !== 'Pending') {
      editPendingTrade(item);
      return;
    }
    if (['Pending', 'No Trade'].includes(outcome)) {
      setOutcomeEntry(null);
      saveOutcome(item, outcome);
      return;
    }
    setError('');
    const itemId = String(item._id || '');
    const watchlistId = String(item.watchlistId || workspace?._id || '');
    const symbol = String(item.symbol || '').trim().toUpperCase();
    const tradingDate = item.tradingDate || item.date || workspace?.tradingDate || '';
    const validClosedTrade = trade => String(trade.symbol || '').trim().toUpperCase() === symbol
      && trade.status === 'Closed' && Number(trade.entry) > 0 && Number(trade.exit) > 0 && Number(trade.quantity) > 0;
    const linkedTrade = (trades || []).find(trade => itemId && String(trade.watchlistItemId || '') === itemId && validClosedTrade(trade));
    const datedCandidates = (trades || []).filter(trade => validClosedTrade(trade)
      && (!tradingDate || trade.date === tradingDate || trade.exitDate === tradingDate));
    const recordedTrade = linkedTrade
      || datedCandidates.find(trade => watchlistId && String(trade.watchlistId || '') === watchlistId)
      || (datedCandidates.length === 1 ? datedCandidates[0] : null);
    setOutcomeEntry({
      item,
      outcome,
      recordedTradeMatch: Boolean(recordedTrade),
      actualEntry: item.actualEntry ?? recordedTrade?.entry ?? item.entry ?? '',
      actualExit: item.actualExit ?? recordedTrade?.exit ?? '',
      actualQuantity: item.actualQuantity ?? recordedTrade?.quantity ?? item.quantity ?? '',
      actualDirection: item.actualDirection || (recordedTrade?.direction === 'Short' || recordedTrade?.direction === 'Sell' ? 'Sell' : 'Buy'),
      actualCharges: item.actualCharges ?? recordedTrade?.charges ?? '0',
      actualPnlAmount: Math.abs(calculateRecordedStockPnl(item) ?? ((Number(recordedTrade?.exit || 0) - Number(recordedTrade?.entry || 0)) * Number(recordedTrade?.quantity || 0) * (recordedTrade?.direction === 'Sell' || recordedTrade?.direction === 'Short' ? -1 : 1) - Number(recordedTrade?.charges || 0))) || (outcome === 'Win' ? '2000' : ''),
      partialExitQuantity: '', partialExitPrice: '', partialExitDate: workspace?.tradingDate || indiaDate()
    });
  }

  function editPendingTrade(item) {
    setError('');
    const resultItem = { ...item, watchlistId: item.watchlistId || workspace?._id };
    setOutcomeEntry({
      item: resultItem,
      outcome: 'Pending',
      recordedTradeMatch: false,
      actualEntry: item.actualEntry ?? item.entry ?? '',
      actualExit: '',
      actualQuantity: item.actualQuantity ?? item.quantity ?? '',
      actualDirection: item.actualDirection || 'Buy',
      actualCharges: item.actualCharges ?? '0',
      actualPnlAmount: '',
      partialExitQuantity: '', partialExitPrice: '', partialExitDate: workspace?.tradingDate || indiaDate()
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

  async function exportDailyResults(range = {}) {
    if (range.from && range.to && range.from > range.to) {
      setError('The start date must be on or before the end date.');
      return;
    }
    setError('');
    setDownloadBusy(true);
    try {
      const result = await api('/watchlist-backup');
      const lists = (result.watchlists || []).filter(list => (!range.from || list.tradingDate >= range.from) && (!range.to || list.tradingDate <= range.to));
      const rows = lists.flatMap(list => (list.items || [])
        .filter(item => ['Win', 'Loss'].includes(outcomeLabel(item.outcome)))
        .map(item => {
        const pnl = calculateRecordedStockPnl(item);
        return [
          list.tradingDate,
          `${item.symbol || ''}${item.stockName ? ` - ${item.stockName}` : ''}`,
          item.actualEntry ?? item.entry ?? '',
          item.actualExit ?? '',
          item.actualQuantity ?? item.quantity ?? '',
          pnl ?? ''
        ];
      }));
      const headers = ['Date', 'Symbol / Name', 'Entry', 'Exit', 'Qty', 'P&L'];
      const borders = '<Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D7E0EC"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D7E0EC"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D7E0EC"/><Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#D7E0EC"/></Borders>';
      const styles = '<Styles>'
        + '<Style ss:ID="Default" ss:Name="Normal"><Alignment ss:Vertical="Center"/><Font ss:FontName="Aptos" ss:Size="11" ss:Color="#243247"/><Interior ss:Color="#FFFFFF" ss:Pattern="Solid"/>' + borders + '</Style>'
        + '<Style ss:ID="Header"><Alignment ss:Vertical="Center"/><Font ss:FontName="Aptos Display" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#263B63" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="2" ss:Color="#6888C7"/></Borders></Style>'
        + '<Style ss:ID="Date"><NumberFormat ss:Format="dd-mmm-yyyy"/><Alignment ss:Vertical="Center"/></Style>'
        + '<Style ss:ID="Money"><NumberFormat ss:Format="#,##0.00;[Red]-#,##0.00"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/></Style>'
        + '<Style ss:ID="Quantity"><NumberFormat ss:Format="#,##0"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/></Style>'
        + '<Style ss:ID="Symbol"><Font ss:Bold="1" ss:Color="#243247"/><Alignment ss:Vertical="Center"/></Style>'
        + '<Style ss:ID="Profit"><NumberFormat ss:Format="#,##0.00"/><Font ss:Bold="1" ss:Color="#07824E"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/></Style>'
        + '<Style ss:ID="Loss"><NumberFormat ss:Format="#,##0.00;[Red]-#,##0.00"/><Font ss:Bold="1" ss:Color="#C83245"/><Alignment ss:Horizontal="Right" ss:Vertical="Center"/></Style>'
        + '<Style ss:ID="Pending"><Font ss:Bold="1" ss:Color="#A66A00"/><Interior ss:Color="#FFF5D9" ss:Pattern="Solid"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/></Style>'
        + '<Style ss:ID="Result"><Alignment ss:Horizontal="Center" ss:Vertical="Center"/></Style>'
        + '</Styles>';
      const columns = '<Column ss:Width="105"/><Column ss:Width="270"/><Column ss:Width="115"/><Column ss:Width="115"/><Column ss:Width="78"/><Column ss:Width="125"/>';
      const cell = (value, style = '', type) => {
        if (value === '' || value === null || value === undefined) return '<Cell' + (style ? ' ss:StyleID="' + style + '"' : '') + '/>';
        const numeric = typeof value === 'number' && Number.isFinite(value);
        const cellType = type || (numeric ? 'Number' : 'String');
        const content = numeric ? String(Number(value.toFixed(2))) : xmlEscape(value);
        return '<Cell' + (style ? ' ss:StyleID="' + style + '"' : '') + '><Data ss:Type="' + cellType + '">' + content + '</Data></Cell>';
      };
      const headerRow = '<Row ss:StyleID="Header" ss:Height="32">' + headers.map(value => cell(value, 'Header')).join('') + '</Row>';
      const dataRows = rows.map((row, index) => {
        const [date, symbol, entry, exit, quantity, pnl] = row;
        const dateCell = date ? cell(`${date}T00:00:00.000`, 'Date', 'DateTime') : cell('');
        const pnlStyle = pnl === 'Pending' ? 'Pending' : typeof pnl === 'number' && pnl > 0 ? 'Profit' : typeof pnl === 'number' && pnl < 0 ? 'Loss' : 'Money';
        const resultStyle = exit === 'Pending' || pnl === 'Pending' ? 'Pending' : 'Result';
        const cells = [dateCell, cell(symbol, 'Symbol'), cell(entry === '' ? '' : Number(entry), 'Money'), cell(typeof exit === 'number' ? exit : exit, typeof exit === 'number' ? 'Money' : resultStyle), cell(quantity === '' ? '' : Number(quantity), 'Quantity'), cell(pnl, pnlStyle)];
        return '<Row ss:Height="27"' + (index % 2 ? ' ss:StyleID="Default"' : '') + '>' + cells.join('') + '</Row>';
      }).join('');
      const workbook = '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'
        + styles + '<Worksheet ss:Name="Watchlist"><Table>' + columns + headerRow + dataRows + '</Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><FreezePanes/><FrozenNoSplit/><SplitHorizontal>1</SplitHorizontal><TopRowBottomPane>1</TopRowBottomPane><ActivePane>2</ActivePane></WorksheetOptions></Worksheet></Workbook>';
      const blob = new Blob([workbook], { type: 'application/vnd.ms-excel;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = range.from || range.to
        ? `RECORD-watchlist-${range.from || 'start'}-to-${range.to || 'latest'}.xls`
        : `RECORD-watchlist-all-data-${liveDate}.xls`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (exportError) {
      setError(errorText(exportError));
    } finally {
      setDownloadBusy(false);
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
    const isPastSession = list.tradingDate < indiaDate();
    let confirmationPhrase;
    if (isPastSession) {
      confirmationPhrase = window.prompt(`Delete "${list.name}" and all ${list.stockCount || 0} stocks in this past session?\n\nType this exact phrase in uppercase to continue:\nKON-BANEGA-ROAD-PATI`);
      if (confirmationPhrase !== 'KON-BANEGA-ROAD-PATI') return;
    } else if (!window.confirm(`Delete "${list.name}" and all ${list.stockCount || 0} stocks in it? Your permanent Stock Library will not be changed.`)) return;
    setError('');
    try {
      await api(`/watchlists/${list._id}`, { method: 'DELETE', ...(confirmationPhrase ? { body: JSON.stringify({ confirmationPhrase }) } : {}) });
      setWatchlists(current => current.filter(value => value._id !== list._id));
      if (workspace?._id === list._id) {
        setWorkspace(null);
        setItems([]);
      }
    } catch (deleteError) {
      setError(errorText(deleteError));
    }
  }

  async function addStock(stocks) {
    if (!workspace || saving) return { success: false };
    setSaving(true);
    setError('');
    try {
      const entries = stocks.map(stock => ({ symbol: String(stock.symbol || '').trim().toUpperCase(), stockName: String(stock.stockName || '').trim(), quantity: Number(stock.quantity) > 0 ? Number(stock.quantity) : '' }));
      const result = await api(`/watchlists/${workspace._id}/items/bulk`, { method: 'POST', body: JSON.stringify({ items: entries }) });
      await loadWorkspace(workspace._id);
      await loadWatchlists();
      const summary = result.existingCount
        ? `${result.addedCount} added; ${result.existingCount} already in this watchlist.`
        : '';
      return { success: true, addedCount: result.addedCount, message: summary };
    } catch (addError) {
      const message = errorText(addError);
      setError(message);
      return { success: false, message };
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
    const standardPlanName = ["Tomorrow's Stocks", "Next Trading Day's Stocks", "Today's Stocks"].includes(workspace.name);
    const workspaceName = standardPlanName
      ? isTodayWorkspace ? "Today's Stocks" : workspace.tradingDate > liveDate ? "Next Trading Day's Stocks" : 'Past Session Stocks'
      : workspace.name;
    const linkedTrades = trades.filter(trade => String(trade.watchlistId || '') === String(workspace._id));
    const closedTrades = linkedTrades.filter(trade => trade.status === 'Closed');
    const linkedPnl = closedTrades.reduce((total, trade) => {
      const quantity = Number(trade.quantity) || 0;
      const entry = Number(trade.entry) || 0;
      const exit = Number(trade.exit) || 0;
      return total + (trade.direction === 'Short' ? entry - exit : exit - entry) * quantity - (Number(trade.charges) || 0);
    }, 0);
    const recordedPnlItems = items.map(item => ({ item, pnl: calculateRecordedStockPnl(item) })).filter(row => row.pnl !== null);
    const recordedNetPnl = recordedPnlItems.reduce((total, row) => total + row.pnl, 0);
    const recordedShares = items.reduce((total, item) => total + (Number(item.actualQuantity) || Number(item.quantity) || 0), 0);
    const resultCounts = {
      wins: items.filter(item => item.outcome === 'Win').length,
      losses: items.filter(item => item.outcome === 'Loss').length,
      noTrades: items.filter(item => item.outcome === 'No Trade').length,
      pending: items.filter(item => !item.outcome || outcomeLabel(item.outcome) === 'Pending').length
    };
    const formatRupees = value => value.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
    const sessionOptionMatches = items.flatMap(stock => optionEntries
      .filter(option => option.date === workspace.tradingDate && String(option.symbol || '').toUpperCase() === String(stock.symbol || '').toUpperCase())
      .map(option => ({ stock, option })));
    return (
      <div className="watchlist-workspace">
        <div className="watchlist-workspace-toolbar">
          <button className="btn subtle" type="button" onClick={() => { setWorkspace(null); setShowLibrary(false); }}><ArrowLeft size={16}/> All watchlists</button>
          <button className="text-btn" type="button" onClick={onOpenLibrary}><BookOpen size={15}/> Stock Library</button>
        </div>
        <div className="watchlist-workspace-heading">
          <div><div className="eyebrow">{workspace.tradingType} · {workspace.day}</div><h1>{workspaceName}</h1><div className="watchlist-workspace-dates"><span><CalendarDays size={14}/><b>Traded on</b> {displayDate(workspace.tradingDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span><span><Clock3 size={14}/><b>Created on</b> {displayCreatedDate(workspace.createdAt)}</span></div>{workspace.description && <span>{workspace.description}</span>}</div>
          <div className="watchlist-workspace-total"><strong>{items.length}</strong><span>STOCKS</span></div>
        </div>
        {isTodayWorkspace && <section className="panel daily-result-lock"><div><b>Today's watchlist</b><p>Pending trades can be edited and partially exited. Finalize as Win, Loss or No Trade when finished.</p></div><span className="pill">RESULTS OPEN</span></section>}
        {isPastWorkspace && <section className="panel daily-result-lock"><div><b>Past watchlist</b><p>Pending trades remain editable until you choose a final result. Final results stay locked.</p></div><span className="pill">PENDING OPEN</span></section>}
        {(sessionOptionMatches.length > 0 || optionLoading) && <section className="panel session-option-matches"><div className="panel-head"><div><h3>Matching option trades</h3><p>Same stock and trading date. Stock and option figures are shown separately.</p></div><span className="pill">{optionLoading ? 'Checking…' : `${sessionOptionMatches.length} match${sessionOptionMatches.length === 1 ? '' : 'es'}`}</span></div>{optionLinkNotice && <p className="session-option-notice" role="status">{optionLinkNotice}</p>}{sessionOptionMatches.map(({ stock, option }) => {
          const stockPnl = calculateRecordedStockPnl(stock);
          const stockQty = Number(stock.actualQuantity) || Number(stock.quantity) || 0;
          const stockValue = Number(stock.actualEntry) > 0 && stockQty > 0 ? Number(stock.actualEntry) * stockQty : null;
          const stockReturn = stockPnl !== null && stockValue > 0 ? stockPnl / stockValue * 100 : null;
          const qty = optionQuantity(option);
          const optionPnl = optionRealizedPnl(option);
          const buyPremium = option.action === 'Buy' && Number(option.entry) > 0 && qty > 0 ? Number(option.entry) * qty : null;
          const sellMargin = option.action === 'Sell' && Number(option.marginRequired) > 0 ? Number(option.marginRequired) : null;
          const optionCapital = option.action === 'Buy' ? buyPremium : sellMargin;
          const optionReturn = optionPnl !== null && optionCapital > 0 ? optionPnl / optionCapital * 100 : null;
          const linked = String(option.linkedStock?.itemId || '') === String(stock._id);
          const mayLink = !option.linkedStock?.itemId && ['Win', 'Loss'].includes(stock.outcome) && stockPnl !== null;
          const tone = value => value > 0 ? 'positive' : value < 0 ? 'negative' : 'neutral';
          return <details className="session-option-match" key={`${stock._id}-${option._id}`}><summary><span><b>{stock.stockName || stock.symbol} <i>↔</i> {option.optionType} {option.strike || ''}</b><small>{option.action} · {option.result} · {displayDate(workspace.tradingDate)}</small></span><span className="session-option-pnl"><small>Stock {stockPnl === null ? '—' : formatRupees(stockPnl)}</small><small>Option {optionPnl === null ? 'Open' : formatRupees(optionPnl)}</small></span><ChevronDown size={16}/></summary><div className="session-option-details"><article><header><b>Stock result</b><span className={`result-badge ${(stock.outcome || 'Pending').toLowerCase().replaceAll(' ','-')}`}>{stock.outcome || 'Pending'}</span></header><dl><div><dt>Entry × quantity</dt><dd>{stockValue === null ? '—' : formatRupees(stockValue)}</dd></div><div><dt>Net stock P&amp;L</dt><dd className={stockPnl === null ? '' : tone(stockPnl)}>{stockPnl === null ? 'Not recorded' : formatRupees(stockPnl)}</dd></div><div><dt>Return on trade value</dt><dd>{stockReturn === null ? '—' : `${stockReturn.toFixed(2)}%`}</dd></div><div><dt>Entry / exit</dt><dd>{stock.actualEntry && stock.actualExit ? `${formatRupees(Number(stock.actualEntry))} / ${formatRupees(Number(stock.actualExit))}` : '—'}</dd></div><div><dt>Quantity</dt><dd>{stockQty ? stockQty.toLocaleString('en-IN') : '—'}</dd></div></dl></article><article><header><b>Option result</b><span className={`result-badge ${(option.result || 'Pending').toLowerCase().replaceAll(' ','-')}`}>{option.result}</span></header><dl><div><dt>Contract</dt><dd>{option.contractSymbol || `${option.symbol} ${option.strike || ''} ${option.optionType}`}</dd></div><div><dt>{option.action === 'Buy' ? 'Premium paid' : 'Premium received'}</dt><dd>{Number(option.entry) > 0 && qty ? formatRupees(Number(option.entry) * qty) : '—'}</dd></div><div><dt>{option.action === 'Buy' ? 'Capital basis' : 'Required margin'}</dt><dd>{option.action === 'Buy' ? (buyPremium === null ? '—' : formatRupees(buyPremium)) : (sellMargin === null ? 'Not estimated' : formatRupees(sellMargin))}</dd></div><div><dt>Realized option P&amp;L</dt><dd className={optionPnl === null ? '' : tone(optionPnl)}>{optionPnl === null ? 'Open / not realized' : formatRupees(optionPnl)}</dd></div><div><dt>Return on capital</dt><dd>{optionReturn === null ? '—' : `${optionReturn.toFixed(2)}%`}</dd></div><div><dt>Lots · quantity</dt><dd>{Number(option.lots) || '—'} · {qty ? qty.toLocaleString('en-IN') : '—'}</dd></div></dl></article></div><footer>{linked ? 'Linked to this stock record. Performance remains separated by asset type.' : mayLink ? <button type="button" className="btn subtle" disabled={optionLinkingId === String(option._id)} onClick={event => { event.preventDefault(); linkSessionOption(option, stock); }}>{optionLinkingId === String(option._id) ? 'Linking…' : 'Link these records'}</button> : 'Exact symbol/date match. Link becomes available after a stock Win or Loss is recorded.'}</footer></details>;
        })}</section>}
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
        {isTodayWorkspace && <section className="panel daily-results-list"><div className="panel-head"><div><h3>Set today's result</h3><p>{items.length} planned stocks · update status today; past dates are locked</p></div></div>{items.length ? items.map(item => {
          const resultItem = { ...item, watchlistId: workspace._id };
          const partialPnl = item.actualExitFills?.length ? calculateRecordedStockPnl(item) : null;
          return <React.Fragment key={item._id}>
            <div className="daily-result-row"><div><b>{item.symbol}</b><small>{item.stockName || workspace.name} · {workspace.tradingType}</small>{item.actualExitFills?.length > 0 && <small>Exited {item.actualQuantity - item.actualRemainingQuantity} of {item.actualQuantity} shares · average {formatRupees(item.actualAverageExitPrice)} · realized {partialPnl === null ? '—' : formatRupees(partialPnl)}</small>}{outcomeLabel(item.outcome)==='Pending'&&<LivePrice compact quote={todayQuotes[String(item.symbol||'').toUpperCase()]}/>}</div><div className="result-actions">{['Pending','Win','Loss','No Trade'].map(outcome => <button key={outcome} type="button" disabled={outcomeSaving} className={`result-btn ${outcome.toLowerCase().replaceAll(' ','-')} ${outcomeLabel(item.outcome)===outcome?'selected':''}`} onClick={() => requestOutcome(resultItem, outcome)}>{outcome}</button>)}{outcomeLabel(item.outcome)==='Pending' ? <button type="button" className="btn subtle" disabled={outcomeSaving} onClick={() => editPendingTrade(resultItem)}>Edit trade / partial exit</button> : <button type="button" className="btn subtle" disabled={outcomeSaving} onClick={() => requestOutcome(resultItem, item.outcome)}>Edit result details</button>}</div></div>
            {outcomeEntry?.item._id === item._id && <OutcomeEntryForm entry={outcomeEntry} saving={outcomeSaving} onChange={updateOutcomeEntry} onCancel={() => setOutcomeEntry(null)} onSubmit={submitOutcomeEntry}/>}
          </React.Fragment>;
        }) : <p className="muted">No stocks were planned for this date.</p>}</section>}
        {isPastWorkspace && <section className="panel daily-results-list"><div className="panel-head"><div><h3>Session results</h3><p>Pending records can still be edited; final results are read only.</p></div></div><div className="session-results-summary"><div><small>Stocks</small><b>{items.length}</b></div><div><small>Total shares</small><b>{recordedShares.toLocaleString('en-IN')}</b></div><div><small>Net realized P&amp;L</small><b className={recordedNetPnl > 0 ? 'positive' : recordedNetPnl < 0 ? 'negative' : 'neutral'}>{recordedPnlItems.length ? formatRupees(recordedNetPnl) : '—'}</b></div><div className="session-result-counts"><span className="positive">{resultCounts.wins} wins</span><span className="negative">{resultCounts.losses} losses</span><span className="neutral">{resultCounts.noTrades} no trade</span><span>{resultCounts.pending} pending</span></div></div>{items.map(item => {
          const pnl = calculateRecordedStockPnl(item);
          const quantity = Number(item.actualQuantity) || Number(item.quantity) || 0;
          return <React.Fragment key={item._id}><div className="daily-result-row session-result-row"><div><b>{item.symbol}</b><small>{item.stockName || workspace.name}{quantity ? ` \u00b7 ${quantity.toLocaleString('en-IN')} shares` : ''}</small>{item.actualEntry && item.actualExit && <small>Entry {formatRupees(Number(item.actualEntry))} &rarr; Exit {formatRupees(Number(item.actualExit))}</small>}</div><div className="session-result-value"><span className={`result-badge ${(item.outcome||'Pending').toLowerCase().replaceAll(' ','-')}`}>{outcomeLabel(item.outcome)}</span>{pnl !== null && <b className={pnl > 0 ? 'positive' : pnl < 0 ? 'negative' : 'neutral'}>{formatRupees(pnl)}</b>}{outcomeLabel(item.outcome) === 'Pending' && <div className="result-actions compact"><button type="button" className="btn subtle" onClick={() => editPendingTrade(item)}>Edit pending trade</button>{['Win','Loss','No Trade'].map(outcome => <button key={outcome} type="button" className={`result-btn ${outcome.toLowerCase().replaceAll(' ','-')}`} disabled={outcomeSaving} onClick={() => requestOutcome({ ...item, watchlistId: workspace._id }, outcome)}>{outcome}</button>)}</div>}</div></div>{outcomeEntry?.item._id === item._id && <OutcomeEntryForm entry={outcomeEntry} saving={outcomeSaving} onChange={updateOutcomeEntry} onCancel={() => setOutcomeEntry(null)} onSubmit={submitOutcomeEntry}/>}</React.Fragment>;
        })}</section>}
        {!isTodayWorkspace && !isPastWorkspace && <><div className="stock-list-heading"><div><h2>Stocks in this workspace</h2><span>{items.length} stocks · duplicate symbols are prevented within this watchlist</span></div><label className="stock-search"><Search size={15}/><input placeholder="Filter this watchlist" onChange={event => setFilters(current => ({ ...current, workspaceSearch: event.target.value }))} /></label></div>
        {items.length ? <div className="stock-workspace-list">{items.filter(item => !filters.workspaceSearch || `${item.symbol} ${item.stockName}`.toLowerCase().includes(filters.workspaceSearch.toLowerCase())).map(item => (
          <StockCard key={item._id} item={item} pro={pro} strategies={strategies} quote={todayQuotes[String(item.symbol || '').toUpperCase()]} onUpdate={updateStock} onDelete={deleteStock} onRecordTrade={() => onRecordTrade(item, workspace)}/>
        ))}</div> : <section className="panel watchlist-empty-stocks"><div className="watchlist-empty-icon"><Plus size={21}/></div><h3>No stocks yet</h3><p>Type the first symbol above and press Enter. Your trading date and type are already set.</p></section>}</>}
      </div>
    );
  }

  const holidayDates = marketDays.filter(day => day.isHoliday).map(day => day.date);
  const nextSessionDate = nextTradingDate(liveDate, holidayDates);
  const nextSessionDaysLeft = calendarDaysBetween(liveDate, nextSessionDate);
  const tomorrowDate = calendarTomorrow(liveDate);
  const tomorrowIsHoliday = holidayDates.includes(tomorrowDate);
  return (
    <div className="watchlist-dashboard">
      <div className="page-head"><div><div className="eyebrow">{isNativeAndroidApp() ? "YOUR TRADING LISTS" : "WATCHLIST SESSION"}</div><h1>{isNativeAndroidApp() ? "Watchlists" : displayDate(liveDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</h1><p>{isNativeAndroidApp() ? 'Plan stocks for the next trading session and record results.' : `Today’s stocks and results · Next session ${displayDate(nextSessionDate, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}`}</p></div><div className="watchlist-header-actions"><label className="tomorrow-holiday-toggle"><input type="checkbox" checked={tomorrowIsHoliday} disabled={holidaySaving} onChange={event => setTomorrowHoliday(event.target.checked)}/><span>Tomorrow ({displayDate(tomorrowDate, { day: 'numeric', month: 'short' })}) is a holiday</span></label><button className="btn subtle" type="button" onClick={() => setShowCreate(value => !value)}><Plus size={17}/>{showCreate ? 'Close form' : 'Create Watchlist'}</button></div></div>
      <section className="panel today-stocks-panel" id="today-stocks">
        <div className="panel-head"><div><div className="eyebrow">LIVE DATE SYNC · {dayForDate(liveDate).toUpperCase()}</div><h3>Today's Stocks</h3><p>Stocks planned for today appear here automatically when the date changes.</p></div><button className="btn subtle" type="button" onClick={exportDailyResults}><Download size={15}/> Export all results</button></div>
        {todayItems.length > 0 && <div className="today-result-counts"><span><b>{todayItems.filter(item => item.outcome === 'Win').length}</b> Wins</span><span><b>{todayItems.filter(item => item.outcome === 'Loss').length}</b> Losses</span><span><b>{todayItems.filter(item => item.outcome === 'No Trade').length}</b> No Trade</span><span><b>{todayItems.filter(item => outcomeLabel(item.outcome) === 'Pending').length}</b> Pending</span></div>}
        {todayLoading ? <p className="muted">Loading today's stocks…</p> : todayItems.length ? <><div className="today-session-summary"><article><span>Net P&amp;L</span><b className={todayItems.reduce((sum,item)=>sum+(calculateRecordedStockPnl(item)||0),0)>=0?'positive':'negative'}>{formatRupees(todayItems.reduce((sum,item)=>sum+(calculateRecordedStockPnl(item)||0),0))}</b></article><article><span>Stocks</span><b>{todayItems.length}</b></article><article><span>Wins</span><b className="positive">{todayItems.filter(item=>item.outcome==='Win').length}</b></article><article><span>Losses</span><b className="negative">{todayItems.filter(item=>item.outcome==='Loss').length}</b></article></div><div className="today-session-table-wrap"><table className="today-session-table"><thead><tr><th>Stock</th><th>Result</th><th>Entry ₹</th><th>Exit ₹</th><th>Qty</th><th>P&amp;L</th><th>Margin</th></tr></thead><tbody>{todayItems.map(item=>{const outcome=outcomeLabel(item.outcome);const rowPnl=calculateRecordedStockPnl(item);const quantity=Number(item.actualQuantity)||Number(item.quantity)||0;return <React.Fragment key={item._id}><tr><td><b>{item.symbol}</b><small>{item.stockName||item.watchlistName||'Stock'}</small></td><td><span className={`result-badge ${outcome.toLowerCase().replaceAll(' ','-')}`}>{outcome}</span><div className="today-session-result-actions">{['Win','Loss','No Trade'].map(result=><button key={result} className={`result-btn ${result.toLowerCase().replaceAll(' ','-')} ${outcome===result?'selected':''}`} type="button" disabled={outcomeSaving} onClick={()=>requestOutcome(item,result)}>{result==='No Trade'?'No trade':result}</button>)}<button type="button" className="btn subtle" disabled={outcomeSaving} onClick={()=>outcome==='Pending'?editPendingTrade(item):requestOutcome(item,item.outcome)}>Edit</button></div></td><td>{Number(item.actualEntry)>0?formatRupees(Number(item.actualEntry)):'—'}</td><td>{Number(item.actualExit)>0?formatRupees(Number(item.actualExit)):'—'}</td><td>{quantity?quantity.toLocaleString('en-IN'):'—'}</td><td className={rowPnl===null?'neutral':rowPnl>0?'positive':rowPnl<0?'negative':'neutral'}>{formatRupees(rowPnl??0)}</td><td><details className="today-session-margin"><summary>Check FYERS margin</summary><FuturesMarginEstimate symbol={item.symbol}/></details></td></tr>{outcomeEntry?.item._id===item._id&&<tr className="today-session-form-row"><td colSpan="7"><OutcomeEntryForm entry={outcomeEntry} saving={outcomeSaving} onChange={updateOutcomeEntry} onCancel={()=>setOutcomeEntry(null)} onSubmit={submitOutcomeEntry}/></td></tr>}</React.Fragment>;})}</tbody></table></div><div className="today-stock-chips today-session-mobile">{todayItems.map(item => <div className="today-stock-entry-wrap" key={item._id}>
          <div className="today-stock-chip"><b>{item.symbol}</b>{outcomeLabel(item.outcome)==='Pending'&&<LivePrice compact quote={todayQuotes[String(item.symbol||'').toUpperCase()]}/>}<span>{item.tradingType}</span><span className={`result-badge ${outcomeLabel(item.outcome).toLowerCase().replaceAll(' ','-')}`}>{outcomeLabel(item.outcome)}</span><div className="result-actions compact">{['Pending','Win','Loss','No Trade'].map(outcome => <button key={outcome} className={`result-btn ${outcome.toLowerCase().replaceAll(' ','-')} ${outcomeLabel(item.outcome)===outcome?'selected':''}`} type="button" disabled={outcomeSaving} onClick={() => requestOutcome(item, outcome)}>{outcome}</button>)}{outcomeLabel(item.outcome)==='Pending'&&<button type="button" className="btn subtle" disabled={outcomeSaving} onClick={() => editPendingTrade(item)}>Edit trade</button>}</div></div>
          <FuturesMarginEstimate symbol={item.symbol}/>
          {outcomeEntry?.item._id === item._id && <OutcomeEntryForm entry={outcomeEntry} saving={outcomeSaving} onChange={updateOutcomeEntry} onCancel={() => setOutcomeEntry(null)} onSubmit={submitOutcomeEntry}/>}
        </div>)}</div></> : <div className="today-empty"><span>No planned stocks for today yet.</span><small>Use “Add Stock for Tomorrow” today. The list will move here automatically tomorrow.</small></div>}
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
      {pro && <div className="watchlist-pro-summary"><section className="panel"><span>Total workspaces</span><b>{watchlists.length}</b></section></div>}
      <WatchlistFilters filters={filters} onChange={setFilters} pro={pro} onReset={() => setFilters(emptyFilters)}/>
      <div className="watchlist-results-heading"><div><h2>Watchlist history</h2><span>{filteredWatchlists.length} of {watchlists.length} workspaces · records remain available until deleted</span></div><button className="text-btn" type="button" onClick={loadWatchlists}><RefreshCw size={14}/> Refresh</button></div>
      {loading ? <section className="panel watchlist-loading"><RefreshCw className="spin" size={20}/> Loading your watchlists…</section>
        : filteredWatchlists.length ? <div className="watchlist-workspace-grid">{filteredWatchlists.map(list => <WatchlistCard key={list._id} watchlist={list} pro={pro} onOpen={value => loadWorkspace(value._id)} onStatus={updateWatchlist} onDelete={deleteWatchlist}/>)}</div>
          : <section className="panel watchlist-empty"><div className="watchlist-empty-icon"><CalendarDays size={21}/></div><h3>{watchlists.length ? 'No matching watchlists' : 'Create your first watchlist'}</h3><p>{watchlists.length ? 'Adjust your filters or clear them to see your full history.' : 'Choose a name, trading date, and type. Then open it to quickly add stocks.'}</p>{!watchlists.length && <button className="btn primary" type="button" onClick={() => setShowCreate(true)}><Plus size={16}/> Create Watchlist</button>}</section>}
      <section className="panel watchlist-download-panel">
        <div className="watchlist-download-copy"><span className="watchlist-download-icon"><Download size={19}/></span><div><h2>Download Data</h2><p>Download a formatted Excel sheet with Date, Symbol / Name, Entry, Exit, Qty, and P&amp;L.</p></div></div>
        <button className="btn primary" type="button" disabled={downloadBusy} onClick={() => exportDailyResults()}><Download size={16}/>{downloadBusy ? 'Preparing…' : 'Download all data'}</button>
        <div className="watchlist-download-custom"><b>Custom date range</b><label>From<input type="date" value={downloadFrom} onChange={event => setDownloadFrom(event.target.value)}/></label><label>To<input type="date" value={downloadTo} onChange={event => setDownloadTo(event.target.value)}/></label><button className="btn subtle" type="button" disabled={downloadBusy || (!downloadFrom && !downloadTo)} onClick={() => exportDailyResults({ from: downloadFrom, to: downloadTo })}><Download size={15}/> Download selected dates</button></div>
      </section>
    </div>
  );
}
