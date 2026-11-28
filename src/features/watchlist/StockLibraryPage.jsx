import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, Check, Plus, Search, Trash2, X } from 'lucide-react';
import { api } from '../../services/api.js';
import { displayDate } from './constants.js';
import StockAutocomplete from '../../components/StockAutocomplete.jsx';

const messageFor = error => error instanceof Error ? error.message : 'Something went wrong.';

export default function StockLibraryPage({ pro }) {
  const [stocks, setStocks] = useState([]);
  const [watchlists, setWatchlists] = useState([]);
  const [selected, setSelected] = useState([]);
  const [targetId, setTargetId] = useState('');
  const [symbol, setSymbol] = useState('');
  const [selectedName, setSelectedName] = useState('');
  const [search, setSearch] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [showBulk, setShowBulk] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const symbolRef = useRef(null);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [libraryResult, listResult] = await Promise.all([api('/stock-library'), api('/watchlists')]);
      setStocks(libraryResult.stocks);
      setWatchlists(listResult.watchlists);
      setTargetId(current => current || listResult.watchlists[0]?._id || '');
    } catch (loadError) {
      setError(messageFor(loadError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  const visibleStocks = stocks.filter(stock => `${stock.symbol} ${stock.stockName}`.toLowerCase().includes(search.trim().toLowerCase()));

  async function addStocks(rows) {
    setSaving(true);
    setError('');
    try {
      const result = await api('/stock-library', { method: 'POST', body: JSON.stringify({ stocks: rows }) });
      setStocks(result.stocks);
      setSymbol('');
      setSelectedName('');
      setBulkText('');
      symbolRef.current?.focus();
    } catch (addError) {
      setError(messageFor(addError));
    } finally {
      setSaving(false);
    }
  }

  async function submitSingle(event) {
    event.preventDefault();
    if (!symbol.trim() || saving) return;
    const enteredValue = symbol.trim();
    const hasName = enteredValue.includes(' ');
    await addStocks([{
      symbol: (hasName ? enteredValue.split(/\s+/)[0] : enteredValue).toUpperCase(),
      stockName: selectedName || (hasName ? enteredValue : '')
    }]);
  }

  async function submitBulk(event) {
    event.preventDefault();
    const rows = bulkText.split(/[\n,;]+/).map(line => line.trim()).filter(Boolean).map(line => {
      const [value, ...name] = line.split('|');
      return { symbol: value.trim().toUpperCase(), stockName: name.join('|').trim() };
    });
    if (rows.length) await addStocks(rows);
  }

  async function deleteStock(stock) {
    if (!window.confirm(`Remove ${stock.symbol} from your permanent Stock Library? Dated watchlists will not be changed.`)) return;
    setError('');
    try {
      await api(`/stock-library/${stock._id}`, { method: 'DELETE' });
      setStocks(current => current.filter(value => value._id !== stock._id));
      setSelected(current => current.filter(id => id !== stock._id));
    } catch (deleteError) {
      setError(messageFor(deleteError));
    }
  }

  async function addSelectedToWatchlist() {
    if (!targetId || !selected.length) return;
    setSaving(true);
    setError('');
    try {
      const items = stocks.filter(stock => selected.includes(stock._id)).map(({ symbol: stockSymbol, stockName: name }) => ({ symbol: stockSymbol, stockName: name }));
      const result = await api(`/watchlists/${targetId}/items/bulk`, { method: 'POST', body: JSON.stringify({ items }) });
      setSelected([]);
      setError(`${result.addedCount} added${result.existingCount ? ` · ${result.existingCount} already existed` : ''}.`);
    } catch (addError) {
      setError(messageFor(addError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="stock-library-page">
      <div className="page-head"><div><div className="eyebrow">PERMANENT FAVOURITES</div><h1>Stock Library</h1><p>Keep a reusable list of stocks. Removing one from a dated watchlist never removes it from this library.</p></div><span className={`mode-badge ${pro ? 'pro' : 'basic'}`}>{pro ? 'PRO MODE' : 'BASIC MODE'}</span></div>
      <section className="panel library-add-panel">
        <div className="panel-head"><div><h3><BookOpen size={16}/> Save a favourite stock</h3><p>Add it once, then select it for any dated watchlist.</p></div></div>
        <form className="stock-quick-add" onSubmit={submitSingle}>
          <label className="quick-add-symbol"><span>Stock Symbol / Name</span><StockAutocomplete ref={symbolRef} autoFocus value={symbol} onChange={event => { setSymbol(event.target.value); setSelectedName(''); }} onSelect={stock => { setSymbol(stock.symbol); setSelectedName(stock.name); }} placeholder="Type a company name or symbol" autoComplete="off"/></label>
          <button className="btn primary" type="submit" disabled={saving || !symbol.trim()}><Plus size={16}/>{saving ? 'Saving…' : 'Save to Library'}</button>
        </form>
        {pro && <details className="bulk-stock-add library-bulk"><summary><Plus size={14}/> Bulk save stocks</summary><form onSubmit={submitBulk}><label>One symbol per line; optional name after a pipe<textarea rows="3" value={bulkText} onChange={event => setBulkText(event.target.value)} placeholder={'RELIANCE | Reliance Industries\\nTCS\\nINFY'} /></label><button className="btn subtle" disabled={saving || !bulkText.trim()}>Save list</button></form></details>}
      </section>
      {error && <div className="watchlist-error" role="status">{error}<button type="button" onClick={() => setError('')} aria-label="Dismiss message"><X size={15}/></button></div>}
      <div className="library-toolbar">
        <label className="stock-search"><Search size={16}/><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search library"/></label>
        <span>{visibleStocks.length} of {stocks.length} stocks</span>
      </div>
      {visibleStocks.length > 0 && <section className="panel library-transfer-panel">
        <div><b>Add selected to a dated watchlist</b><span>Select several favourites, then choose a workspace.</span></div>
        <label className="library-target"><span className="sr-only">Target watchlist</span><select value={targetId} onChange={event => setTargetId(event.target.value)}><option value="">Select a watchlist</option>{watchlists.map(list => <option key={list._id} value={list._id}>{displayDate(list.tradingDate)} · {list.name} · {list.tradingType}</option>)}</select></label>
        <button className="btn primary" type="button" disabled={saving || !targetId || !selected.length} onClick={addSelectedToWatchlist}><Check size={15}/>Add {selected.length} selected</button>
      </section>}
      {loading ? <section className="panel watchlist-loading">Loading your Stock Library…</section> : visibleStocks.length ? (
        <div className="library-stock-list">{visibleStocks.map(stock => (
          <article className="library-stock-row" key={stock._id}>
            <label className="library-stock-select"><input type="checkbox" checked={selected.includes(stock._id)} onChange={event => setSelected(value => event.target.checked ? [...value, stock._id] : value.filter(id => id !== stock._id))}/><span className="sr-only">Select {stock.symbol}</span></label>
            <div className="library-stock-identity"><strong>{stock.symbol}</strong><span>{stock.stockName || 'No stock name'}</span></div>
            <small>Saved {new Date(stock.createdAt).toLocaleDateString('en-IN')}</small>
            <button className="mini-action danger" type="button" onClick={() => deleteStock(stock)} aria-label={`Delete ${stock.symbol} from library`}><Trash2 size={15}/></button>
          </article>
        ))}</div>
      ) : <section className="panel watchlist-empty"><div className="watchlist-empty-icon"><BookOpen size={21}/></div><h3>{stocks.length ? 'No matching stocks' : 'Your Stock Library is empty'}</h3><p>{stocks.length ? 'Try another search.' : 'Save favourites here to reuse them in future dated workspaces.'}</p></section>}
      {!watchlists.length && !loading && <div className="library-no-watchlists"><span>No watchlists yet.</span><span>Create one on the Watchlists page when you are ready.</span></div>}
    </div>
  );
}
