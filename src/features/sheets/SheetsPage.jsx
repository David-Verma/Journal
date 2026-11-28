import React, { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Plus, Pencil, Trash2, X, RefreshCw } from 'lucide-react';
import { api } from '../../services/api.js';
import { indiaDate } from '../../utils/trading.js';
import './sheets.css';

const emptyForm = () => ({ symbol: '', date: indiaDate(), tp: '', sl: '', result: 'Pending' });
const displayDate = value => new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
}).format(new Date(`${value}T12:00:00+05:30`));
const xmlEscape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');

export default function SheetsPage() {
  const [entries, setEntries] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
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

  function updateForm(key, value) {
    setForm(current => ({ ...current, [key]: value }));
  }

  async function saveEntry(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    const payload = { ...form, symbol: form.symbol.trim().toUpperCase(), tp: Number(form.tp), sl: Number(form.sl) };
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
    setForm({ symbol: entry.symbol, date: entry.date, tp: String(entry.tp), sl: String(entry.sl), result: entry.result || 'Pending' });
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

  function downloadExcel() {
    const headers = ['Symbol', 'Date', 'TP', 'SL', 'Result'];
    const xmlRow = cells => `<Row>${cells.map(([value, type = 'String']) => `<Cell><Data ss:Type="${type}">${xmlEscape(value)}</Data></Cell>`).join('')}</Row>`;
    const rows = entries.map(entry => [[entry.symbol], [entry.date], [Number(entry.tp), 'Number'], [Number(entry.sl), 'Number'], [entry.result]]);
    const workbook = `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Sheets"><Table>${xmlRow(headers.map(value => [value]))}${rows.map(xmlRow).join('')}</Table></Worksheet></Workbook>`;
    const blob = new Blob([workbook], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `RECORD-Sheets-${indiaDate()}.xls`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <div className="sheets-page">
    <header className="page-head sheets-heading">
      <div><div className="eyebrow">YOUR STOCK PLAN</div><h1>Sheets</h1><p>Keep your targets, stop losses, and results together. Add as many stocks as you need.</p></div>
      <button className="btn subtle" type="button" onClick={downloadExcel} disabled={!entries.length}><FileSpreadsheet size={17}/> Download Excel</button>
    </header>

    <section className="sheets-overview" aria-label="Sheet totals">
      <article className="panel sheets-count-card"><span className="sheets-count-icon"><FileSpreadsheet size={20}/></span><div><small>Total stocks saved</small><strong>{entries.length}</strong></div></article>
      <article className="panel sheets-count-card"><span className="sheets-pending-icon"><RefreshCw size={19}/></span><div><small>Pending results</small><strong>{pendingCount}</strong></div></article>
    </section>

    <form className="panel sheets-entry-form" onSubmit={saveEntry}>
      <div className="panel-head"><div><h2>{editingId ? 'Update stock' : 'Add a stock'}</h2><p>Enter the plan details and update its result whenever you need.</p></div>{editingId && <button className="icon-btn" type="button" onClick={() => { setEditingId(''); setForm(emptyForm()); }} aria-label="Cancel edit"><X size={17}/></button>}</div>
      <div className="sheets-form-grid">
        <label>Stock symbol<input autoComplete="off" required maxLength="30" value={form.symbol} onChange={event => updateForm('symbol', event.target.value)} placeholder="e.g. RELIANCE"/></label>
        <label>Date<input type="date" required value={form.date} onChange={event => updateForm('date', event.target.value)}/></label>
        <label>Target price (TP)<input type="number" required min="0.01" step="0.01" value={form.tp} onChange={event => updateForm('tp', event.target.value)} placeholder="0.00"/></label>
        <label>Stop loss (SL)<input type="number" required min="0.01" step="0.01" value={form.sl} onChange={event => updateForm('sl', event.target.value)} placeholder="0.00"/></label>
        <label>Result<select value={form.result} onChange={event => updateForm('result', event.target.value)}><option>Pending</option><option>Win</option><option>Loss</option><option>No Trade</option></select></label>
      </div>
      {error && <p className="sheets-message error" role="alert">{error}</p>}
      {notice && <p className="sheets-message success" role="status">{notice}</p>}
      <div className="sheets-form-actions"><span>Saved privately to your account</span><button className="btn primary" type="submit" disabled={saving || !form.symbol.trim() || !form.date || !form.tp || !form.sl}>{saving ? 'Saving…' : <><Plus size={16}/>{editingId ? 'Save changes' : 'Add stock'}</>}</button></div>
    </form>

    <section className="sheets-list-section">
      <div className="sheets-list-heading"><div><h2>All stocks</h2><p>{entries.length} {entries.length === 1 ? 'stock' : 'stocks'} saved</p></div><button className="text-btn" type="button" onClick={loadEntries} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
      {loading ? <div className="panel sheets-empty"><span className="loading-ring"/><b>Loading your sheets…</b></div>
        : entries.length ? <div className="sheets-entry-list">{entries.map(entry => <article className="panel sheets-entry-card" key={entry._id}>
          <div className="sheets-stock-identity"><span className="sheets-symbol-mark">{entry.symbol.slice(0, 1)}</span><div><h3>{entry.symbol}</h3><small>{displayDate(entry.date)}</small></div></div>
          <div className="sheets-price"><small>TP</small><b>{Number(entry.tp).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></div>
          <div className="sheets-price"><small>SL</small><b>{Number(entry.sl).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></div>
          <span className={`sheets-result ${entry.result.toLowerCase().replaceAll(' ', '-')}`}>{entry.result}</span>
          <div className="sheets-entry-actions"><button className="icon-btn" type="button" onClick={() => editEntry(entry)} aria-label={`Edit ${entry.symbol}`}><Pencil size={15}/></button><button className="icon-btn sheets-delete" type="button" onClick={() => deleteEntry(entry)} aria-label={`Delete ${entry.symbol}`}><Trash2 size={15}/></button></div>
        </article>)}</div>
        : <div className="panel sheets-empty"><span className="sheets-empty-icon"><FileSpreadsheet size={22}/></span><b>No stocks in Sheets yet</b><p>Add your first stock above. Your saved plans will appear here.</p></div>}
    </section>
  </div>;
}
