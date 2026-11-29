import React, { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowDownRight, ArrowUpRight, Minus, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import StockAutocomplete from '../../components/StockAutocomplete.jsx';
import useLiveQuotes from '../../hooks/useLiveQuotes.js';
import { api } from '../../services/api.js';
import './live-market.css';

const formatPrice = value => Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatChange = value => `${Number(value) > 0 ? '+' : Number(value) < 0 ? '−' : ''}${formatPrice(Math.abs(Number(value) || 0))}`;

export default function LiveMarketPage() {
  const [stocks, setStocks] = useState([]);
  const [symbol, setSymbol] = useState('');
  const [selectedStock, setSelectedStock] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('symbol');

  async function loadStocks() {
    setError('');
    try {
      const result = await api('/stock-library');
      setStocks(result.stocks || []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load saved market stocks.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadStocks(); }, []);

  const symbols = useMemo(() => stocks.map(stock => stock.symbol), [stocks]);
  const quotes = useLiveQuotes(symbols);
  const visibleStocks = useMemo(() => {
    const filtered = stocks.filter(stock => `${stock.symbol} ${stock.stockName || ''}`.toLowerCase().includes(search.trim().toLowerCase()));
    return filtered.sort((a, b) => {
      if (sort === 'gainers') return (Number(quotes[b.symbol]?.changePercent) || 0) - (Number(quotes[a.symbol]?.changePercent) || 0);
      if (sort === 'losers') return (Number(quotes[a.symbol]?.changePercent) || 0) - (Number(quotes[b.symbol]?.changePercent) || 0);
      return a.symbol.localeCompare(b.symbol);
    });
  }, [stocks, search, sort, quotes]);
  const quoteStats = useMemo(() => {
    const values = Object.values(quotes);
    return { live: values.length, up: values.filter(quote => Number(quote.change) > 0).length, down: values.filter(quote => Number(quote.change) < 0).length };
  }, [quotes]);

  async function addStock(event) {
    event.preventDefault();
    const cleanSymbol = String(selectedStock?.symbol || symbol).trim().toUpperCase();
    if (!cleanSymbol || saving) return;
    setSaving(true);
    setError('');
    try {
      const result = await api('/stock-library', { method: 'POST', body: JSON.stringify({ stocks: [{ symbol: cleanSymbol, stockName: selectedStock?.name || '' }] }) });
      setStocks(result.stocks || []);
      setSymbol('');
      setSelectedStock(null);
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : 'Could not add this stock.');
    } finally {
      setSaving(false);
    }
  }

  async function removeStock(stock) {
    if (!window.confirm(`Remove ${stock.symbol} from your saved stock list?`)) return;
    setError('');
    try {
      await api(`/stock-library/${stock._id}`, { method: 'DELETE' });
      setStocks(current => current.filter(item => item._id !== stock._id));
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : 'Could not remove this stock.');
    }
  }

  return <div className="live-market-page">
    <header className="page-head"><div><div className="eyebrow">WORKSPACE · LIVE QUOTES</div><h1>Live Market</h1><p>Build your own live list. Quotes refresh automatically while this page is open.</p></div><span className={`live-market-status${quoteStats.live ? ' connected' : ''}`}><i/>{quoteStats.live ? 'Live · FYERS' : 'Waiting for FYERS'}</span></header>
    <section className="live-market-summary" aria-label="Live market summary"><div><small>Saved stocks</small><b>{stocks.length}</b></div><div><small>Live quotes</small><b>{quoteStats.live}</b></div><div className="market-positive"><small>Advancing</small><b>{quoteStats.up}</b></div><div className="market-negative"><small>Declining</small><b>{quoteStats.down}</b></div></section>
    <section className="panel live-market-add"><div><span className="live-market-add-icon"><Plus size={18}/></span><div><h2>Add to Live Market</h2><p>Search NSE stocks or indices, then add them to your personal live list.</p></div></div><form onSubmit={addStock}><label className="live-market-search"><span className="sr-only">Search stock or index</span><StockAutocomplete value={symbol} onChange={event => { setSymbol(event.target.value.toUpperCase()); setSelectedStock(null); }} onSelect={stock => { setSymbol(stock.symbol); setSelectedStock(stock); }} placeholder="Search symbol or company name" autoComplete="off"/></label><button type="submit" className="btn primary" disabled={saving || !symbol.trim()}><Plus size={16}/>{saving ? 'Adding…' : 'Add stock'}</button></form></section>
    {error && <div className="live-market-error" role="alert">{error}</div>}
    <section className="panel live-market-list"><div className="live-market-list-head"><div><span className="eyebrow">YOUR SAVED LIST</span><h2>Tracked stocks</h2><p>Each quote refreshes about every 10 seconds.</p></div><button type="button" className="icon-btn live-market-refresh" onClick={loadStocks} aria-label="Refresh saved stocks"><RefreshCw size={16}/></button></div>
      <div className="live-market-tools"><label><Search size={16}/><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Filter your list"/></label><select value={sort} onChange={event => setSort(event.target.value)} aria-label="Sort live market stocks"><option value="symbol">Symbol A–Z</option><option value="gainers">Top gainers</option><option value="losers">Top losers</option></select></div>
      {loading ? <div className="live-market-empty"><RefreshCw className="spin" size={19}/> Loading your saved stocks…</div> : visibleStocks.length ? <div className="live-market-table-wrap"><table className="live-market-table"><thead><tr><th>Stock</th><th>Last price</th><th>Change</th><th>Open</th><th>High</th><th>Low</th><th aria-label="Actions"/></tr></thead><tbody>{visibleStocks.map(stock => {
        const quote = quotes[String(stock.symbol).toUpperCase()];
        const change = Number(quote?.change || 0);
        const Trend = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : Minus;
        return <tr key={stock._id}><td data-label="Stock"><b>{stock.symbol}</b><small>{stock.stockName || 'NSE security'}</small></td><td data-label="Last price" className="live-market-price">{quote ? `₹${formatPrice(quote.price)}` : '—'}{quote?.instrumentType === 'Futures' && <small className="market-fut-tag">FUT</small>}</td><td data-label="Change" className={`live-market-change${quote ? change > 0 ? ' up' : change < 0 ? ' down' : '' : ''}`}>{quote ? <><Trend size={14}/>{formatChange(quote.change)} ({formatChange(quote.changePercent)}%)</> : '—'}</td><td data-label="Open">{quote?.open ? `₹${formatPrice(quote.open)}` : '—'}</td><td data-label="High">{quote?.high ? `₹${formatPrice(quote.high)}` : '—'}</td><td data-label="Low">{quote?.low ? `₹${formatPrice(quote.low)}` : '—'}</td><td data-label="Remove"><button type="button" className="icon-btn danger" onClick={() => removeStock(stock)} aria-label={`Remove ${stock.symbol}`}><Trash2 size={15}/></button></td></tr>;
      })}</tbody></table></div> : <div className="live-market-empty"><Activity size={23}/><b>{search ? 'No matching stocks' : 'Your live list is empty'}</b><span>{search ? 'Try another symbol or company name.' : 'Search for a stock above to start building your live market list.'}</span></div>}
      {!loading && stocks.length > 0 && Object.keys(quotes).length === 0 && <p className="live-market-help">No live quotes yet. Make sure FYERS is connected in Settings and the market feed is available.</p>}
    </section>
  </div>;
}
