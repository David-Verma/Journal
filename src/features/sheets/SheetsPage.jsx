import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileSpreadsheet, Plus, Pencil, Trash2, X, RefreshCw, Share2, Download } from 'lucide-react';
import { api } from '../../services/api.js';
import { indiaDate } from '../../utils/trading.js';
import StockAutocomplete from '../../components/StockAutocomplete.jsx';
import InvestmentQuantityInput from '../../components/InvestmentQuantityInput.jsx';
import LivePrice from '../../components/LivePrice.jsx';
import useLiveQuotes from '../../hooks/useLiveQuotes.js';
import { fetchFyersQuote } from '../../services/fyers.js';
import { amountUsedForShares } from '../../utils/investment.js';
import './sheets.css';

const emptyForm = () => ({ symbol: '', date: indiaDate(), entry: '', tp: '', sl: '', quantity: '', quantityMode: 'quantity', investmentAmount: '', result: 'Pending' });
const displayDate = value => new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric'
}).format(new Date(`${value}T12:00:00+05:30`));
const xmlEscape = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
const sheetPnl = entry => {
  const price = entry.result === 'TP Hit' || entry.result === 'Win' ? Number(entry.tp) : entry.result === 'SL Hit' || entry.result === 'Loss' ? Number(entry.sl) : null;
  const buyPrice = Number(entry.entry);
  const quantity = Number(entry.quantity);
  return price !== null && Number.isFinite(price) && Number.isFinite(buyPrice) && buyPrice > 0 && Number.isInteger(quantity) && quantity > 0
    ? (price - buyPrice) * quantity
    : null;
};
const hasExecutedTrade = entry => ['TP Hit', 'SL Hit', 'Win', 'Loss'].includes(entry.result);
const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(value);
const excelDateSerial = value => Math.floor((Date.parse(`${value}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86400000);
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
  const selectedSymbol = useRef('');
  const autoResultIds = useRef(new Set());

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
  const liveQuotes = useLiveQuotes(entries.filter(entry => entry.result === 'Pending').map(entry => entry.symbol));
  const totalPnl = useMemo(() => entries.reduce((sum, entry) => sum + (sheetPnl(entry) ?? 0), 0), [entries]);
  const previewPnl = sheetPnl({ ...form, entry: Number(form.entry), tp: Number(form.tp), sl: Number(form.sl), quantity: Number(form.quantity) });

  function updateForm(key, value) {
    setForm(current => ({ ...current, [key]: value }));
  }

  async function saveEntry(event) {
    event.preventDefault();
    if (saving) return;
    if (!Number.isInteger(Number(form.quantity)) || Number(form.quantity) < 1 || (form.quantityMode === 'investment' && !(Number(form.investmentAmount) > 0 && Number(form.entry) > 0))) {
      setError('Enter a budget and entry price that can buy at least one whole share.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    const payload = { ...form, symbol: form.symbol.trim().toUpperCase(), entry: Number(form.entry), tp: Number(form.tp), sl: Number(form.sl), quantity: Number(form.quantity), investmentAmount: form.quantityMode === 'investment' ? Number(form.investmentAmount) : null };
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
    selectedSymbol.current = entry.symbol;
    setEditingId(entry._id);
    setForm({ symbol: entry.symbol, date: entry.date, entry: entry.entry ? String(entry.entry) : '', tp: String(entry.tp), sl: String(entry.sl), quantity: entry.quantity ? String(entry.quantity) : '', quantityMode: entry.investmentAmount ? 'investment' : 'quantity', investmentAmount: entry.investmentAmount ? String(entry.investmentAmount) : '', result: entry.result || 'Pending' });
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

  const updateResult = useCallback(async (entry, result) => {
    setUpdatingId(entry._id);
    setError('');
    try {
      const saved = await api(`/sheets/${entry._id}`, {
        method: 'PUT',
        body: JSON.stringify({ symbol: entry.symbol, date: entry.date, entry: Number(entry.entry), tp: Number(entry.tp), sl: Number(entry.sl), quantity: Number(entry.quantity), investmentAmount: entry.investmentAmount ?? null, result })
      });
      setEntries(current => current.map(value => value._id === entry._id ? { ...value, ...saved.entry } : value));
    } catch (updateError) {
      setError(updateError.message || 'Could not update the result.');
    } finally {
      setUpdatingId('');
    }
  }, []);

  useEffect(() => {
    for (const entry of entries) {
      if (entry.result !== 'Pending' || !(Number(entry.tp) > Number(entry.sl))) continue;
      const quote = liveQuotes[String(entry.symbol || '').toUpperCase()];
      if (!quote || autoResultIds.current.has(entry._id)) continue;
      const price = Number(quote.price);
      const reachedResult = price >= Number(entry.tp) ? 'TP Hit'
        : price <= Number(entry.sl) ? 'SL Hit'
          : null;
      if (!reachedResult) continue;
      autoResultIds.current.add(entry._id);
      updateResult(entry, reachedResult).finally(() => autoResultIds.current.delete(entry._id));
    }
  }, [entries, liveQuotes, updateResult]);

  function createExcelFile() {
    const ascending = [...entries].sort((a, b) => a.date.localeCompare(b.date));
    const weeks = new Map();
    const months = new Map();
    for (const entry of ascending) {
      const monday = weekStart(entry.date);
      const sunday = addDays(monday, 6);
      const week = weeks.get(monday) || { start: monday, end: sunday, trades: 0, wins: 0, losses: 0, neutral: 0, invested: 0, profit: 0, loss: 0, net: 0 };
      const monthStart = `${entry.date.slice(0, 7)}-01`;
      const monthEnd = addDays(addDays(`${entry.date.slice(0, 7)}-01`, 32).slice(0, 8) + '01', -1);
      const month = months.get(monthStart) || { start: monthStart, end: monthEnd, trades: 0, wins: 0, losses: 0, neutral: 0, invested: 0, profit: 0, loss: 0, net: 0 };
      const pnlValue = sheetPnl(entry) ?? 0;
      const completed = entry.result !== 'Pending';
      for (const period of [week, month]) {
        if (hasExecutedTrade(entry)) period.invested += amountUsedForShares(entry.quantity, entry.entry);
        if (!completed) continue;
        period.trades += 1;
        period.net += pnlValue;
        if (pnlValue > 0 || entry.result === 'TP Hit' || entry.result === 'Win') { period.wins += 1; period.profit += Math.max(0, pnlValue); }
        else if (pnlValue < 0 || entry.result === 'SL Hit' || entry.result === 'Loss') { period.losses += 1; period.loss += Math.abs(Math.min(0, pnlValue)); }
        else period.neutral += 1;
      }
      weeks.set(monday, week);
      months.set(monthStart, month);
    }

    const weekRows = [...weeks.values()].sort((a, b) => a.start.localeCompare(b.start));
    const monthRows = [...months.values()].sort((a, b) => a.start.localeCompare(b.start));
    const weekHeader = 24;
    const monthTitle = weekHeader + Math.max(weekRows.length, 1) + 1;
    const monthHeader = monthTitle + 1;
    const ledgerTitle = monthHeader + Math.max(monthRows.length, 1) + 2;
    const ledgerHeader = ledgerTitle + 1;
    const ledgerStart = ledgerHeader + 1;
    const ledgerLast = Math.max(ledgerStart, ledgerStart + ascending.length - 1);
    const ledgerRangeEnd = Math.max(ledgerLast, ledgerStart + 100);
    const dateRange = `R${ledgerStart}C1:R${ledgerRangeEnd}C1`;
    const symbolRange = `R${ledgerStart}C2:R${ledgerRangeEnd}C2`;
    const investedRange = `R${ledgerStart}C8:R${ledgerRangeEnd}C8`;
    const resultRange = `R${ledgerStart}C7:R${ledgerRangeEnd}C7`;
    const pnlRange = `R${ledgerStart}C9:R${ledgerRangeEnd}C9`;
    const cell = (value = '', type = 'String', style = '', formula = '') => ({ value, type, style, formula });
    const xmlRow = cells => `<Row>${cells.map(item => {
      const value = Array.isArray(item) ? item[0] : item.value;
      const type = Array.isArray(item) ? (item[1] || 'String') : (item.type || 'String');
      const style = Array.isArray(item) ? '' : (item.style ? ` ss:StyleID="${item.style}"` : '');
      const formula = Array.isArray(item) ? '' : (item.formula ? ` ss:Formula="${xmlEscape(item.formula)}"` : '');
      return `<Cell${style}${formula}><Data ss:Type="${type}">${xmlEscape(value)}</Data></Cell>`;
    }).join('')}</Row>`;
    const blank = [];
    const rows = [];
    const push = (...cells) => rows.push(xmlRow(cells));
    const section = title => push(cell(title, 'String', 'Section'));
    const header = values => push(...values.map(value => cell(value, 'String', 'Header')));
    const valueFormula = (formula, cachedValue = 0, style = 'Number') => cell(cachedValue, 'Number', style, formula);

    push(cell('RECORD | PORTFOLIO REPORT', 'String', 'Title'));
    push(cell(`Generated ${indiaDate()} · ${ascending.length} recorded stocks`, 'String', 'Subtitle'));
    push(...blank);
    section('PORTFOLIO OVERVIEW');
    header(['Metric', 'Value (INR unless stated)', 'How to use']);
    push(cell('Starting capital', 'String', 'Label'), cell('', 'String', 'Input'), cell('Enter your initial account capital in this cell.', 'String', 'Note'));
    push(cell('Capital after recorded results', 'String', 'Label'), valueFormula('=R6C2+R11C2', 0, 'Currency'), cell('Starting capital plus net realized P&L.', 'String', 'Note'));
    push(cell('Growth', 'String', 'Label'), valueFormula('=IFERROR(R11C2/R6C2,0)', 0, 'Percent'), cell('Net realized P&L divided by starting capital.', 'String', 'Note'));
    push(cell('Stocks recorded', 'String', 'Label'), valueFormula(`=COUNTA(${symbolRange})`, ascending.length), cell('All ledger rows, including pending and no-trade.', 'String', 'Note'));
    push(cell('Cumulative amount invested', 'String', 'Label'), valueFormula(`=SUM(${investedRange})`, ascending.reduce((sum, item) => sum + (hasExecutedTrade(item) ? amountUsedForShares(item.quantity, item.entry) : 0), 0), 'Currency'), cell('Entry price × shares for executed trades. Pending and no-trade rows are excluded.', 'String', 'Note'));
    push(cell('Net realized P&L', 'String', 'Label'), valueFormula(`=SUM(${pnlRange})`, ascending.reduce((sum, item) => sum + (sheetPnl(item) ?? 0), 0), 'Currency'), cell('Updates when a ledger result, price, or quantity changes.', 'String', 'Note'));
    push(cell('Total profit', 'String', 'Label'), valueFormula(`=SUMIF(${resultRange},"TP Hit",${pnlRange})+SUMIF(${resultRange},"Win",${pnlRange})`, ascending.reduce((sum, item) => sum + Math.max(0, sheetPnl(item) ?? 0), 0), 'Currency'), cell('Profitable completed results.', 'String', 'Note'));
    push(cell('Total loss', 'String', 'Label'), valueFormula(`=-SUMIF(${resultRange},"SL Hit",${pnlRange})-SUMIF(${resultRange},"Loss",${pnlRange})`, ascending.reduce((sum, item) => sum + Math.abs(Math.min(0, sheetPnl(item) ?? 0)), 0), 'Currency'), cell('Loss shown as a positive amount for easier reading.', 'String', 'Note'));
    push(cell('Winning trades', 'String', 'Label'), valueFormula(`=COUNTIF(${resultRange},"TP Hit")+COUNTIF(${resultRange},"Win")`, ascending.filter(item => item.result === 'TP Hit' || item.result === 'Win').length, 'Integer'), cell('', 'String', 'Note'));
    push(cell('Losing trades', 'String', 'Label'), valueFormula(`=COUNTIF(${resultRange},"SL Hit")+COUNTIF(${resultRange},"Loss")`, ascending.filter(item => item.result === 'SL Hit' || item.result === 'Loss').length, 'Integer'), cell('', 'String', 'Note'));
    push(cell('No-trade results', 'String', 'Label'), valueFormula(`=COUNTIF(${resultRange},"No Trade")`, ascending.filter(item => item.result === 'No Trade').length, 'Integer'), cell('', 'String', 'Note'));
    push(cell('Pending results', 'String', 'Label'), valueFormula(`=COUNTIF(${resultRange},"Pending")`, ascending.filter(item => item.result === 'Pending').length, 'Integer'), cell('', 'String', 'Note'));
    const exportNetPnl = ascending.reduce((sum, item) => sum + (sheetPnl(item) ?? 0), 0);
    push(cell('Average weekly net P&L', 'String', 'Label'), valueFormula(`=IFERROR(R11C2/${Math.max(weekRows.length, 1)},0)`, exportNetPnl / Math.max(weekRows.length, 1), 'Currency'), cell('Average across weeks represented in this export.', 'String', 'Note'));
    push(cell('Average monthly net P&L', 'String', 'Label'), valueFormula(`=IFERROR(R11C2/${Math.max(monthRows.length, 1)},0)`, exportNetPnl / Math.max(monthRows.length, 1), 'Currency'), cell('Average across months represented in this export.', 'String', 'Note'));
    push(cell('Win rate', 'String', 'Label'), valueFormula('=IFERROR(R14C2/(R14C2+R15C2),0)', ascending.filter(item => item.result === 'TP Hit' || item.result === 'Win').length / Math.max(ascending.filter(item => ['TP Hit', 'Win', 'SL Hit', 'Loss'].includes(item.result)).length, 1), 'Percent'), cell('Wins divided by wins plus losses; no-trade and pending results are excluded.', 'String', 'Note'));
    push(...blank);
    push(cell('Weekly performance', 'String', 'Section'));
    header(['Week start', 'Week end', 'Completed', 'Wins', 'Losses', 'No trade', 'Invested (INR)', 'Profit (INR)', 'Loss (INR)', 'Net P&L (INR)', 'Avg / trade (INR)', 'Return %']);
    for (const period of weekRows) {
      const r = rows.length + 1;
      const periodEntries = ascending.filter(item => item.date >= period.start && item.date <= period.end);
      const periodPnl = periodEntries.reduce((sum, item) => sum + (sheetPnl(item) ?? 0), 0);
      push(
        cell(excelDateSerial(period.start), 'Number', 'Date'), cell(excelDateSerial(period.end), 'Number', 'Date'),
        valueFormula(`=COUNTIFS(${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"<>Pending")`, period.trades, 'Integer'),
        valueFormula(`=COUNTIFS(${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"TP Hit")+COUNTIFS(${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"Win")`, period.wins, 'Integer'),
        valueFormula(`=COUNTIFS(${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"SL Hit")+COUNTIFS(${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"Loss")`, period.losses, 'Integer'),
        valueFormula(`=COUNTIFS(${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"No Trade")`, period.neutral, 'Integer'),
        valueFormula(`=SUMIFS(${investedRange},${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2)`, period.invested, 'Currency'),
        valueFormula(`=SUMIFS(${pnlRange},${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"TP Hit")+SUMIFS(${pnlRange},${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"Win")`, period.profit, 'Currency'),
        valueFormula(`=-SUMIFS(${pnlRange},${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"SL Hit")-SUMIFS(${pnlRange},${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"Loss")`, period.loss, 'Currency'),
        valueFormula(`=SUMIFS(${pnlRange},${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2)`, periodPnl, 'Currency'),
        valueFormula(`=IFERROR(R${r}C10/R${r}C3,0)`, period.trades ? periodPnl / period.trades : 0, 'Currency'),
        valueFormula(`=IFERROR(R${r}C10/R${r}C7,0)`, period.invested ? periodPnl / period.invested : 0, 'Percent')
      );
    }
    if (!weekRows.length) push(cell('No weekly results yet. Add trade records to populate this section.'));
    push(...blank);
    push(cell('Monthly performance', 'String', 'Section'));
    header(['Month start', 'Month end', 'Completed', 'Wins', 'Losses', 'No trade', 'Invested (INR)', 'Profit (INR)', 'Loss (INR)', 'Net P&L (INR)', 'Avg / trade (INR)', 'Return %']);
    for (const period of monthRows) {
      const r = rows.length + 1;
      const periodEntries = ascending.filter(item => item.date >= period.start && item.date <= period.end);
      const periodPnl = periodEntries.reduce((sum, item) => sum + (sheetPnl(item) ?? 0), 0);
      push(
        cell(excelDateSerial(period.start), 'Number', 'Date'), cell(excelDateSerial(period.end), 'Number', 'Date'),
        valueFormula(`=COUNTIFS(${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"<>Pending")`, period.trades, 'Integer'),
        valueFormula(`=COUNTIFS(${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"TP Hit")+COUNTIFS(${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"Win")`, period.wins, 'Integer'),
        valueFormula(`=COUNTIFS(${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"SL Hit")+COUNTIFS(${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"Loss")`, period.losses, 'Integer'),
        valueFormula(`=COUNTIFS(${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"No Trade")`, period.neutral, 'Integer'),
        valueFormula(`=SUMIFS(${investedRange},${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2)`, period.invested, 'Currency'),
        valueFormula(`=SUMIFS(${pnlRange},${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"TP Hit")+SUMIFS(${pnlRange},${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"Win")`, period.profit, 'Currency'),
        valueFormula(`=-SUMIFS(${pnlRange},${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"SL Hit")-SUMIFS(${pnlRange},${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2,${resultRange},"Loss")`, period.loss, 'Currency'),
        valueFormula(`=SUMIFS(${pnlRange},${dateRange},">="&R${r}C1,${dateRange},"<="&R${r}C2)`, periodPnl, 'Currency'),
        valueFormula(`=IFERROR(R${r}C10/R${r}C3,0)`, period.trades ? periodPnl / period.trades : 0, 'Currency'),
        valueFormula(`=IFERROR(R${r}C10/R${r}C7,0)`, period.invested ? periodPnl / period.invested : 0, 'Percent')
      );
    }
    if (!monthRows.length) push(cell('No monthly results yet. Add trade records to populate this section.'));
    push(...blank);
    section('TRADE LEDGER');
    header(['Date', 'Symbol', 'Entry (INR)', 'TP (INR)', 'SL (INR)', 'Whole shares', 'Result', 'Amount invested (INR)', 'Realized P&L (INR)']);
    for (const entry of ascending) {
      const r = rows.length + 1;
      const realized = sheetPnl(entry) ?? 0;
      push(
        cell(excelDateSerial(entry.date), 'Number', 'Date'), cell(entry.symbol), cell(Number(entry.entry), 'Number', 'Currency'),
        cell(Number(entry.tp), 'Number', 'Currency'), cell(Number(entry.sl), 'Number', 'Currency'), cell(Number(entry.quantity), 'Number', 'Integer'),
        cell(entry.result), valueFormula(`=IF(OR(RC[-1]="TP Hit",RC[-1]="SL Hit",RC[-1]="Win",RC[-1]="Loss"),RC[-5]*RC[-2],0)`, hasExecutedTrade(entry) ? amountUsedForShares(entry.quantity, entry.entry) : 0, 'Currency'),
        valueFormula(`=IF(OR(RC[-2]="TP Hit",RC[-2]="Win"),(RC[-5]-RC[-6])*RC[-3],IF(OR(RC[-2]="SL Hit",RC[-2]="Loss"),(RC[-4]-RC[-6])*RC[-3],0))`, realized, 'Currency')
      );
    }
    if (!ascending.length) push(cell('No stock records yet.'));

    const styleXml = '<Styles><Style ss:ID="Default" ss:Name="Normal"><Alignment ss:Vertical="Center"/><Font ss:FontName="Aptos" ss:Size="10" ss:Color="#243344"/></Style><Style ss:ID="Title"><Font ss:FontName="Aptos Display" ss:Size="18" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#12313B" ss:Pattern="Solid"/></Style><Style ss:ID="Subtitle"><Font ss:FontName="Aptos" ss:Size="10" ss:Color="#52677A"/></Style><Style ss:ID="Section"><Font ss:FontName="Aptos" ss:Size="12" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#159E84" ss:Pattern="Solid"/></Style><Style ss:ID="Header"><Font ss:FontName="Aptos" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#213C47" ss:Pattern="Solid"/><Alignment ss:Vertical="Center"/></Style><Style ss:ID="Label"><Font ss:Bold="1" ss:Color="#243344"/></Style><Style ss:ID="Input"><Interior ss:Color="#FFF3CD" ss:Pattern="Solid"/><NumberFormat ss:Format="#,##0.00"/></Style><Style ss:ID="Note"><Font ss:Color="#60758A"/></Style><Style ss:ID="Currency"><NumberFormat ss:Format="#,##0.00;[Red]-#,##0.00"/></Style><Style ss:ID="Percent"><NumberFormat ss:Format="0.00%;[Red]-0.00%"/></Style><Style ss:ID="Integer"><NumberFormat ss:Format="#,##0"/></Style><Style ss:ID="Date"><NumberFormat ss:Format="dd-mmm-yyyy"/></Style></Styles>';
    const workbook = `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">${styleXml}<Worksheet ss:Name="Portfolio"><Table>${rows.join('')}</Table></Worksheet></Workbook>`;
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
      <div><div className="eyebrow">YOUR STOCK PLAN</div><h1>Sheets</h1><p>Save entry, target, stop loss, and quantity. Mark TP Hit or SL Hit to calculate profit or loss automatically.</p><small className="sheets-auto-result-note">Pending long setups check the latest quote about every 10 seconds and mark TP/SL when reached. You can edit the result anytime.</small></div>
      <div className="sheets-export-actions"><button className="btn primary" type="button" onClick={shareExcel} disabled={!entries.length || sharing}><Share2 size={16}/>{sharing ? 'Preparing file…' : 'Share Excel'}</button><button className="btn subtle" type="button" onClick={downloadExcel} disabled={!entries.length}><Download size={16}/> Download Excel</button></div>
    </header>

    <section className="sheets-overview" aria-label="Sheet totals">
      <article className="panel sheets-count-card"><span className="sheets-count-icon"><FileSpreadsheet size={20}/></span><div><small>Total stocks saved</small><strong>{entries.length}</strong></div></article>
      <article className="panel sheets-count-card"><span className="sheets-pending-icon"><RefreshCw size={19}/></span><div><small>Pending results</small><strong>{pendingCount}</strong></div></article>
      <article className={`panel sheets-count-card ${totalPnl > 0 ? 'profit' : totalPnl < 0 ? 'loss' : ''}`}><span className="sheets-pnl-icon">₹</span><div><small>Calculated P&amp;L</small><strong>{money(totalPnl)}</strong></div></article>
    </section>

    <form className="panel sheets-entry-form" onSubmit={saveEntry}>
      <div className="panel-head"><div><h2>{editingId ? 'Update stock' : 'Add a stock'}</h2><p>Choose whole-share quantity or enter a budget. Budget sizing rounds down using your entry price.</p></div>{editingId && <button className="icon-btn" type="button" onClick={() => { setEditingId(''); setForm(emptyForm()); }} aria-label="Cancel edit"><X size={17}/></button>}</div>
      <div className="sheets-form-grid">
        <label>Stock name / symbol<StockAutocomplete required maxLength="30" value={form.symbol} onChange={event => updateForm('symbol', event.target.value)} onSelect={stock => { const changedSymbol = selectedSymbol.current && selectedSymbol.current !== stock.symbol; selectedSymbol.current = stock.symbol; setForm(current => ({ ...current, symbol: stock.symbol, entry: changedSymbol ? '' : current.entry, quantity: stock.lotSize ? String(stock.lotSize) : '', quantityMode: 'quantity', investmentAmount: '' })); fetchFyersQuote(stock.symbol).then(quote => setForm(current => current.symbol === stock.symbol && !current.entry ? { ...current, entry: String(quote.price) } : current)).catch(() => {}); }} placeholder="Type a company name or symbol" autoComplete="off"/></label>
        <label>Date<input type="date" required value={form.date} onChange={event => updateForm('date', event.target.value)}/></label>
        <label>Entry price<input type="number" required min="0.01" step="0.01" value={form.entry} onChange={event => updateForm('entry', event.target.value)} placeholder="0.00"/></label>
        <label>Target price (TP)<input type="number" required min="0.01" step="0.01" value={form.tp} onChange={event => updateForm('tp', event.target.value)} placeholder="0.00"/></label>
        <label>Stop loss (SL)<input type="number" required min="0.01" step="0.01" value={form.sl} onChange={event => updateForm('sl', event.target.value)} placeholder="0.00"/></label>
        <InvestmentQuantityInput quantity={form.quantity} investmentAmount={form.investmentAmount} quantityMode={form.quantityMode} price={form.entry} onChange={patch => setForm(current => ({ ...current, ...patch }))} quantityLabel="Share quantity · F&O lot auto-fills" showNextShareTip/>
        <label>Result<select value={form.result} onChange={event => updateForm('result', event.target.value)}><option>Pending</option><option>TP Hit</option><option>SL Hit</option>{['Win','Loss','No Trade'].includes(form.result) && <option>{form.result}</option>}</select></label>
      </div>
      {form.result !== 'Pending' && <div className={`sheets-pnl-preview ${previewPnl === null ? 'unavailable' : previewPnl > 0 ? 'profit' : previewPnl < 0 ? 'loss' : 'flat'}`} aria-live="polite"><span>{previewPnl === null ? 'Enter entry, target, stop loss, and quantity to calculate P&L.' : previewPnl > 0 ? 'Calculated profit' : previewPnl < 0 ? 'Calculated loss' : 'Break-even'}</span>{previewPnl !== null && <b>{money(previewPnl)}</b>}</div>}
      {error && <p className="sheets-message error" role="alert">{error}</p>}
      {notice && <p className="sheets-message success" role="status">{notice}</p>}
      <div className="sheets-form-actions"><span>Saved privately to your account</span><button className="btn primary" type="submit" disabled={saving || !form.symbol.trim() || !form.date || !form.entry || !form.tp || !form.sl || !Number.isInteger(Number(form.quantity)) || Number(form.quantity)<1}>{saving ? 'Saving…' : <><Plus size={16}/>{editingId ? 'Save changes' : 'Add stock'}</>}</button></div>
    </form>

    <section className="sheets-list-section">
      <div className="sheets-list-heading"><div><h2>All stocks</h2><p>{entries.length} {entries.length === 1 ? 'stock' : 'stocks'} saved</p></div><button className="text-btn" type="button" onClick={loadEntries} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
      {loading ? <div className="panel sheets-empty"><span className="loading-ring"/><b>Loading your sheets…</b></div>
        : entries.length ? <div className="sheets-entry-list">{entries.map(entry => <article className="panel sheets-entry-card" key={entry._id}>
          <div className="sheets-stock-identity"><span className="sheets-symbol-mark">{entry.symbol.slice(0, 1)}</span><div><h3>{entry.symbol}</h3><small>{displayDate(entry.date)}</small>{entry.result === 'Pending' && <LivePrice compact quote={liveQuotes[String(entry.symbol||'').toUpperCase()]}/>}</div></div>
          <div className="sheets-price"><small>ENTRY</small><b>{entry.entry ? money(entry.entry) : '—'}</b></div>
          <div className="sheets-price"><small>TP</small><b>{Number(entry.tp).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></div>
          <div className="sheets-price"><small>SL</small><b>{Number(entry.sl).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b></div>
          <div className="sheets-price"><small>QTY · SHARES</small><b>{entry.quantity || '—'}</b>{entry.investmentAmount && <small>BUDGET {money(entry.investmentAmount)}</small>}</div>
          <div className="sheets-result-block"><select className={`sheets-result sheets-result-select ${entry.result.toLowerCase().replaceAll(' ', '-')}`} aria-label={`Result for ${entry.symbol}`} value={entry.result} disabled={updatingId === entry._id} onChange={event => updateResult(entry, event.target.value)}><option>Pending</option><option>TP Hit</option><option>SL Hit</option>{['Win','Loss','No Trade'].includes(entry.result) && <option>{entry.result}</option>}</select>{sheetPnl(entry) !== null && <b className={`sheets-realized ${sheetPnl(entry) > 0 ? 'profit' : sheetPnl(entry) < 0 ? 'loss' : 'flat'}`}>{money(sheetPnl(entry))}</b>}</div>
          <div className="sheets-entry-actions"><button className="icon-btn" type="button" onClick={() => editEntry(entry)} aria-label={`Edit ${entry.symbol}`}><Pencil size={15}/></button><button className="icon-btn sheets-delete" type="button" onClick={() => deleteEntry(entry)} aria-label={`Delete ${entry.symbol}`}><Trash2 size={15}/></button></div>
        </article>)}</div>
        : <div className="panel sheets-empty"><span className="sheets-empty-icon"><FileSpreadsheet size={22}/></span><b>No stocks in Sheets yet</b><p>Add your first stock above. Your saved plans will appear here.</p></div>}
    </section>
  </div>;
}
