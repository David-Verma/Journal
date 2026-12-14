import express from 'express';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { FyersSession } from '../models/fyersSession.js';
import { OptionEntry } from '../models/optionEntry.js';
import { MarketDay } from '../models/marketDay.js';

const router = express.Router();
const fyersApiBase = 'https://api-t1.fyers.in';
const fyersFoMasterUrl = 'https://public.fyers.in/sym_details/NSE_FO_sym_master.json';
let futuresMasterCache = { expiresAt: 0, contracts: new Map(), allContracts: new Map(), optionLots: new Map() };
const indexSymbols = { NIFTY50: 'NSE:NIFTY50-INDEX', BANKNIFTY: 'NSE:NIFTYBANK-INDEX' };
const indexHistoryCache = new Map();
const chartHistoryCache = new Map();

function configured() {
  const values = ['FYERS_APP_ID','FYERS_APP_SECRET','FYERS_REDIRECT_URI','FYERS_TOKEN_ENCRYPTION_KEY'].map(key => String(process.env[key] || '').trim());
  return values.every(value => value && !/^(YOUR_|REPLACE_|GENERATE_)/i.test(value)) && values[3].length >= 32;
}

function encryptionKey() {
  const value = process.env.FYERS_TOKEN_ENCRYPTION_KEY;
  if (!value || value.length < 32) throw new Error('Set FYERS_TOKEN_ENCRYPTION_KEY to a random value of at least 32 characters.');
  return crypto.createHash('sha256').update(value).digest();
}

function sealToken(token) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encryptedAccessToken = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]).toString('base64');
  return { encryptedAccessToken, iv: iv.toString('base64'), authTag: cipher.getAuthTag().toString('base64') };
}

function openToken(session) {
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(session.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(session.authTag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(session.encryptedAccessToken, 'base64')),
    decipher.final()
  ]).toString('utf8');
}

function tokenExpiry() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now);
  const value = Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  let expiry = new Date(`${value.year}-${value.month}-${value.day}T01:00:00.000Z`);
  if (expiry <= now) expiry = new Date(expiry.valueOf() + 86400000);
  return expiry;
}

function fyersSymbol(value) {
  const enteredSymbol = String(value || '').trim().toUpperCase();
  // Keep compatibility with the older shortened symbol used in existing Sheets rows.
  const symbol = enteredSymbol === 'SOLARIND' ? 'SOLARINDS' : enteredSymbol;
  if (!symbol || symbol.length > 40 || !/^[A-Z0-9&_.:-]+$/.test(symbol)) return null;
  if (symbol.startsWith('NSE:')) return symbol;
  return `NSE:${symbol}-EQ`;
}

function normalizedUnderlying(value) {
  return String(value || '').toUpperCase().replace(/^NSE:/, '').replace(/-EQ$/, '').replace(/[^A-Z0-9]/g, '');
}

function expiryMilliseconds(value) {
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) return numeric < 1e12 ? numeric * 1000 : numeric;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function istDateKey(value) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
}

function expiryDateKey(value) {
  const raw = String(value || '').trim();
  let year, month, day;
  let match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(raw);
  if (match) [, year, month, day] = match;
  else {
    match = /^(\d{1,2})[-/\s]([A-Za-z]{3,9}|\d{1,2})[-/\s](\d{4})$/.exec(raw);
    if (!match) return '';
    [, day, month, year] = match;
    if (/^[A-Za-z]/.test(month)) {
      const monthNumber = new Date(`${month.slice(0, 3)} 1, 2000`).getMonth();
      if (Number.isNaN(monthNumber)) return '';
      month = String(monthNumber + 1);
    }
  }
  const y = Number(year), m = Number(month), d = Number(day);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return '';
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

async function nearestFuturesContracts(symbols) {
  if (futuresMasterCache.expiresAt > Date.now()) {
    const today = istDateKey(Date.now());
    futuresMasterCache.contracts = new Map();
    for (const [underlying, list] of futuresMasterCache.allContracts) {
      const active = list.find(contract => istDateKey(contract.expiry) >= today && Number.isInteger(contract.lotSize) && contract.lotSize > 0);
      if (active) futuresMasterCache.contracts.set(underlying, active);
    }
    return futuresMasterCache.contracts;
  }
  try {
    const response = await fetch(fyersFoMasterUrl, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`FYERS symbol master returned ${response.status}`);
    const master = await response.json();
    const now = Date.now();
    const groupedContracts = new Map();
    const optionLots = new Map();
    for (const [ticker, details] of Object.entries(master || {})) {
      const symbol = String(details?.symTicker || ticker).toUpperCase();
      if (!symbol.startsWith('NSE:') || Number(details?.tradeStatus ?? 1) !== 1) continue;
      const lotSize = Number(details?.minLotSize);
      if (/(CE|PE)$/.test(symbol) && Number.isInteger(lotSize) && lotSize > 0) optionLots.set(symbol, lotSize);
      if (!symbol.endsWith('FUT')) continue;
      const expiry = expiryMilliseconds(details?.expiryDate);
      // FYERS expiry timestamps can point to midnight at the start of expiry day;
      // keep that contract available for the full NSE trading session.
      if (!expiry || istDateKey(expiry) < istDateKey(now)) continue;
      const underlying = normalizedUnderlying(details?.underSym || details?.exSymName);
      if (!underlying) continue;
      const contract = {
        symbol,
        expiry,
        lotSize: Number.isInteger(lotSize) && lotSize > 0 ? lotSize : null,
        underlyingSymbol: String(details?.underSym || details?.exSymName || '').replace(/^NSE:/i, '').replace(/-EQ$/i, '').trim().toUpperCase()
      };
      const list = groupedContracts.get(underlying) || [];
      list.push(contract);
      groupedContracts.set(underlying, list);
    }
    const allContracts = new Map();
    const contracts = new Map();
    for (const [underlying, list] of groupedContracts) {
      const unique = [...new Map(list.sort((a, b) => a.expiry - b.expiry).map(item => [item.symbol, item])).values()];
      allContracts.set(underlying, unique);
      if (unique.length) contracts.set(underlying, unique[0]);
    }
    futuresMasterCache = { expiresAt: now + 6 * 60 * 60 * 1000, contracts, allContracts, optionLots };
  } catch (error) {
    // A missing/stale public symbol master must not interrupt equity quote fallback.
    futuresMasterCache = { expiresAt: Date.now() + 60 * 1000, contracts: new Map(), allContracts: new Map(), optionLots: new Map() };
  }
  return futuresMasterCache.contracts;
}

export async function getNearestFuturesLots(symbols = []) {
  await nearestFuturesContracts(symbols);
  const normalized = (symbols || []).map(symbol => normalizedUnderlying(symbol));
  return new Map(normalized.map(symbol => [symbol, futuresMasterCache.contracts.get(symbol) || null]));
}

async function quotePairs(symbols) {
  const isOptionContract = symbol => /^NSE:[A-Z0-9&_.-]+(?:CE|PE)$/.test(symbol);
  const optionSymbols = new Set(symbols.filter(isOptionContract));
  const stockSymbols = symbols.filter(symbol => !indexSymbols[symbol] && !optionSymbols.has(symbol));
  const contracts = stockSymbols.length ? await nearestFuturesContracts(stockSymbols) : new Map();
  const listedFutures = new Map([...futuresMasterCache.allContracts.values()].flat().map(contract => [contract.symbol, contract]));
  return symbols.map(symbol => {
    const indexSymbol = indexSymbols[symbol];
    if (indexSymbol) return { symbol, primary: indexSymbol, fallback: null, expiry: null, instrumentType: 'Index' };
    if (optionSymbols.has(symbol)) return { symbol, primary: symbol, fallback: null, expiry: null, instrumentType: 'Options' };
    const listedFuture = listedFutures.get(symbol);
    if (listedFuture) return { symbol, primary: listedFuture.symbol, fallback: null, expiry: listedFuture.expiry, instrumentType: 'Futures' };
    const underlying = normalizedUnderlying(symbol === 'SOLARIND' ? 'SOLARINDS' : symbol);
    const future = contracts.get(underlying);
    return {
      symbol,
      primary: future?.symbol || fyersSymbol(symbol),
      fallback: future ? fyersSymbol(symbol) : null,
      expiry: future?.expiry || null,
      instrumentType: future ? 'Futures' : 'Equity'
    };
  }).filter(pair => pair.primary);
}

async function fetchFyersQuotes(symbols, accessToken) {
  if (!symbols.length) return new Map();
  const url = new URL(`${fyersApiBase}/data/quotes`);
  url.searchParams.set('symbols', symbols.join(','));
  const response = await fetch(url, { headers: { Authorization: `${process.env.FYERS_APP_ID}:${accessToken}` }, signal: AbortSignal.timeout(8000) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.s === 'error') {
    const error = new Error(body.message || 'FYERS could not return live quotes.');
    error.status = response.status === 401 ? 401 : 502;
    throw error;
  }
  return new Map((body.d || []).filter(item => item.s === 'ok').map(item => [String(item.n || item.v?.symbol || '').toUpperCase(), item.v]));
}

async function fetchLastCompletedClose(symbol, accessToken) {
  const today = istDateKey(new Date());
  const fromDate = new Date(`${today}T00:00:00.000Z`);
  fromDate.setUTCDate(fromDate.getUTCDate() - 12);
  const url = new URL(`${fyersApiBase}/data/history`);
  url.searchParams.set('symbol', symbol);
  url.searchParams.set('resolution', 'D');
  url.searchParams.set('date_format', '1');
  url.searchParams.set('range_from', fromDate.toISOString().slice(0, 10));
  url.searchParams.set('range_to', today);
  url.searchParams.set('cont_flag', '1');
  const response = await fetch(url, { headers: { Authorization: `${process.env.FYERS_APP_ID}:${accessToken}` }, signal: AbortSignal.timeout(10000) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.s === 'error' || body.s === 'no_data') return null;
  const candles = (Array.isArray(body.candles) ? body.candles : [])
    .filter(row => Array.isArray(row) && Number(row[0]) > 0 && Number(row[4]) > 0)
    .sort((a, b) => Number(a[0]) - Number(b[0]));
  const candle = candles.at(-1);
  if (!candle) return null;
  const priorClose = candles.length > 1 ? Number(candles.at(-2)[4]) : 0;
  const timestamp = Number(candle[0]);
  return {
    price: Number(candle[4]),
    change: priorClose > 0 ? Number(candle[4]) - priorClose : 0,
    changePercent: priorClose > 0 ? (Number(candle[4]) - priorClose) / priorClose * 100 : 0,
    timestamp,
    open: Number(candle[1]) || null,
    high: Number(candle[2]) || null,
    low: Number(candle[3]) || null,
    previousClose: priorClose || null,
    volume: Number(candle[5]) || 0,
    priceBasis: 'Last completed NSE session close',
    asOf: new Date(timestamp * 1000).toISOString()
  };
}

function formatQuote(pair, item, instrumentType = pair.instrumentType || 'Equity') {
  return {
    symbol: pair.symbol,
    price: Number(item.lp),
    change: Number(item.ch || 0),
    changePercent: Number(item.chp || 0),
    timestamp: Number(item.tt || 0),
    instrumentType,
    contractSymbol: instrumentType === 'Futures' ? pair.primary : undefined,
    expiry: instrumentType === 'Futures' ? pair.expiry : undefined,
    open: Number(item.open_price) || null,
    high: Number(item.high_price) || null,
    low: Number(item.low_price) || null,
    previousClose: Number(item.prev_close_price) || null,
    volume: Number(item.volume) || 0,
    description: item.description || item.short_name || ''
  };
}

async function sessionFor(userId) {
  const session = await FyersSession.findOne({ userId });
  if (!session || session.expiresAt <= new Date()) return null;
  return { session, accessToken: openToken(session) };
}

// Save a once-per-session closing premium snapshot for pending option records.
// This is mark-to-market only and does not set result/exit or affect realized P&L.
router.post('/options-eod-marks', async (req, res, next) => {
  try {
    if (!configured()) return res.status(503).json({ error: 'FYERS is not configured on the server.' });
    const userId = req.user._id;
    const now = new Date();
    const today = istDateKey(now);
    const nowTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
    const credentials = await sessionFor(userId);
    if (!credentials) return res.status(401).json({ error: 'Connect FYERS to capture option closing marks.' });
    const NSE_2026_HOLIDAYS = new Set(['2026-01-15','2026-01-26','2026-03-03','2026-03-26','2026-03-31','2026-04-03','2026-04-14','2026-05-01','2026-05-28','2026-06-26','2026-09-14','2026-10-02','2026-10-20','2026-11-10','2026-11-24','2026-12-25']);
    const holidayRows = await MarketDay.find({ userId, isHoliday: true }).select('date note').lean();
    const holidays = new Set(holidayRows.filter(day => !String(day.date).startsWith('2026-') || NSE_2026_HOLIDAYS.has(day.date) || /special|emergency|unscheduled|exchange notice/i.test(String(day.note || ''))).map(day => day.date));
    // Include expired contracts too: their final available session is the expiry
    // session (or the prior exchange session when expiry falls on a holiday).
    const entries = await OptionEntry.find({ userId, result: 'Pending', contractSymbol: { $ne: '' } }).sort({ date: 1 }).limit(100);
    const updated = [];
    for (const entry of entries) {
      // Use the latest missing market session. Today is eligible after NSE close;
      // if the app was closed, the next visit catches the most recent session.
      let markDate = today;
      if (nowTime < '15:30') markDate = istDateKey(new Date(new Date(`${today}T12:00:00+05:30`).valueOf() - 86400000));
      if (entry.expiry && entry.expiry < markDate) markDate = entry.expiry;
      while (true) {
        const weekday = new Date(`${markDate}T12:00:00+05:30`).getUTCDay();
        if (weekday !== 0 && weekday !== 6 && !holidays.has(markDate)) break;
        markDate = istDateKey(new Date(new Date(`${markDate}T12:00:00+05:30`).valueOf() - 86400000));
      }
      if (markDate < entry.date || entry.eodMarks?.some(mark => mark.date === markDate)) continue;
      const expired = Boolean(entry.expiry && entry.expiry < today);
      const url = new URL(expired ? `${fyersApiBase}/data/history/fno/expired/historical-data` : `${fyersApiBase}/data/history`);
      url.searchParams.set('symbol', entry.contractSymbol);
      url.searchParams.set('resolution', '1');
      url.searchParams.set('date_format', expired ? '1' : '0');
      url.searchParams.set('range_from', expired ? markDate : String(Math.floor(new Date(`${markDate}T09:15:00+05:30`).valueOf() / 1000)));
      url.searchParams.set('range_to', expired ? markDate : String(Math.floor(new Date(`${markDate}T15:30:00+05:30`).valueOf() / 1000)));
      let response;
      let body;
      try {
        response = await fetch(url, { headers: { Authorization: `${process.env.FYERS_APP_ID}:${credentials.accessToken}` }, signal: AbortSignal.timeout(12000) });
        body = await response.json().catch(() => ({}));
      } catch { continue; }
      if (!response.ok || body.s === 'error' || body.s === 'no_data') continue;
      const candle = (Array.isArray(body.candles) ? body.candles : []).filter(row => Array.isArray(row) && Number(row[0]) > 0 && Number(row[4]) > 0).sort((a, b) => Number(b[0]) - Number(a[0]))[0];
      const premium = Number(candle?.[4]);
      if (!(premium > 0)) continue;
      const quantity = Number(entry.quantity) || Number(entry.lots) * Number(entry.lotSize);
      const mtmGross = (entry.action === 'Sell' ? Number(entry.entry) - premium : premium - Number(entry.entry)) * quantity;
      const markToMarket = mtmGross - (Number(entry.charges) || 0);
      entry.eodMarks.push({ date: markDate, premium, markToMarket, capturedAt: new Date(), priceBasis: 'last one-minute close' });
      await entry.save();
      updated.push({ id: String(entry._id), date: markDate, premium, markToMarket });
    }
    res.json({ updated, checked: entries.length, asOf: now.toISOString(), realized: false });
  } catch (error) { next(error); }
});

router.get('/status', async (req, res, next) => {
  try {
    const session = await FyersSession.findOne({ userId: req.user._id }).select('expiresAt encryptedAccessToken iv authTag');
    const validSession = Boolean(session && session.expiresAt > new Date());
    if (!configured() || !validSession) return res.json({ configured: configured(), connected: false, reachable: false, expiresAt: session?.expiresAt || null, checkedAt: new Date().toISOString() });
    let reachable = false, message = '';
    try {
      const accessToken = openToken(session);
      const response = await fetch(fyersApiBase + '/api/v3/profile', { headers: { Authorization: process.env.FYERS_APP_ID + ':' + accessToken }, signal: AbortSignal.timeout(4500) });
      const body = await response.json().catch(() => ({}));
      reachable = response.ok && body.s === 'ok';
      if (!reachable) message = body.message || 'FYERS rejected the active session.';
    } catch (error) { message = error.name === 'TimeoutError' ? 'FYERS connection timed out.' : 'Could not reach FYERS right now.'; }
    res.json({ configured: true, connected: validSession && reachable, reachable, expiresAt: session.expiresAt, checkedAt: new Date().toISOString(), message });
  } catch (error) { next(error); }
});

router.get('/lots', async (req, res, next) => {
  try {
    const contracts = await nearestFuturesContracts([]);
    const lots = [...contracts.values()]
      .filter(contract => contract.lotSize && contract.underlyingSymbol)
      .map(contract => ({ symbol: contract.underlyingSymbol, lotSize: contract.lotSize, contractSymbol: contract.symbol, expiry: contract.expiry }));
    res.set('Cache-Control', 'private, max-age=21600');
    res.json({ lots, source: 'FYERS NSE derivatives symbol master', asOf: new Date().toISOString() });
  } catch (error) { next(error); }
});

router.post('/connect', async (req, res) => {
  if (!configured()) return res.status(503).json({ error: 'Add FYERS_APP_ID, FYERS_APP_SECRET, FYERS_REDIRECT_URI, and FYERS_TOKEN_ENCRYPTION_KEY to the backend environment first.' });
  const state = jwt.sign({ sub: String(req.user._id), purpose: 'fyers-oauth', nonce: crypto.randomUUID() }, process.env.JWT_SECRET, { expiresIn: '10m' });
  const login = new URL(`${fyersApiBase}/api/v3/generate-authcode`);
  login.searchParams.set('client_id', process.env.FYERS_APP_ID);
  login.searchParams.set('redirect_uri', process.env.FYERS_REDIRECT_URI);
  login.searchParams.set('response_type', 'code');
  login.searchParams.set('state', state);
  res.json({ url: login.toString() });
});

router.delete('/disconnect', async (req, res, next) => {
  try {
    await FyersSession.deleteOne({ userId: req.user._id });
    res.json({ ok: true });
  } catch (error) { next(error); }
});

router.get('/quote', async (req, res, next) => {
  try {
    if (!configured()) return res.status(503).json({ error: 'FYERS is not configured on the server.' });
    const symbol = String(req.query.symbol || '').trim().toUpperCase();
    if (!fyersSymbol(symbol)) return res.status(400).json({ error: 'Enter a valid NSE symbol.' });
    const credentials = await sessionFor(req.user._id);
    if (!credentials) return res.status(401).json({ error: 'Connect FYERS to load live prices.' });
    const [pair] = await quotePairs([symbol]);
    const quotes = await fetchFyersQuotes([pair.primary], credentials.accessToken);
    let item = quotes.get(pair.primary);
    let type = pair.fallback ? 'Futures' : 'Equity';
    if (!item && pair.fallback) {
      item = (await fetchFyersQuotes([pair.fallback], credentials.accessToken)).get(pair.fallback);
      type = 'Equity';
    }
    if (!item || !Number.isFinite(Number(item.lp))) return res.status(404).json({ error: 'No live quote is available for this symbol.' });
    res.json({ quote: formatQuote(pair, item, type) });
  } catch (error) { next(error); }
});

router.get('/futures-contracts', async (req, res, next) => {
  try {
    const symbol = String(req.query.symbol || '').trim().toUpperCase();
    if (!fyersSymbol(symbol)) return res.status(400).json({ error: 'Enter a valid NSE stock symbol.' });
    const contracts = await nearestFuturesContracts([]);
    const underlying = normalizedUnderlying(symbol === 'SOLARIND' ? 'SOLARINDS' : symbol);
    const today = istDateKey(Date.now());
    const available = (futuresMasterCache.allContracts.get(underlying) || []).filter(item => istDateKey(item.expiry) >= today).slice(0, 3);
    res.set('Cache-Control', 'private, max-age=300');
    res.json({ symbol: underlying, contracts: available.map(item => ({ ...item, expiryDate: istDateKey(item.expiry) })) });
  } catch (error) { next(error); }
});

router.get('/daily-candle', async (req, res, next) => {
  try {
    if (!configured()) return res.status(503).json({ error: 'FYERS is not configured on the server.' });
    const underlying = String(req.query.symbol || '').trim().toUpperCase();
    const date = String(req.query.date || '').trim();
    if (!fyersSymbol(underlying)) return res.status(400).json({ error: 'Enter a valid NSE stock symbol.' });
    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : null;
    if (!parsedDate || Number.isNaN(parsedDate.valueOf()) || parsedDate.toISOString().slice(0, 10) !== date) {
      return res.status(400).json({ error: 'Choose a valid date for the daily price lookup.' });
    }
    const credentials = await sessionFor(req.user._id);
    if (!credentials) return res.status(401).json({ error: 'Connect FYERS to load historical daily prices.' });
    const futures = await nearestFuturesContracts([]);
    const normalizedSymbol = underlying === 'SOLARIND' ? 'SOLARINDS' : underlying;
    const underlyingKey = normalizedUnderlying(normalizedSymbol);
    const future = futures.get(underlyingKey);
    const requestedContract = String(req.query.contractSymbol || '').trim().toUpperCase();
    // Render can route consecutive requests to different instances or restart between
    // contract lookup and candle lookup. Warm the symbol master on every cold route.
    await nearestFuturesContracts([]);
    const allowedContracts = (futuresMasterCache.allContracts.get(underlyingKey) || []).slice(0, 3);
    const selectedFuture = requestedContract
      ? allowedContracts.find(item => item.symbol === requestedContract)
      : future;
    if (!selectedFuture) return res.status(404).json({ error: requestedContract
      ? 'That futures contract is no longer among the three available expiries. Refresh contracts and choose again.'
      : `No active futures contract is available for ${underlying}.` });
    const instrumentSymbol = selectedFuture.symbol;
    const instrumentType = 'Futures';
    const url = new URL(`${fyersApiBase}/data/history`);
    url.searchParams.set('symbol', instrumentSymbol);
    url.searchParams.set('resolution', 'D');
    url.searchParams.set('date_format', '1');
    url.searchParams.set('range_from', date);
    url.searchParams.set('range_to', date);
    url.searchParams.set('cont_flag', '1');
    const response = await fetch(url, {
      headers: { Authorization: `${process.env.FYERS_APP_ID}:${credentials.accessToken}` },
      signal: AbortSignal.timeout(12000)
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.s === 'error') {
      return res.status(response.status === 401 ? 401 : 502).json({ error: body.message || `FYERS could not load ${instrumentType.toLowerCase()} daily prices for ${underlying} on ${date}.` });
    }
    const candle = (Array.isArray(body.candles) ? body.candles : []).find(row => Array.isArray(row)
      && Number(row[1]) > 0 && Number(row[2]) > 0 && Number(row[3]) > 0 && Number(row[4]) > 0
      && Number(row[2]) >= Number(row[3]));
    if (!candle) return res.status(404).json({ error: `FYERS has no ${instrumentType.toLowerCase()} daily candle for ${underlying} on ${date}. The date may be a market holiday or unavailable in your FYERS history.` });
    const high = Number(candle[2]), low = Number(candle[3]), close = Number(candle[4]);
    if (high < low || close <= 0) return res.status(502).json({ error: 'FYERS returned invalid daily OHLC values. No prices were filled.' });
    let firstHit = null, firstHitTimestamp = null;
    const stop = Number(req.query.stop), target = Number(req.query.target);
    if (stop > 0 && target > 0 && low <= stop && high >= target) {
      const minuteUrl = new URL(`${fyersApiBase}/data/history`);
      minuteUrl.searchParams.set('symbol', instrumentSymbol);
      minuteUrl.searchParams.set('resolution', '1');
      minuteUrl.searchParams.set('date_format', '1');
      minuteUrl.searchParams.set('range_from', date);
      minuteUrl.searchParams.set('range_to', date);
      minuteUrl.searchParams.set('cont_flag', '1');
      const minuteResponse = await fetch(minuteUrl, { headers: { Authorization: `${process.env.FYERS_APP_ID}:${credentials.accessToken}` }, signal: AbortSignal.timeout(12000) });
      const minuteBody = await minuteResponse.json().catch(() => ({}));
      if (minuteResponse.ok && minuteBody.s !== 'error' && Array.isArray(minuteBody.candles)) {
        for (const row of minuteBody.candles.slice().sort((x, y) => Number(x[0]) - Number(y[0]))) {
          const hitStop = Number(row[3]) <= stop, hitTarget = Number(row[2]) >= target;
          if (!hitStop && !hitTarget) continue;
          // If both levels occur inside the same one-minute bar, their order is unknowable.
          if (hitStop && hitTarget) break;
          firstHit = hitStop ? 'SL Hit' : 'TP Hit';
          firstHitTimestamp = Number(row[0]);
          break;
        }
      }
    }
    res.set('Cache-Control', 'private, max-age=60');
    res.json({ symbol: underlying, date, open: Number(candle[1]), high, low, close, volume: Number(candle[5]) || 0, source: 'FYERS daily candle', instrumentType, contractSymbol: selectedFuture.symbol, expiry: selectedFuture.expiry, lotSize: selectedFuture.lotSize, firstHit, firstHitTimestamp, asOf: new Date().toISOString() });
  } catch (error) { next(error); }
});

router.get('/weekly-candle', async (req, res, next) => {
  try {
    if (!configured()) return res.status(503).json({ error: 'FYERS is not configured on the server.' });
    const underlying = String(req.query.symbol || '').trim().toUpperCase();
    const referenceDate = String(req.query.date || '').trim();
    if (!fyersSymbol(underlying)) return res.status(400).json({ error: 'Enter a valid NSE stock symbol.' });
    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(referenceDate) ? new Date(`${referenceDate}T00:00:00.000Z`) : null;
    if (!parsedDate || Number.isNaN(parsedDate.valueOf()) || parsedDate.toISOString().slice(0, 10) !== referenceDate) {
      return res.status(400).json({ error: 'Choose a valid date for the weekly futures lookup.' });
    }
    const credentials = await sessionFor(req.user._id);
    if (!credentials) return res.status(401).json({ error: 'Connect FYERS to load historical weekly futures prices.' });
    const normalizedSymbol = underlying === 'SOLARIND' ? 'SOLARINDS' : underlying;
    const underlyingKey = normalizedUnderlying(normalizedSymbol);
    const requestedContract = String(req.query.contractSymbol || '').trim().toUpperCase();
    const allowedContracts = (futuresMasterCache.allContracts.get(underlyingKey) || []).slice(0, 3);
    const selectedFuture = requestedContract
      ? allowedContracts.find(item => item.symbol === requestedContract)
      : (await nearestFuturesContracts([])).get(underlyingKey);
    if (!selectedFuture) return res.status(404).json({ error: requestedContract
      ? 'That futures contract is no longer among the three available expiries. Refresh contracts and choose again.'
      : `No active futures contract is available for ${underlying}.` });

    const referenceDay = new Date(`${referenceDate}T12:00:00.000Z`).getUTCDay();
    const mondayOffset = (referenceDay + 6) % 7;
    const weekMonday = new Date(`${referenceDate}T00:00:00.000Z`);
    weekMonday.setUTCDate(weekMonday.getUTCDate() - mondayOffset);
    const today = istDateKey(Date.now());
    const nowTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
    const isHistoricalDate = referenceDate < today;
    const weekIsComplete = isHistoricalDate || referenceDay === 6 || referenceDay === 0 || (referenceDay === 5 && nowTime >= '15:35');
    if (!weekIsComplete) weekMonday.setUTCDate(weekMonday.getUTCDate() - 7);
    const latestAllowedWeek = weekMonday.toISOString().slice(0, 10);
    const rangeStart = new Date(`${latestAllowedWeek}T00:00:00.000Z`);
    rangeStart.setUTCDate(rangeStart.getUTCDate() - 84);
    const url = new URL(`${fyersApiBase}/data/history`);
    url.searchParams.set('symbol', selectedFuture.symbol);
    url.searchParams.set('resolution', '1W');
    url.searchParams.set('date_format', '1');
    url.searchParams.set('range_from', rangeStart.toISOString().slice(0, 10));
    url.searchParams.set('range_to', referenceDate);
    url.searchParams.set('cont_flag', '1');
    const response = await fetch(url, {
      headers: { Authorization: `${process.env.FYERS_APP_ID}:${credentials.accessToken}` },
      signal: AbortSignal.timeout(12000)
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.s === 'error') return res.status(response.status === 401 ? 401 : 502).json({ error: body.message || `FYERS could not load weekly futures prices for ${underlying}.` });
    const candles = (Array.isArray(body.candles) ? body.candles : []).filter(row => Array.isArray(row)
      && Number(row[0]) > 0 && Number(row[1]) > 0 && Number(row[2]) > 0 && Number(row[3]) > 0 && Number(row[4]) > 0
      && Number(row[2]) >= Number(row[3]));
    const candle = candles
      .filter(row => {
        const candleDate = istDateKey(Number(row[0]) * 1000);
        const day = new Date(`${candleDate}T12:00:00.000Z`).getUTCDay();
        const offset = (day + 6) % 7;
        const candleMonday = new Date(`${candleDate}T00:00:00.000Z`);
        candleMonday.setUTCDate(candleMonday.getUTCDate() - offset);
        return candleMonday.toISOString().slice(0, 10) <= latestAllowedWeek;
      })
      .sort((a, b) => Number(b[0]) - Number(a[0]))[0];
    if (!candle) return res.status(404).json({ error: `FYERS has no completed weekly futures candle for ${underlying}.` });
    const candleDate = istDateKey(Number(candle[0]) * 1000);
    const weekday = new Date(`${candleDate}T12:00:00.000Z`).getUTCDay();
    const candleMonday = new Date(`${candleDate}T00:00:00.000Z`);
    candleMonday.setUTCDate(candleMonday.getUTCDate() - ((weekday + 6) % 7));
    const weekStart = candleMonday.toISOString().slice(0, 10);
    const weekEnd = new Date(candleMonday);
    weekEnd.setUTCDate(weekEnd.getUTCDate() + 4);
    const high = Number(candle[2]), low = Number(candle[3]), close = Number(candle[4]);
    if (!(high >= low && close > 0)) return res.status(502).json({ error: 'FYERS returned invalid weekly OHLC values. No prices were filled.' });
    res.set('Cache-Control', 'private, max-age=60');
    res.json({ symbol: normalizedSymbol, date: weekEnd.toISOString().slice(0, 10), candleDate, weekStart, weekEnd: weekEnd.toISOString().slice(0, 10), open: Number(candle[1]), high, low, close, volume: Number(candle[5]) || 0, source: 'FYERS completed weekly candle', interval: '1W', instrumentType: 'Futures', contractSymbol: selectedFuture.symbol, expiry: selectedFuture.expiry, lotSize: selectedFuture.lotSize, asOf: new Date().toISOString() });
  } catch (error) { next(error); }
});

router.get('/options-chain', async (req, res, next) => {
  try {
    if (!configured()) return res.status(503).json({ error: 'FYERS is not configured on the server.' });
    const requestedSymbol = String(req.query.symbol || '').trim().toUpperCase();
    const symbol = indexSymbols[requestedSymbol] || fyersSymbol(requestedSymbol);
    if (!symbol) return res.status(400).json({ error: 'Search for a valid NSE stock or index first.' });
    const credentials = await sessionFor(req.user._id);
    if (!credentials) return res.status(401).json({ error: 'Connect FYERS to load option-chain data.' });

    const url = new URL(`${fyersApiBase}/data/options-chain-v3`);
    url.searchParams.set('symbol', symbol);
    url.searchParams.set('strikecount', '50');
    url.searchParams.set('greeks', '1');
    const timestamp = String(req.query.expiry || '').trim();
    if (timestamp) url.searchParams.set('timestamp', timestamp);
    const response = await fetch(url, {
      headers: { Authorization: `${process.env.FYERS_APP_ID}:${credentials.accessToken}` },
      signal: AbortSignal.timeout(15000)
    });
    const body = await response.json().catch(() => ({}));
    const data = body.data || body;
    if (!response.ok || body.s === 'error' || data.s === 'error') {
      return res.status(response.status === 401 ? 401 : 502).json({ error: body.message || data.message || 'FYERS could not load this option chain.' });
    }

    const today = istDateKey(Date.now());
    const expiries = (Array.isArray(data.expiryData) ? data.expiryData : [])
      .map(item => ({ date: expiryDateKey(item.date), label: String(item.date || ''), timestamp: String(item.expiry || '') }))
      .filter(item => item.date && item.date >= today && item.timestamp)
      .sort((a, b) => a.date.localeCompare(b.date));
    if (!expiries.length) return res.status(404).json({ error: 'FYERS has no upcoming option expiry for this stock or index.' });

    const selectedExpiry = timestamp ? expiries.find(item => item.timestamp === timestamp) : expiries[0];
    if (!selectedExpiry) return res.status(400).json({ error: 'That expiry is no longer available. Refresh the option chain.' });
    await nearestFuturesContracts([]);
    const contracts = (Array.isArray(data.optionsChain) ? data.optionsChain : [])
      .filter(item => ['CE', 'PE'].includes(String(item.option_type || '').toUpperCase()) && item.symbol && Number(item.strike_price) > 0)
      .map(item => {
        const contractSymbol = String(item.symbol).toUpperCase();
        return {
          symbol: contractSymbol,
          strike: Number(item.strike_price),
          optionType: String(item.option_type).toUpperCase(),
          ltp: Number(item.ltp) || 0,
          bid: Number(item.bid) || 0,
          ask: Number(item.ask) || 0,
          change: Number(item.ltpch) || 0,
          changePercent: Number(item.ltpchp) || 0,
          openInterest: Number(item.oi) || 0,
          volume: Number(item.volume) || 0,
          lotSize: futuresMasterCache.optionLots.get(contractSymbol) || null,
          greeks: item.greeks || null
        };
      })
      .sort((a, b) => a.strike - b.strike || a.optionType.localeCompare(b.optionType));
    if (!contracts.length) return res.status(404).json({ error: 'No option contracts were returned for this expiry.' });
    res.set('Cache-Control', 'private, max-age=5');
    res.json({ underlying: requestedSymbol, underlyingQuote: (data.optionsChain || []).find(item => !item.option_type && Number(item.strike_price) === -1)?.ltp || null, expiries, selectedExpiry, contracts, asOf: new Date().toISOString() });
  } catch (error) { next(error); }
});

// Ask FYERS for the broker-side margin estimate for one option position.
// This is a read-only calculator call; it does not place or modify an order.
router.post('/margin-estimate', async (req, res, next) => {
  try {
    if (!configured()) return res.status(503).json({ error: 'FYERS is not configured on the server.' });
    const credentials = await sessionFor(req.user._id);
    if (!credentials) return res.status(401).json({ error: 'Connect FYERS to estimate the required margin.' });
    const symbol = String(req.body?.symbol || '').trim().toUpperCase();
    const quantity = Number(req.body?.quantity);
    const lotSize = Number(req.body?.lotSize);
    const side = req.body?.side === 'Sell' ? -1 : req.body?.side === 'Buy' ? 1 : 0;
    const limitPrice = Number(req.body?.limitPrice);
    if (!/^NSE:[A-Z0-9&_.-]+(?:CE|PE)$/.test(symbol)) return res.status(400).json({ error: 'Select a valid option contract to estimate margin.' });
    if (!Number.isSafeInteger(quantity) || quantity <= 0) return res.status(400).json({ error: 'Enter a valid whole-share contract quantity.' });
    if (Number.isSafeInteger(lotSize) && lotSize > 0 && quantity % lotSize !== 0) return res.status(400).json({ error: `Quantity must be a multiple of this contract's ${lotSize.toLocaleString('en-IN')} lot size.` });
    if (!side) return res.status(400).json({ error: 'Choose Buy or Sell.' });
    if (!(limitPrice > 0) || !Number.isFinite(limitPrice)) return res.status(400).json({ error: 'Enter a valid option premium before estimating margin.' });

    const response = await fetch(`${fyersApiBase}/api/v3/multiorder/margin`, {
      method: 'POST',
      headers: {
        Authorization: `${process.env.FYERS_APP_ID}:${credentials.accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ data: [{ symbol, qty: quantity, side, type: 1, productType: 'MARGIN', limitPrice }] }),
      signal: AbortSignal.timeout(12000)
    });
    const body = await response.json().catch(() => ({}));
    const data = body.data || body;
    const margin = Number(data.margin_new_order ?? data.margin_total);
    if (!response.ok || body.s === 'error' || data.s === 'error' || !Number.isFinite(margin)) {
      return res.status(response.status === 401 ? 401 : 502).json({ error: body.message || data.message || 'FYERS did not return a margin estimate for this contract.' });
    }
    res.json({
      marginRequired: margin,
      premiumValue: limitPrice * quantity,
      availableMargin: Number.isFinite(Number(data.margin_avail)) ? Number(data.margin_avail) : null,
      productType: 'MARGIN',
      source: 'FYERS margin calculator',
      asOf: new Date().toISOString()
    });
  } catch (error) { next(error); }
});

// Estimate the live broker margin for exactly one current stock-futures lot.
// This is a read-only FYERS calculator request; it never places an order.
router.post('/futures-margin-estimate', async (req, res, next) => {
  try {
    if (!configured()) return res.status(503).json({ error: 'FYERS is not configured on the server.' });
    const credentials = await sessionFor(req.user._id);
    if (!credentials) return res.status(401).json({ error: 'Connect FYERS to estimate futures margin.' });
    const requested = String(req.body?.symbol || '').trim().toUpperCase();
    const sideName = req.body?.side === 'Sell' ? 'Sell' : req.body?.side === 'Buy' ? 'Buy' : '';
    if (!fyersSymbol(requested)) return res.status(400).json({ error: 'Enter a valid NSE stock symbol.' });
    if (!sideName) return res.status(400).json({ error: 'Choose Buy or Sell.' });
    const futures = await nearestFuturesContracts([]);
    const underlying = normalizedUnderlying(requested === 'SOLARIND' ? 'SOLARINDS' : requested);
    const requestedContract = String(req.body?.contractSymbol || '').trim().toUpperCase();
    const currentContracts = futuresMasterCache.allContracts.get(underlying) || [];
    const contract = requestedContract
      ? currentContracts.slice(0, 3).find(item => item.symbol === requestedContract)
      : futures.get(underlying);
    if (requestedContract && !contract) return res.status(400).json({ error: 'Choose one of the currently available FYERS futures contracts.' });
    if (!contract?.lotSize) return res.status(404).json({ error: `No current futures lot is available for ${requested}.` });
    const [quote] = await fetchFyersQuotes([contract.symbol], credentials.accessToken);
    const price = Number(quote?.[1]?.lp);
    if (!(price > 0)) return res.status(502).json({ error: `FYERS did not return a live price for ${contract.symbol}.` });
    const side = sideName === 'Sell' ? -1 : 1;
    const response = await fetch(`${fyersApiBase}/api/v3/multiorder/margin`, {
      method: 'POST',
      headers: { Authorization: `${process.env.FYERS_APP_ID}:${credentials.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: [{ symbol: contract.symbol, qty: contract.lotSize, side, type: 1, productType: 'MARGIN', limitPrice: price }] }),
      signal: AbortSignal.timeout(12000)
    });
    const body = await response.json().catch(() => ({}));
    const data = body.data || body;
    const margin = Number(data.margin_new_order ?? data.margin_total);
    if (!response.ok || body.s === 'error' || data.s === 'error' || !Number.isFinite(margin) || margin < 0) {
      return res.status(response.status === 401 ? 401 : 502).json({ error: body.message || data.message || `FYERS could not estimate margin for ${contract.symbol}.` });
    }
    res.json({ symbol: requested, contractSymbol: contract.symbol, expiry: istDateKey(contract.expiry), lotSize: contract.lotSize, futurePrice: price, side: sideName, marginPerLot: margin, availableMargin: Number.isFinite(Number(data.margin_avail)) ? Number(data.margin_avail) : null, source: 'FYERS margin calculator', asOf: new Date().toISOString() });
  } catch (error) { next(error); }
});

router.get('/option-history', async (req, res, next) => {
  try {
    if (!configured()) return res.status(503).json({ error: 'FYERS is not configured on the server.' });
    const symbol = String(req.query.symbol || '').trim().toUpperCase();
    const date = String(req.query.date || '').trim();
    const time = String(req.query.time || '').trim();
    const expiry = String(req.query.expiry || '').trim();
    const closingMode = req.query.mode === 'close';
    if (!/^NSE:[A-Z0-9&_.-]+(?:CE|PE)$/.test(symbol)) return res.status(400).json({ error: 'Select a valid FYERS option contract before looking up its historical premium.' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return res.status(400).json({ error: 'Choose a valid trading date and entry time.' });
    const target = new Date(`${date}T${time}:00+05:30`);
    const dateParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(target);
    const localDate = `${dateParts.find(part => part.type === 'year')?.value}-${dateParts.find(part => part.type === 'month')?.value}-${dateParts.find(part => part.type === 'day')?.value}`;
    if (Number.isNaN(target.valueOf()) || localDate !== date) return res.status(400).json({ error: 'Choose a valid trading date and entry time.' });
    const weekday = new Date(`${date}T12:00:00+05:30`).getUTCDay();
    if (weekday === 0 || weekday === 6) return res.status(422).json({ error: `NSE was closed on ${date} (${weekday === 0 ? 'Sunday' : 'Saturday'}). Choose a trading date or enter the premium manually.` });
    if (expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) return res.status(400).json({ error: 'Choose a valid option expiry.' });
    if (target.valueOf() > Date.now()) return res.status(400).json({ error: 'That entry time is in the future. Choose a past market time.' });
    const credentials = await sessionFor(req.user._id);
    if (!credentials) return res.status(401).json({ error: 'Connect FYERS to look up historical option premiums.' });

    const targetEpoch = Math.floor(target.valueOf() / 1000);
    const istTodayParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
    const istToday = `${istTodayParts.find(part => part.type === 'year')?.value}-${istTodayParts.find(part => part.type === 'month')?.value}-${istTodayParts.find(part => part.type === 'day')?.value}`;
    const expiredContract = Boolean(expiry && expiry < istToday);
    const url = new URL(expiredContract
      ? `${fyersApiBase}/data/history/fno/expired/historical-data`
      : `${fyersApiBase}/data/history`);
    url.searchParams.set('symbol', symbol);
    url.searchParams.set('resolution', '1');
    url.searchParams.set('date_format', expiredContract ? '1' : '0');
    const sessionOpen = Math.floor(new Date(`${date}T09:14:00+05:30`).valueOf() / 1000);
    const sessionClose = Math.floor(new Date(`${date}T15:31:00+05:30`).valueOf() / 1000);
    url.searchParams.set('range_from', expiredContract ? date : String(closingMode ? sessionOpen : targetEpoch - 240));
    url.searchParams.set('range_to', expiredContract ? date : String(closingMode ? sessionClose : targetEpoch + 60));
    let response;
    let body;
    try {
      response = await fetch(url, { headers: { Authorization: `${process.env.FYERS_APP_ID}:${credentials.accessToken}` }, signal: AbortSignal.timeout(12000) });
      body = await response.json().catch(() => ({}));
    } catch (error) {
      return res.status(502).json({ error: `Could not reach FYERS historical data: ${error.message || 'network request failed'}. You can enter the premium manually.` });
    }
    if (!response.ok || body.s === 'error') {
      const status = response.status === 401 ? 401 : response.status === 429 ? 429 : 502;
      const code = body.code ? ` (FYERS ${body.code})` : '';
      return res.status(status).json({ error: `${body.message || 'FYERS could not load historical candles for this option contract.'}${code}` });
    }
    const candles = Array.isArray(body.candles) ? body.candles : [];
    if (body.s === 'no_data') return res.status(404).json({ error: 'FYERS has no historical candles for this option contract and trading date. Confirm the date was an NSE trading session, or enter the premium manually.' });
    const requestedMinute = Math.floor(targetEpoch / 60) * 60;
    const exactMinute = candles.find(item => Array.isArray(item) && Number(item[0]) === requestedMinute);
    const completedMinute = candles
      .filter(item => Array.isArray(item) && Number(item[0]) + 60 <= targetEpoch)
      .sort((a, b) => Number(b[0]) - Number(a[0]))[0];
    const lastSessionCandle = closingMode ? candles
      .filter(item => Array.isArray(item) && Number(item[0]) >= sessionOpen && Number(item[0]) < sessionClose)
      .sort((a, b) => Number(b[0]) - Number(a[0]))[0] : null;
    const candle = closingMode ? lastSessionCandle : exactMinute || completedMinute;
    const price = closingMode ? Number(candle?.[4]) : exactMinute ? Number(candle?.[1]) : Number(candle?.[4]);
    const priceTimestamp = exactMinute && !closingMode ? Number(candle?.[0]) : Number(candle?.[0]) + 60;
    if (!candle || !Number.isFinite(price) || (!closingMode && targetEpoch - priceTimestamp > 180)) {
      return res.status(404).json({ error: 'No one-minute premium candle was available near that time. This contract may be expired or have no trade at that minute; enter the premium manually.' });
    }
    const candleDate = new Date(priceTimestamp * 1000);
    const candleTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(candleDate);
    res.set('Cache-Control', 'private, max-age=60');
    res.json({ symbol, date, requestedTime: time, candleTime, priceBasis: closingMode ? 'latest session candle close' : exactMinute ? 'minute open' : 'previous minute close', resolution: '1 minute', source: expiredContract ? 'expired F&O candles' : 'active-contract candles', price, open: Number(candle[1]), high: Number(candle[2]), low: Number(candle[3]), close: Number(candle[4]), volume: Number(candle[5]) || 0, asOf: new Date().toISOString() });
  } catch (error) { next(error); }
});

router.get('/option-target-premium', async (req, res, next) => {
  try {
    if (!configured()) return res.status(503).json({ error: 'FYERS is not configured on the server.' });
    const underlying = String(req.query.underlying || '').trim().toUpperCase();
    const option = String(req.query.option || '').trim().toUpperCase();
    const date = String(req.query.date || '').trim();
    const time = String(req.query.time || '').trim();
    const expiry = String(req.query.expiry || '').trim();
    const level = Number(req.query.level);
    if (!fyersSymbol(underlying)) return res.status(400).json({ error: 'Choose a valid underlying stock or index.' });
    if (!/^NSE:[A-Z0-9&_.-]+(?:CE|PE)$/.test(option)) return res.status(400).json({ error: 'Select a valid option contract first.' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) || !(level > 0)) return res.status(400).json({ error: 'Enter a valid trading date, entry time, and underlying target price.' });
    if (expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) return res.status(400).json({ error: 'Choose a valid option expiry.' });
    const entry = new Date(`${date}T${time}:00+05:30`);
    if (Number.isNaN(entry.valueOf()) || istDateKey(entry) !== date) return res.status(400).json({ error: 'Choose a valid trading date and entry time.' });
    const today = istDateKey(Date.now());
    if (date > today) return res.status(400).json({ error: 'Entry date cannot be in the future.' });
    const credentials = await sessionFor(req.user._id);
    if (!credentials) return res.status(401).json({ error: 'Connect FYERS to look up historical premiums.' });

    // Start at the first full candle that begins at or after the chosen entry time.
    const startEpoch = Math.ceil(entry.valueOf() / 60000) * 60;
    const endEpoch = Math.floor(Date.now() / 60000) * 60 - 60;
    const endDate = expiry && expiry < today ? expiry : today;
    if (endDate < date) return res.status(400).json({ error: 'The selected option expired before its entry date.' });
    if (endEpoch < startEpoch) return res.json({ matched: false, watching: true, reason: 'No completed market candles have occurred since entry yet.' });
    const expiredContract = Boolean(expiry && expiry < today);
    const underlyingSymbol = indexSymbols[underlying] || fyersSymbol(underlying);

    async function getCandles(symbol, fromDate, toDate, isExpiredOption = false) {
      const url = new URL(isExpiredOption
        ? `${fyersApiBase}/data/history/fno/expired/historical-data`
        : `${fyersApiBase}/data/history`);
      url.searchParams.set('symbol', symbol);
      url.searchParams.set('resolution', '1');
      url.searchParams.set('date_format', isExpiredOption ? '1' : '0');
      const fromEpoch = Math.floor(new Date(`${fromDate}T00:00:00+05:30`).valueOf() / 1000);
      const toEpoch = Math.floor(new Date(`${toDate}T23:59:59+05:30`).valueOf() / 1000);
      url.searchParams.set('range_from', isExpiredOption ? fromDate : String(Math.max(fromEpoch, startEpoch)));
      url.searchParams.set('range_to', isExpiredOption ? toDate : String(Math.min(toEpoch, endEpoch)));
      const response = await fetch(url, { headers: { Authorization: `${process.env.FYERS_APP_ID}:${credentials.accessToken}` }, signal: AbortSignal.timeout(15000) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || body.s === 'error') {
        const error = new Error(body.message || `FYERS could not load historical candles for ${symbol}.`);
        error.status = response.status === 401 ? 401 : response.status === 429 ? 429 : 502;
        throw error;
      }
      return Array.isArray(body.candles) ? body.candles : [];
    }

    const underlyingCandles = [];
    const optionCandles = [];
    let chunkStart = new Date(`${date}T00:00:00+05:30`);
    const finalDate = new Date(`${endDate}T00:00:00+05:30`);
    let chunks = 0;
    while (chunkStart <= finalDate) {
      const chunkEnd = new Date(chunkStart.valueOf());
      chunkEnd.setUTCDate(chunkEnd.getUTCDate() + 99);
      if (chunkEnd > finalDate) chunkEnd.setTime(finalDate.valueOf());
      const fromDate = istDateKey(chunkStart);
      const toDate = istDateKey(chunkEnd);
      chunks += 1;
      if (expiredContract && chunks > 5) return res.status(422).json({ error: 'This contract history exceeds the FYERS expired-data request allowance for one lookup. Narrow the entry/expiry range or enter the premium manually.' });
      const [underlyingBatch, optionBatch] = await Promise.all([
        getCandles(underlyingSymbol, fromDate, toDate),
        getCandles(option, fromDate, toDate, expiredContract)
      ]);
      underlyingCandles.push(...underlyingBatch);
      optionCandles.push(...optionBatch);
      chunkStart = new Date(chunkEnd.valueOf());
      chunkStart.setUTCDate(chunkStart.getUTCDate() + 1);
    }
    const firstTouch = underlyingCandles
      .filter(candle => Array.isArray(candle) && Number(candle[0]) >= startEpoch && Number(candle[0]) <= endEpoch && Number(candle[3]) <= level && Number(candle[2]) >= level)
      .sort((a, b) => Number(a[0]) - Number(b[0]))[0];
    if (!firstTouch) {
      res.set('Cache-Control', 'private, max-age=30');
      return res.json({ matched: false, watching: !expiredContract, reason: `The underlying has not traded through ${level} since entry yet.` });
    }
    const timestamp = Number(firstTouch[0]);
    const hitDate = istDateKey(timestamp * 1000);
    const optionCandle = optionCandles.find(candle => Array.isArray(candle) && Number(candle[0]) === timestamp);
    const premium = Number(optionCandle?.[4]);
    if (!optionCandle || !(premium > 0)) return res.status(404).json({ error: 'The underlying touched this level, but FYERS has no matching one-minute candle for the selected option. Enter its premium manually.' });
    const candleTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(timestamp * 1000));
    res.set('Cache-Control', 'private, max-age=60');
    res.json({ matched: true, underlying, option, entryDate: date, hitDate, level, candleTime, priceBasis: 'matching one-minute option close', premium, underlyingCandle: { open: Number(firstTouch[1]), high: Number(firstTouch[2]), low: Number(firstTouch[3]), close: Number(firstTouch[4]) }, optionCandle: { open: Number(optionCandle[1]), high: Number(optionCandle[2]), low: Number(optionCandle[3]), close: premium }, asOf: new Date().toISOString() });
  } catch (error) { next(error); }
});

router.get('/quotes', async (req, res, next) => {
  try {
    if (!configured()) return res.status(503).json({ error: 'FYERS is not configured on the server.' });
    const requested = String(req.query.symbols || '').split(',').map(value => value.trim().toUpperCase()).filter(Boolean);
    const symbols = [...new Set(requested)].slice(0, 50);
    if (!symbols.length) return res.json({ quotes: {} });
    const instrument = String(req.query.instrument || '').toLowerCase();
    const pairs = instrument === 'futures'
      ? symbols.filter(symbol => /^NSE:[A-Z0-9&_.-]+FUT$/.test(symbol))
        .map(symbol => ({ symbol, primary: symbol, fallback: null, expiry: null, instrumentType: 'Futures' }))
      : instrument === 'equity'
        ? symbols.map(symbol => indexSymbols[symbol]
          ? { symbol, primary: indexSymbols[symbol], fallback: null, expiry: null, instrumentType: 'Index' }
          : { symbol, primary: fyersSymbol(symbol), fallback: null, expiry: null, instrumentType: 'Equity' }).filter(pair => pair.primary)
        : await quotePairs(symbols);
    const credentials = await sessionFor(req.user._id);
    if (!credentials) return res.status(401).json({ error: 'Connect FYERS to load live prices.' });
    if (String(req.query.basis || '').toLowerCase() === 'close') {
      const quotes = {};
      await Promise.all(pairs.map(async pair => {
        try {
          let quote = await fetchLastCompletedClose(pair.primary, credentials.accessToken);
          let sourceType = pair.instrumentType || 'Equity';
          if (!quote && pair.fallback) {
            quote = await fetchLastCompletedClose(pair.fallback, credentials.accessToken);
            sourceType = 'Equity';
          }
          if (quote) quotes[pair.symbol] = {
            symbol: pair.symbol,
            ...quote,
            instrumentType: sourceType,
            contractSymbol: sourceType === 'Futures' ? pair.primary : undefined,
            expiry: sourceType === 'Futures' ? pair.expiry : undefined
          };
        } catch { /* A single missing symbol must not block other pending positions. */ }
      }));
      res.set('Cache-Control', 'private, no-store');
      return res.json({ quotes, priceBasis: 'Last completed NSE session close', asOf: new Date().toISOString() });
    }
    const responses = await fetchFyersQuotes(pairs.map(pair => pair.primary), credentials.accessToken);
    const missingFallbacks = pairs.filter(pair => pair.fallback && !responses.has(pair.primary));
    if (missingFallbacks.length) {
      const fallbackQuotes = await fetchFyersQuotes([...new Set(missingFallbacks.map(pair => pair.fallback))], credentials.accessToken);
      for (const [symbol, quote] of fallbackQuotes) responses.set(symbol, quote);
    }
    const quotes = {};
    for (const pair of pairs) {
      const item = responses.get(pair.primary);
      if (item && Number.isFinite(Number(item.lp))) quotes[pair.symbol] = formatQuote(pair, item, pair.instrumentType === 'Options' ? 'Options' : pair.fallback ? 'Futures' : pair.instrumentType || 'Equity');
      else if (pair.fallback) {
        const equity = responses.get(pair.fallback);
        if (equity && Number.isFinite(Number(equity.lp))) quotes[pair.symbol] = formatQuote(pair, equity, 'Equity');
      }
    }
    res.set('Cache-Control', 'private, no-store');
    res.json({ quotes, priceBasis: 'Live FYERS quote', asOf: new Date().toISOString() });
  } catch (error) { next(error); }
});

router.get('/index-history', async (req, res, next) => {
  try {
    const key = String(req.query.symbol || '').trim().toUpperCase();
    const symbol = indexSymbols[key];
    if (!symbol) return res.status(400).json({ error: 'Choose NIFTY50 or BANKNIFTY.' });
    const cached = indexHistoryCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return res.json(cached.data);
    const credentials = await sessionFor(req.user._id);
    if (!credentials) return res.status(401).json({ error: 'Connect FYERS to load live index charts.' });
    const now = new Date();
    const todayParts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
    const to = `${todayParts.year}-${todayParts.month}-${todayParts.day}`;
    const fromDate = new Date(`${to}T00:00:00.000Z`);
    fromDate.setUTCDate(fromDate.getUTCDate() - 7);
    const from = fromDate.toISOString().slice(0, 10);
    const url = new URL(`${fyersApiBase}/data/history`);
    url.searchParams.set('symbol', symbol);
    url.searchParams.set('resolution', '5');
    url.searchParams.set('date_format', '1');
    url.searchParams.set('range_from', from);
    url.searchParams.set('range_to', to);
    url.searchParams.set('cont_flag', '1');
    const response = await fetch(url, { headers: { Authorization: `${process.env.FYERS_APP_ID}:${credentials.accessToken}` } });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.s === 'error') return res.status(response.status === 401 ? 401 : 502).json({ error: body.message || 'FYERS could not load the index chart.' });
    const data = { symbol: key, candles: Array.isArray(body.candles) ? body.candles : [], asOf: new Date().toISOString() };
    indexHistoryCache.set(key, { data, expiresAt: Date.now() + 5 * 60 * 1000 });
    res.set('Cache-Control', 'private, max-age=300');
    res.json(data);
  } catch (error) { next(error); }
});

router.get('/chart-history', async (req, res, next) => {
  try {
    if (!configured()) return res.status(503).json({ error: 'FYERS is not configured on the server.' });
    const entered = String(req.query.symbol || '').trim().toUpperCase();
    const resolution = String(req.query.resolution || '10').trim();
    const expiry = String(req.query.expiry || '').trim();
    if (!['10', 'D'].includes(resolution)) return res.status(400).json({ error: 'Choose a supported chart interval.' });
    if (expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) return res.status(400).json({ error: 'Choose a valid contract expiry for this chart.' });
    const symbol = indexSymbols[entered] || fyersSymbol(entered);
    if (!symbol) return res.status(400).json({ error: 'Choose a valid market symbol.' });
    const expiredContract = Boolean(expiry && expiry < istDateKey(new Date()));
    const cacheKey = `${symbol}:${resolution}:${expiry}`;
    const cached = chartHistoryCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return res.json(cached.data);
    const credentials = await sessionFor(req.user._id);
    if (!credentials) return res.status(401).json({ error: 'Connect FYERS to load chart history.' });
    const today = istDateKey(new Date());
    const chartEnd = expiredContract ? expiry : today;
    const fromDate = new Date(`${chartEnd}T00:00:00+05:30`);
    fromDate.setUTCDate(fromDate.getUTCDate() - (resolution === 'D' ? 365 : 45));
    const url = new URL(expiredContract ? `${fyersApiBase}/data/history/fno/expired/historical-data` : `${fyersApiBase}/data/history`);
    url.searchParams.set('symbol', symbol);
    url.searchParams.set('resolution', resolution);
    url.searchParams.set('date_format', '1');
    url.searchParams.set('range_from', istDateKey(fromDate));
    url.searchParams.set('range_to', chartEnd);
    if (symbol.includes('FUT') || symbol.endsWith('-INDEX')) url.searchParams.set('cont_flag', '1');
    const response = await fetch(url, { headers: { Authorization: `${process.env.FYERS_APP_ID}:${credentials.accessToken}` }, signal: AbortSignal.timeout(15000) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.s === 'error' || body.s === 'no_data') return res.status(response.status === 401 ? 401 : 502).json({ error: body.message || `FYERS could not load ${resolution === 'D' ? 'daily' : '10-minute'} candles for ${entered}.` });
    const candles = (Array.isArray(body.candles) ? body.candles : []).filter(row => Array.isArray(row) && row.length >= 5 && Number(row[0]) > 0 && row.slice(1, 5).every(value => Number.isFinite(Number(value))) && Number(row[2]) >= Number(row[3])).sort((a, b) => Number(a[0]) - Number(b[0]));
    if (!candles.length) return res.status(404).json({ error: `FYERS returned no chart candles for ${entered}.` });
    const data = { symbol: entered, resolution, candles, asOf: new Date().toISOString() };
    chartHistoryCache.set(cacheKey, { data, expiresAt: Date.now() + 60000 });
    if (chartHistoryCache.size > 100) chartHistoryCache.delete(chartHistoryCache.keys().next().value);
    res.set('Cache-Control', 'private, max-age=60');
    res.json(data);
  } catch (error) { next(error); }
});

export async function completeFyersLogin(req, res) {
  const clientOrigin = (process.env.CLIENT_ORIGIN || '').split(',')[0].trim() || 'http://localhost:5173';
  try {
    if (!configured()) throw new Error('FYERS backend environment is incomplete.');
    const authCode = String(req.query.auth_code || '');
    const state = String(req.query.state || '');
    if (!authCode || !state) throw new Error('FYERS login did not return the required authorization code.');
    const decoded = jwt.verify(state, process.env.JWT_SECRET);
    if (decoded.purpose !== 'fyers-oauth' || !decoded.sub) throw new Error('FYERS login state is invalid.');
    const appIdHash = crypto.createHash('sha256').update(`${process.env.FYERS_APP_ID}:${process.env.FYERS_APP_SECRET}`).digest('hex');
    const response = await fetch(`${fyersApiBase}/api/v3/validate-authcode`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grant_type: 'authorization_code', appIdHash, code: authCode })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.s !== 'ok' || !body.access_token) throw new Error(body.message || 'FYERS could not complete the login.');
    const sealed = sealToken(body.access_token);
    await FyersSession.findOneAndUpdate(
      { userId: decoded.sub },
      { $set: { ...sealed, expiresAt: tokenExpiry(), updatedAt: new Date() } },
      { upsert: true, new: true, runValidators: true }
    );
    return res.redirect(`${clientOrigin}/?fyers=connected`);
  } catch (error) {
    const message = encodeURIComponent(error.message || 'FYERS connection failed.');
    return res.redirect(`${clientOrigin}/?fyers_error=${message}`);
  }
}

export default router;
