import React, { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Plus, Pencil, Trash2, X, RefreshCw, Share2, Download } from 'lucide-react';
import { api } from '../../services/api.js';
import { indiaDate } from '../../utils/trading.js';
import StockAutocomplete from '../../components/StockAutocomplete.jsx';
import './sheets.css';

const emptyForm = () => ({ symbol: '', date: indiaDate(), entry: '', tp: '', sl: '', quantity: '', result: 'Pending' });
const displayDate = value => new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
}).format(new Date(`${value}T12:00:00+05:30`));
const xmlEscape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
const sheetPnl = entry => {
  const price = entry.result === 'TP Hit' ? Number(entry.tp) : entry.result === 'SL Hit' ? Number(entry.sl) : null;
  const buyPrice = Number(entry.entry);
  const quantity = Number(entry.quantity);
  return price !== null && Number.isFinite(price) && Number.isFinite(buyPrice) && buyPrice > 0 && Number.isInteger(quantity) && quantity > 0
    ? (price - buyPrice) * quantity
    : null;
};
const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(value);

export default function SheetsPage() {
  const [entries, setEntries] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState('');
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadEntries() {
    setLoading(true);
    setError('');
    try {
      const result = await api('/sheets');
      setEntries(result.entries || []);
    } catch (loadError) {
      setError(loadError.message || 'Could not load your sheets.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadEntries(); }, []);

  const pendingCount = useMemo(() => entries.filter(entry => entry.result === 'Pending').length, [entries]);
  const totalPnl = useMemo(() => entries.reduce((sum, entry) => sum + (sheetPnl(entry) ?? 0), 0), [entries]);
  const previewPnl = sheetPnl({ ...form, entry: Number(form.entry), tp: Number(form.tp), sl: Number(form.sl), quantity: Number(form.quantity) });

  function updateForm(key, value) {
    setForm(current => ({ ...current, [key]: value }));
  }

  async function saveEntry(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    const payload = { ...form, symbol: form.symbol.trim().toUpperCase(), entry: Number(form.entry), tp: Number(form.tp), sl: Number(form.sl), quantity: Number(form.quantity) };
    try {
      const result = await api(editingId ? `/sheets/${editingId}` : '/sheets', {
        method: editingId ? 'PUT' : 'POST', body: JSON.stringify(payload)
      });
      setEntries(current => editingId
        ? current.map(entry => entry._id === editingId ? { ...entry, ...result.entry } : entry).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
        : [result.entry, ...current].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)));
      setForm(emptyForm());
      setEditingId('');
      setNotice(editingId ? 'Sheet entry updated.' : 'Stock added to Sheets.');
    } catch (saveError) {
      setError(saveError.message || 'Could not save this stock.');
    } finally {
      setSaving(false);
    }
  }

  function editEntry(entry) {
    setEditingId(entry._id);
    setForm({ symbol: entry.symbol, date: entry.date, entry: entry.entry ? String(entry.entry) : '', tp: String(entry.tp), sl: String(entry.sl), quantity: entry.quantity ? String(entry.quantity) : '', result: entry.result || 'Pending' });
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

  async function updateResult(entry, result) {
    setUpdatingId(entry._id);
    setError('');
    try {
      const saved = await api(`/sheets/${entry._id}`, {
        method: 'PUT',
        body: JSON.stringify({ symbol: entry.symbol, date: entry.date, entry: Number(entry.entry), tp: Number(entry.tp), sl: Number(entry.sl), quantity: Number(entry.quantity), result })
      });
      setEntries(current => current.map(value => value._id === entry._id ? { ...value, ...saved.entry } : value));
    } catch (updateError) {
      setError(updateError.message || 'Could not update the result.');
    } finally {
      setUpdatingId('');
    }
  }

  function createExcelFile() {
    const headers = ['Symbol', 'Date', 'Entry', 'TP', 'SL', 'Quantity', 'Result', 'Profit / Loss'];
    const xmlRow = cells => `<Row>${cells.map(([value, type = 'String']) => `<Cell><Data ss:Type="${type}">${xmlEscape(value)}</Data></Cell>`).join('')}</Row>`;
    const rows = entries.map(entry => [[entry.symbol], [entry.date], [Number(entry.entry), 'Number'], [Number(entry.tp), 'Number'], [Number(entry.sl), 'Number'], [Number(entry.quantity), 'Number'], [entry.result], ...(sheetPnl(entry) === null ? [[]] : [[sheetPnl(entry), 'Number']])]);
    const workbook = `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Sheets"><Table>${xmlRow(headers.map(value => [value]))}${rows.map(xmlRow).join('')}</Table></Worksheet></Workbook>`;
    return new File([workbook], `RECORD-Sheets-${indiaDate()}.xls`, { type: 'application/vnd.ms-excel' });
  }

  function downloadExcel() {
    const file = createExcelFile();
    const blob = new Blob([file], { type: file.type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = file.name;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function shareExcel() {
    if (!entries.length || sharing) return;
    setError(''); setNotice(''); setSharing(true);
    try {
      const file = createExcelFile();
      const shareData = { title: 'RECORD Sheets', text: `Latest RECORD Sheets export · ${entries.length} stocks`, files: [file] };
      if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function' || !navigator.canShare({ files: [file] })) {
        downloadExcel();
        setNotice('This browser cannot open a file share sheet. The latest Excel file was downloaded instead.');
        return;
      }
      await navigator.share(shareData);
      setNotice('Latest Excel file shared.');
    } catch (shareError) {
      if (shareError?.name !== 'AbortError') setError(shareError.message || 'Could not share the Excel file. Try Download Excel instead.');
    } finally { setSharing(false); }
  }

  return <div className="sheets-page">
    <header className="page-head sheets-heading">
      <div><div className="eyebrow">YOUR STOCK PLAN</div><h1>Sheets</h1><p>Save entry, target, stop loss, and quantity. Mark TP Hit or SL Hit to calculate profit or loss automatically.</p></div>
      <div className="sheets-export-actions"><button className="btn primary" type="button" onClick={shareExcel} disabled={!entries.length || sharing}><Share2 size={16}/>{sharing ? 'Preparing file…' : 'Share Excel'}</button><button className="btn subtle" type="button" onClick={downloadExcel} disabled={!entries.length}><Download size={16}/> Download Excel</button></div>
    </header>

    <section className="sheets-overview" aria-label="Sheet totals">
      <article className="panel sheets-count-card"><span className="sheets-count-icon"><FileSpreadsheet size={20}/></span><div><small>Total stocks saved</small><strong>{entries.length}</strong></div></article>
      <article className="panel sheets-count-card"><span className="sheets-pending-icon"><RefreshCw size={19}/></span><div><small>Pending results</small><strong>{pendingCount}</strong></div></article>
      <article className={`panel sheets-count-card ${totalPnl > 0 ? 'profit' : totalPnl < 0 ? 'loss' : ''}`}><span className="sheets-pnl-icon">₹</span><div><small>Calculated P&amp;L</small><strong>{money(totalPnl)}</strong></div></article>
    </section>

    <form className="panel sheets-entry-form" onSubmit={saveEntry}>
      <div className="panel-head"><div><h2>{editingId ? 'Update stock' : 'Add a stock'}</h2><p>Enter entry, TP, SL, and quantity. Later, choose TP Hit or SL Hit to calculate the result.</p></div>{editingId && <button className="icon-btn" type="button" onClick={() => { setEditingId(''); setForm(emptyForm()); }} aria-label="Cancel edit"><X size={17}/></button>}</div>
      <div className="sheets-form-grid">
        <label>Stock name / symbol<StockAutocomplete required maxLength="30" value={form.symbol} onChange={event => updateForm('symbol', event.target.value)} onSelect={stock => setForm(current => ({ ...current, symbol: stock.symbol, quantity: stock.lotSize ? String(stock.lotSize) : '' }))} placeholder="Type a company name or symbol" autoComplete="off"/></label>
        <label>Date<input type="date" required value={form.date} onChange={event => updateForm('date', event.target.value)}/></label>
        <label>Entry price<input type="number" required min="0.01" step="0.01" value={form.entry} onChange={event => updateForm('entry', event.target.value)} placeholder="0.00"/></label>
        <label>Target price (TP)<input type="number" required min="0.01" step="0.01" value={form.tp} onChange={event => updateForm('tp', event.target.value)} placeholder="0.00"/></label>
        <label>Stop loss (SL)<input type="number" required min="0.01" step="0.01" value={form.sl} onChange={event => updateForm('sl', event.target.value)} placeholder="0.00"/></label>
        <label title="Selecting an NSE F&O stock prefills its current lot size; you can edit it.">Quantity · F&amp;O lot auto-fills<input type="number" required min="1" step="1" value={form.quantity} onChange={event => updateForm('quantity', event.target.value)} placeholder="Shares"/></label>
        <label>Result<select value={form.result} onChange={event => updateForm('result', event.target.value)}><option>Pending</option><option>TP Hit</option><option>SL Hit</option>{['Win','Loss','No Trade'].includes(form.result) && <option>{form.result}</option>}</select></label>
      </div>
      {form.result !== 'Pending' && <div className={`sheets-pnl-preview ${previewPnl === null ? 'unavailable' : previewPnl > 0 ? 'profit' : previewPnl < 0 ? 'loss' : 'flat'}`} aria-live="polite"><span>{previewPnl === null ? 'Enter entry, target, stop loss, and quantity to calculate P&L.' : previewPnl > 0 ? 'Calculated profit' : previewPnl < 0 ? 'Calculated loss' : 'Break-even'}</span>{previewPnl !== null && <b>{money(previewPnl)}</b>}</div>}
      {error && <p className="sheets-message error" role="alert">{error}</p>}
      {notice && <p className="sheets-message success" role="status">{notice}</p>}
      <div className="sheets-form-actions"><span>Saved privately to your account</span><button className="btn primary" type="submit" disabled={saving || !form.symbol.trim() || !form.date || !form.entry || !form.tp || !form.sl || !form.quantity}>{saving ? 'Saving…' : <><Plus size={16}/>{editingId ? 'Save changes' : 'Add stock'}</>}</button></div>
    </form>

    <section className="sheets-list-section">
      <div className="sheets-list-heading"><div><h2>All stocks</h2><p>{entries.length} {entries.length === 1 ? 'stock' : 'stocks'} saved</p></div><button className="text-btn" type="button" onClick={loadEntries} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
      {loading ? <div className="panel sheets-empty"><span className="loading-ring"/><b>Loading your sheets…</b></div>
        : entries.length ? <div className="sheets-entry-list">{entries.map(entry => <article className="panel sheets-entry-card" key={entry._id}>
          <div className="sheets-stock-identity"><span className="sheets-symbol-mark">{entry.symbol.slice(0, 1)}</span><div><h3>{entry.symbol}</h3><small>{displayDate(entry.date)}</small></div></div>
          <div className="sheets-price"><small>ENTRY</small><b>{entry.entry ? money(entry.entry) : '—'}</b></div>
          <div className="sheets-price"><small>TP</small><b>{Number(entry.tp).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></div>
          <div className="sheets-price"><small>SL</small><b>{Number(entry.sl).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></div>
          <div className="sheets-price"><small>QTY</small><b>{entry.quantity || '—'}</b></div>
          <div className="sheets-result-block"><select className={`sheets-result sheets-result-select ${entry.result.toLowerCase().replaceAll(' ', '-')}`} aria-label={`Result for ${entry.symbol}`} value={entry.result} disabled={updatingId === entry._id} onChange={event => updateResult(entry, event.target.value)}><option>Pending</option><option>TP Hit</option><option>SL Hit</option>{['Win','Loss','No Trade'].includes(entry.result) && <option>{entry.result}</option>}</select>{sheetPnl(entry) !== null && <b className={`sheets-realized ${sheetPnl(entry) > 0 ? 'profit' : sheetPnl(entry) < 0 ? 'loss' : 'flat'}`}>{money(sheetPnl(entry))}</b>}</div>
          <div className="sheets-entry-actions"><button className="icon-btn" type="button" onClick={() => editEntry(entry)} aria-label={`Edit ${entry.symbol}`}><Pencil size={15}/></button><button className="icon-btn sheets-delete" type="button" onClick={() => deleteEntry(entry)} aria-label={`Delete ${entry.symbol}`}><Trash2 size={15}/></button></div>
        </article>)}</div>
        : <div className="panel sheets-empty"><span className="sheets-empty-icon"><FileSpreadsheet size={22}/></span><b>No stocks in Sheets yet</b><p>Add your first stock above. Your saved plans will appear here.</p></div>}
    </section>
  </div>;
}
