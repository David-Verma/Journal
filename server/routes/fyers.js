import express from 'express';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { FyersSession } from '../models/fyersSession.js';

const router = express.Router();
const fyersApiBase = 'https://api-t1.fyers.in';
const fyersFoMasterUrl = 'https://public.fyers.in/sym_details/NSE_FO_sym_master.json';
let futuresMasterCache = { expiresAt: 0, contracts: new Map() };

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

async function nearestFuturesContracts(symbols) {
  if (futuresMasterCache.expiresAt > Date.now()) return futuresMasterCache.contracts;
  try {
    const response = await fetch(fyersFoMasterUrl, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`FYERS symbol master returned ${response.status}`);
    const master = await response.json();
    const now = Date.now();
    const contracts = new Map();
    for (const [ticker, details] of Object.entries(master || {})) {
      const symbol = String(details?.symTicker || ticker).toUpperCase();
      if (!symbol.startsWith('NSE:') || !symbol.endsWith('FUT') || Number(details?.tradeStatus ?? 1) !== 1) continue;
      const expiry = expiryMilliseconds(details?.expiryDate);
      // FYERS expiry timestamps can point to midnight at the start of expiry day;
      // keep that contract available for the full NSE trading session.
      if (!expiry || istDateKey(expiry) < istDateKey(now)) continue;
      const underlying = normalizedUnderlying(details?.underSym || details?.exSymName);
      if (!underlying) continue;
      const current = contracts.get(underlying);
      const lotSize = Number(details?.minLotSize);
      if (!current || expiry < current.expiry) contracts.set(underlying, {
        symbol,
        expiry,
        lotSize: Number.isInteger(lotSize) && lotSize > 0 ? lotSize : null,
        underlyingSymbol: String(details?.underSym || details?.exSymName || '').replace(/^NSE:/i, '').replace(/-EQ$/i, '').trim().toUpperCase()
      });
    }
    futuresMasterCache = { expiresAt: now + 6 * 60 * 60 * 1000, contracts };
  } catch (error) {
    // A missing/stale public symbol master must not interrupt equity quote fallback.
    futuresMasterCache = { expiresAt: Date.now() + 60 * 1000, contracts: new Map() };
  }
  return futuresMasterCache.contracts;
}

async function quotePairs(symbols) {
  const contracts = await nearestFuturesContracts(symbols);
  return symbols.map(symbol => {
    const underlying = normalizedUnderlying(symbol === 'SOLARIND' ? 'SOLARINDS' : symbol);
    const future = contracts.get(underlying);
    return {
      symbol,
      primary: future?.symbol || fyersSymbol(symbol),
      fallback: future ? fyersSymbol(symbol) : null,
      expiry: future?.expiry || null
    };
  }).filter(pair => pair.primary);
}

async function fetchFyersQuotes(symbols, accessToken) {
  if (!symbols.length) return new Map();
  const url = new URL(`${fyersApiBase}/data/quotes`);
  url.searchParams.set('symbols', symbols.join(','));
  const response = await fetch(url, { headers: { Authorization: `${process.env.FYERS_APP_ID}:${accessToken}` } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.s === 'error') {
    const error = new Error(body.message || 'FYERS could not return live quotes.');
    error.status = response.status === 401 ? 401 : 502;
    throw error;
  }
  return new Map((body.d || []).filter(item => item.s === 'ok').map(item => [String(item.n || item.v?.symbol || '').toUpperCase(), item.v]));
}

function formatQuote(pair, item, instrumentType = 'Equity') {
  return {
    symbol: pair.symbol,
    price: Number(item.lp),
    change: Number(item.ch || 0),
    changePercent: Number(item.chp || 0),
    timestamp: Number(item.tt || 0),
    instrumentType,
    contractSymbol: instrumentType === 'Futures' ? pair.primary : undefined,
    expiry: instrumentType === 'Futures' ? pair.expiry : undefined
  };
}

async function sessionFor(userId) {
  const session = await FyersSession.findOne({ userId });
  if (!session || session.expiresAt <= new Date()) return null;
  return { session, accessToken: openToken(session) };
}

router.get('/status', async (req, res, next) => {
  try {
    const session = await FyersSession.findOne({ userId: req.user._id }).select('expiresAt');
    res.json({
      configured: configured(),
      connected: Boolean(session && session.expiresAt > new Date()),
      expiresAt: session?.expiresAt || null
    });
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

router.get('/quotes', async (req, res, next) => {
  try {
    if (!configured()) return res.status(503).json({ error: 'FYERS is not configured on the server.' });
    const requested = String(req.query.symbols || '').split(',').map(value => value.trim().toUpperCase()).filter(Boolean);
    const symbols = [...new Set(requested)].slice(0, 50);
    if (!symbols.length) return res.json({ quotes: {} });
    const pairs = await quotePairs(symbols);
    const credentials = await sessionFor(req.user._id);
    if (!credentials) return res.status(401).json({ error: 'Connect FYERS to load live prices.' });
    const responses = await fetchFyersQuotes(pairs.map(pair => pair.primary), credentials.accessToken);
    const missingFallbacks = pairs.filter(pair => pair.fallback && !responses.has(pair.primary));
    if (missingFallbacks.length) {
      const fallbackQuotes = await fetchFyersQuotes([...new Set(missingFallbacks.map(pair => pair.fallback))], credentials.accessToken);
      for (const [symbol, quote] of fallbackQuotes) responses.set(symbol, quote);
    }
    const quotes = {};
    for (const pair of pairs) {
      const item = responses.get(pair.primary);
      if (item && Number.isFinite(Number(item.lp))) quotes[pair.symbol] = formatQuote(pair, item, pair.fallback ? 'Futures' : 'Equity');
      else if (pair.fallback) {
        const equity = responses.get(pair.fallback);
        if (equity && Number.isFinite(Number(equity.lp))) quotes[pair.symbol] = formatQuote(pair, equity, 'Equity');
      }
    }
    res.json({ quotes });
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
