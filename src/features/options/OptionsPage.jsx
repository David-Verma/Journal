import React, { useEffect, useMemo, useState } from 'react';
import { Activity, ArrowDownRight, ArrowUpRight, CalendarDays, Check, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import StockAutocomplete from '../../components/StockAutocomplete.jsx';
import { api } from '../../services/api.js';
import { indiaDate } from '../../utils/trading.js';
import './options.css';

const emptyForm = () => ({ symbol: '', stockName: '', date: indiaDate(), action: 'Buy', optionType: 'CE', strike: '', expiry: '', entry: '', target: '', stopLoss: '', lots: '1', lotSize: '', exit: '', result: 'Pending', charges: '0' });
const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value) || 0);
const quantityFor = item => (Number(item.lots) || 0) * (Number(item.lotSize) || 0);
const investedFor = item => (Number(item.entry) || 0) * (Number(item.quantity) || quantityFor(item));
const pnlFor = item => {
  if (!['Win', 'Loss'].includes(item.result) || !(Number(item.exit) > 0)) return null;
  const quantity = Number(item.quantity) || quantityFor(item);
  const gross = (item.action === 'Sell' ? Number(item.entry) - Number(item.exit) : Number(item.exit) - Number(item.entry)) * quantity;
  return gross - (Number(item.charges) || 0);
};
const displayDate = value => value ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${value}T12:00:00+05:30`)) : '—';

export default function OptionsPage() {
  const [entries, setEntries] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [resultFilter, setResultFilter] = useState('All');

  async function loadEntries() {
    setError('');
    try {
      const result = await api('/options');
      setEntries(result.entries || []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load option records.');
    } finally { setLoading(false); }
  }

  useEffect(() => { loadEntries(); }, []);

  const draftQuantity = (Number(form.lots) || 0) * (Number(form.lotSize) || 0);
  const draftInvestment = (Number(form.entry) || 0) * draftQuantity;
  const metrics = useMemo(() => ({
    count: entries.length,
    pending: entries.filter(item => item.result === 'Pending').length,
    invested: entries.reduce((sum, item) => sum + investedFor(item), 0),
    pnl: entries.reduce((sum, item) => sum + (pnlFor(item) || 0), 0)
  }), [entries]);
  const visible = useMemo(() => entries.filter(item => {
    const matchesText = `${item.symbol} ${item.stockName} ${item.optionType} ${item.strike}`.toLowerCase().includes(search.trim().toLowerCase());
    return matchesText && (resultFilter === 'All' || item.result === resultFilter);
  }), [entries, search, resultFilter]);

  function update(key, value) { setForm(current => ({ ...current, [key]: value })); }
  function editEntry(item) {
    setEditingId(item._id);
    setForm({ symbol: item.symbol, stockName: item.stockName || '', date: item.date, action: item.action, optionType: item.optionType, strike: String(item.strike), expiry: item.expiry || '', entry: String(item.entry), target: item.target ? String(item.target) : '', stopLoss: item.stopLoss ? String(item.stopLoss) : '', lots: String(item.lots), lotSize: String(item.lotSize), exit: item.exit ? String(item.exit) : '', result: item.result, charges: String(item.charges || 0) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function saveEntry(event) {
    event.preventDefault();
    if (saving) return;
    if (['Win', 'Loss'].includes(form.result) && !(Number(form.exit) > 0)) { setError('Enter the exit premium to record a win or loss.'); return; }
    if (!Number.isInteger(Number(form.lots)) || Number(form.lots) < 1 || !Number.isInteger(Number(form.lotSize)) || Number(form.lotSize) < 1) { setError('Enter valid whole lots and lot size.'); return; }
    setSaving(true); setError(''); setNotice('');
    const payload = { ...form, symbol: form.symbol.trim().toUpperCase(), entry: Number(form.entry), strike: Number(form.strike), target: form.target ? Number(form.target) : null, stopLoss: form.stopLoss ? Number(form.stopLoss) : null, lots: Number(form.lots), lotSize: Number(form.lotSize), quantity: draftQuantity, investmentAmount: draftInvestment, exit: form.exit ? Number(form.exit) : null, charges: Number(form.charges) || 0 };
    try {
      const result = await api(editingId ? `/options/${editingId}` : '/options', { method: editingId ? 'PUT' : 'POST', body: JSON.stringify(payload) });
      setEntries(current => (editingId ? current.map(item => item._id === editingId ? result.entry : item) : [result.entry, ...current]).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)));
      setForm(emptyForm()); setEditingId(''); setNotice(editingId ? 'Option record updated.' : 'Option trade recorded.');
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : 'Could not save this option trade.'); }
    finally { setSaving(false); }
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

  return <div className="options-page">
    <header className="page-head"><div><div className="eyebrow">WORKSPACE · DERIVATIVES JOURNAL</div><h1>Options</h1><p>Record your CE and PE trades, track invested premium, and review realized P&amp;L.</p></div></header>
    <section className="options-overview" aria-label="Options totals"><article><small>Option records</small><b>{metrics.count}</b></article><article><small>Pending trades</small><b>{metrics.pending}</b></article><article><small>Total premium invested</small><b>{money(metrics.invested)}</b></article><article className={metrics.pnl > 0 ? 'positive' : metrics.pnl < 0 ? 'negative' : ''}><small>Realized P&amp;L</small><b>{money(metrics.pnl)}</b></article></section>
    <form className="panel options-form" onSubmit={saveEntry}>
      <div className="options-form-heading"><div><span className="options-form-icon"><Activity size={18}/></span><div><h2>{editingId ? 'Edit option trade' : 'Record an option trade'}</h2><p>Keep option records here, separate from your stock plans and trade history.</p></div></div>{editingId && <button type="button" className="icon-btn" onClick={() => { setEditingId(''); setForm(emptyForm()); }} aria-label="Cancel edit"><X size={17}/></button>}</div>
      <div className="options-fields">
        <label className="option-symbol-field">Stock / underlying<StockAutocomplete required maxLength="30" value={form.symbol} onChange={event => { update('symbol', event.target.value.toUpperCase()); update('stockName', ''); }} onSelect={stock => setForm(current => ({ ...current, symbol: stock.symbol, stockName: stock.name, lotSize: stock.lotSize ? String(stock.lotSize) : '' }))} placeholder="Search stock or index" autoComplete="off"/></label>
        <label>Date<input type="date" required value={form.date} onChange={event => update('date', event.target.value)}/></label>
        <label>Buy / Sell<select value={form.action} onChange={event => update('action', event.target.value)}><option>Buy</option><option>Sell</option></select></label>
        <label>Option type<select value={form.optionType} onChange={event => update('optionType', event.target.value)}><option>CE</option><option>PE</option></select></label>
        <label>Strike price<input type="number" min="0.01" step="0.05" required value={form.strike} onChange={event => update('strike', event.target.value)} placeholder="e.g. 24500"/></label>
        <label>Expiry date<input type="date" value={form.expiry} onChange={event => update('expiry', event.target.value)}/></label>
        <label>Entry premium<input type="number" min="0.01" step="0.01" required value={form.entry} onChange={event => update('entry', event.target.value)} placeholder="0.00"/></label>
        <label>Target (optional)<input type="number" min="0" step="0.01" value={form.target} onChange={event => update('target', event.target.value)} placeholder="0.00"/></label>
        <label>Stop loss (optional)<input type="number" min="0" step="0.01" value={form.stopLoss} onChange={event => update('stopLoss', event.target.value)} placeholder="0.00"/></label>
        <label>Lots<input type="number" min="1" step="1" required value={form.lots} onChange={event => update('lots', event.target.value)}/></label>
        <label>Lot size<input type="number" min="1" step="1" required value={form.lotSize} onChange={event => update('lotSize', event.target.value)} placeholder="Auto-fill or enter manually"/></label>
        <label>Result<select value={form.result} onChange={event => update('result', event.target.value)}><option>Pending</option><option>Win</option><option>Loss</option><option>No Trade</option></select></label>
        <label>Exit premium<input type="number" min="0.01" step="0.01" value={form.exit} onChange={event => update('exit', event.target.value)} placeholder="Needed for Win / Loss"/></label>
        <label>Charges<input type="number" min="0" step="0.01" value={form.charges} onChange={event => update('charges', event.target.value)}/></label>
        <div className="options-investment"><span><small>Total quantity</small><b>{draftQuantity.toLocaleString('en-IN')}</b></span><span><small>Total investment</small><b>{money(draftInvestment)}</b></span></div>
      </div>
      {error && <p className="options-message error" role="alert">{error}</p>}{notice && <p className="options-message success" role="status">{notice}</p>}
      <div className="options-form-actions"><small>Saved privately to your account. P&amp;L uses Buy/Sell, exit premium, quantity, and charges.</small><button className="btn primary" type="submit" disabled={saving || !form.symbol || !form.date || !(Number(form.entry) > 0) || !(Number(form.strike) > 0) || !form.lotSize}>{saving ? 'Saving…' : <><Check size={16}/>{editingId ? 'Save changes' : 'Save option trade'}</>}</button></div>
    </form>
    <section className="options-records"><div className="options-records-heading"><div><span className="eyebrow">YOUR OPTIONS JOURNAL</span><h2>Recorded option trades</h2><p>{visible.length} shown · {entries.length} saved</p></div><button type="button" className="text-btn" onClick={loadEntries} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
      <div className="options-filters"><label><Search size={16}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search symbol or strike"/></label><select value={resultFilter} onChange={event => setResultFilter(event.target.value)} aria-label="Filter option results">{['All', 'Pending', 'Win', 'Loss', 'No Trade'].map(value => <option key={value}>{value}</option>)}</select></div>
      {loading ? <div className="panel options-empty"><RefreshCw className="spin" size={19}/> Loading options…</div> : visible.length ? <div className="options-record-list">{visible.map(item => {
        const pnl = pnlFor(item);
        const quantity = Number(item.quantity) || quantityFor(item);
        const KindIcon = pnl > 0 ? ArrowUpRight : pnl < 0 ? ArrowDownRight : CalendarDays;
        return <article className="panel options-record" key={item._id}>
          <div className="options-record-top"><div className="options-contract-icon">{item.optionType}</div><div className="options-contract-name"><h3>{item.symbol} <span>{item.strike} {item.optionType}</span></h3><p>{item.stockName || 'Option contract'} · {displayDate(item.date)}{item.expiry ? ` · Exp ${displayDate(item.expiry)}` : ''}</p></div><span className={`options-action-badge ${item.action.toLowerCase()}`}>{item.action}</span><span className={`options-result-badge ${item.result.toLowerCase().replaceAll(' ', '-')}`}>{item.result}</span><div className="options-record-actions"><button type="button" className="icon-btn" onClick={() => editEntry(item)} aria-label={`Edit ${item.symbol} option`}><Pencil size={15}/></button><button type="button" className="icon-btn danger" onClick={() => deleteEntry(item)} aria-label={`Delete ${item.symbol} option`}><Trash2 size={15}/></button></div></div>
          <div className="options-record-metrics"><div><small>Entry premium</small><b>{money(item.entry)}</b></div><div><small>Exit premium</small><b>{item.exit ? money(item.exit) : '—'}</b></div><div><small>Lots · quantity</small><b>{item.lots} · {quantity.toLocaleString('en-IN')}</b></div><div><small>Invested</small><b>{money(investedFor(item))}</b></div><div><small>Target · stop</small><b>{item.target ? money(item.target) : '—'} · {item.stopLoss ? money(item.stopLoss) : '—'}</b></div><div className={pnl > 0 ? 'positive' : pnl < 0 ? 'negative' : ''}><small>Realized P&amp;L</small><b>{pnl === null ? '—' : <><KindIcon size={13}/>{money(pnl)}</>}</b></div></div>
        </article>;
      })}</div> : <div className="panel options-empty"><Activity size={23}/><b>{search || resultFilter !== 'All' ? 'No matching option records' : 'No option trades recorded yet'}</b><span>Use the form above to record your first CE or PE trade.</span></div>}
    </section>
  </div>;
}
