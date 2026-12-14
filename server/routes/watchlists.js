import express from 'express';
import mongoose from 'mongoose';
import { randomUUID, randomBytes } from 'node:crypto';
import { SharedSnapshot } from '../models/share.js';
import { MarketDay } from '../models/marketDay.js';
import { StockLibrary, Watchlist, WatchlistItem, bookmarkColors, stockLabels, stockStatuses, tradingTypes } from '../models/watchlist.js';
import { getNearestFuturesLots } from './fyers.js';

const router = express.Router();
const isValidId = value => mongoose.isValidObjectId(value);
const isDate = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
};
const dayFor = value => new Date(`${value}T00:00:00.000Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
const userIdFor = req => req.user._id;

const todayInIndia = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
};
const ensureFutureEditable = watchlist => {
  if (watchlist.tradingDate <= todayInIndia()) {
    const error = new Error(watchlist.tradingDate === todayInIndia()
      ? 'Today is result-only. You can keep a stock Pending or finalize it as Win, Loss or No Trade.'
      : 'This date is locked. Past watchlists are read-only.');
    error.status = 423;
    error.statusCode = 423;
    throw error;
  }
};

const duplicateError = error => error?.code === 11000;
async function fillMissingFutureLots(fields, userQuantities = new Map()) {
  const symbols = fields.map(row => row.symbol);
  const liveLots = await getNearestFuturesLots(symbols);
  for (const row of fields) {
    const uploadedLot = Number(userQuantities.get(row.symbol));
    const liveLot = Number(liveLots.get(row.symbol)?.lotSize);
    if (Number.isInteger(uploadedLot) && uploadedLot > 0) row.quantity = uploadedLot;
    else if (Number.isInteger(liveLot) && liveLot > 0) row.quantity = liveLot;
  }
  return fields;
}
const asOptionalNumber = (value, label, min = 0) => {
  if (value === '' || value === null || value === undefined) return undefined;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min) throw new Error(`${label} must be a valid number of at least ${min}.`);
  return number;
};

function stockFields(body, { creating = false } = {}) {
  body = body || {};
  const fields = {};
  if (creating || Object.hasOwn(body, 'symbol')) {
    const symbol = String(body.symbol || '').trim().toUpperCase();
    if (!symbol || symbol.length > 30) throw new Error('Enter a stock symbol with at most 30 characters.');
    fields.symbol = symbol;
  }
  for (const key of ['stockName', 'strategy', 'reason', 'notes']) {
    if (creating || Object.hasOwn(body, key)) fields[key] = String(body[key] || '').trim();
  }
  if (creating || Object.hasOwn(body, 'marker')) {
    const marker = body.marker || '';
    if (!bookmarkColors.includes(marker)) throw new Error('Choose a valid bookmark colour.');
    fields.marker = marker;
  }
  if (creating || Object.hasOwn(body, 'labels')) {
    const labels = body.labels ?? [];
    if (!Array.isArray(labels) || labels.some(label => !stockLabels.includes(label))) throw new Error('Choose valid stock labels.');
    fields.labels = [...new Set(labels)];
  }
  for (const [key, label] of [['entry', 'Entry'], ['stopLoss', 'Stop loss'], ['target', 'Target'], ['quantity', 'Quantity']]) {
    if (creating || Object.hasOwn(body, key)) fields[key] = asOptionalNumber(body[key], label, key === 'quantity' ? 1 : 0);
  }
  if (creating || Object.hasOwn(body, 'investmentAmount')) fields.investmentAmount = asOptionalNumber(body.investmentAmount, 'Investment budget', 0.01);
  if (creating || Object.hasOwn(body, 'status')) {
    const status = body.status || 'Watching';
    if (!stockStatuses.includes(status)) throw new Error('Choose a valid stock status.');
    fields.status = status;
  }
  return fields;
}

async function previousQuantities(userId, tradingDate, symbols) {
  const uniqueSymbols = [...new Set((symbols || []).map(symbol => String(symbol || '').trim().toUpperCase()).filter(Boolean))];
  if (!uniqueSymbols.length) return new Map();
  const rows = await WatchlistItem.aggregate([
    { $match: { userId, symbol: { $in: uniqueSymbols }, $or: [{ actualQuantity: { $gt: 0 } }, { quantity: { $gt: 0 } }] } },
    { $lookup: { from: Watchlist.collection.name, localField: 'watchlistId', foreignField: '_id', as: 'watchlist' } },
    { $unwind: '$watchlist' },
    { $match: { 'watchlist.tradingDate': { $lt: tradingDate } } },
    { $sort: { 'watchlist.tradingDate': -1, updatedAt: -1, createdAt: -1 } },
    { $group: { _id: '$symbol', quantity: { $first: { $cond: [{ $gt: ['$actualQuantity', 0] }, '$actualQuantity', '$quantity'] } } } }
  ]);
  return new Map(rows.filter(row => Number.isInteger(Number(row.quantity)) && Number(row.quantity) > 0).map(row => [row._id, Number(row.quantity)]));
}

function watchlistFields(body, { creating = false } = {}) {
  body = body || {};
  const fields = {};
  if (creating || Object.hasOwn(body, 'name')) {
    fields.name = String(body.name || '').trim();
    if (!fields.name || fields.name.length > 100) throw new Error('Enter a watchlist name with at most 100 characters.');
  }
  if (creating || Object.hasOwn(body, 'tradingDate')) {
    if (!isDate(body.tradingDate)) throw new Error('Enter a valid trading date.');
    fields.tradingDate = body.tradingDate;
    fields.day = dayFor(body.tradingDate);
  }
  if (creating || Object.hasOwn(body, 'tradingType')) {
    fields.tradingType = body.tradingType || 'Intraday';
    if (!tradingTypes.includes(fields.tradingType)) throw new Error('Choose a valid trading type.');
  }
  if (creating || Object.hasOwn(body, 'description')) fields.description = String(body.description || '').trim();
  if (Object.hasOwn(body, 'status')) {
    if (!['Active', 'Completed', 'Archived'].includes(body.status)) throw new Error('Choose a valid watchlist status.');
    fields.status = body.status;
  }
  return fields;
}

function legacyStatus(value) {
  if (value === 'Executed') return 'Trade Taken';
  if (value === 'Take Trade') return 'Ready';
  if (value === 'Skipped' || value === 'Cancelled') return value;
  return 'Watching';
}

async function importLegacyWatchlists(userId) {
  const { UserData } = await import('../models/userData.js');
  const record = await UserData.findOne({ userId }).select('data.watchlists').lean();
  const legacyRows = record?.data?.watchlists;
  if (!Array.isArray(legacyRows) || legacyRows.length === 0) return;

  for (let index = 0; index < legacyRows.length; index += 1) {
    const legacy = legacyRows[index];
    const rawDate = typeof legacy?.date === 'string' && isDate(legacy.date)
      ? legacy.date
      : (isDate(String(legacy?.createdAt || '').slice(0, 10)) ? String(legacy.createdAt).slice(0, 10) : '');
    const symbol = String(legacy?.symbol || '').trim().toUpperCase();
    if (!rawDate || !symbol) continue;

    const tradingType = tradingTypes.includes(legacy.tradeType) ? legacy.tradeType : 'Intraday';
    const migrationKey = `legacy:${rawDate}:${tradingType}`;
    const workspace = await Watchlist.findOneAndUpdate(
      { userId, migrationKey },
      { $setOnInsert: { userId, migrationKey, name: `${tradingType} legacy watchlist`, tradingDate: rawDate, day: dayFor(rawDate), tradingType } },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    const legacySourceId = String(legacy.id || `${rawDate}:${tradingType}:${symbol}:${index}`);
    try {
      await WatchlistItem.findOneAndUpdate(
        { userId, legacySourceId },
        { $setOnInsert: {
          userId,
          watchlistId: workspace._id,
          legacySourceId,
          ...stockFields({
            symbol,
            stockName: legacy.stockName || '',
            marker: legacy.marker || '',
            labels: Array.isArray(legacy.labels) ? legacy.labels.filter(label => stockLabels.includes(label)) : [],
            entry: legacy.entry,
            stopLoss: legacy.stopLoss ?? legacy.sl,
            target: legacy.target,
            quantity: legacy.quantity,
            strategy: legacy.strategy,
            reason: legacy.reason,
            notes: legacy.notes,
            status: legacyStatus(legacy.status)
          }, { creating: true })
        } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    } catch (error) {
      if (!duplicateError(error)) throw error;
    }
  }
}

router.get('/watchlists', async (req, res, next) => {
  try {
    const userId = userIdFor(req);
    const today = todayInIndia();
    await importLegacyWatchlists(userId);
    const lists = await Watchlist.find({ userId }).sort({ tradingDate: -1, createdAt: -1 }).lean();
    const counts = await WatchlistItem.aggregate([
      { $match: { userId, watchlistId: { $in: lists.map(list => list._id) } } },
      { $group: {
        _id: '$watchlistId', count: { $sum: 1 }, symbols: { $addToSet: '$symbol' }, markers: { $addToSet: '$marker' },
        statuses: { $push: '$status' }, outcomes: { $push: '$outcome' },
        shareQuantities: { $push: { $ifNull: ['$actualQuantity', '$quantity'] } },
        results: { $push: { outcome: '$outcome', entry: '$actualEntry', exit: '$actualExit', quantity: '$actualQuantity', direction: '$actualDirection', charges: '$actualCharges' } }
      } }
    ]);
    const countById = new Map(counts.map(row => [String(row._id), row]));
    await Promise.all(lists.map(async list => {
      if (list.status === 'Archived') return;
      const outcomes = countById.get(String(list._id))?.outcomes || [];
      const allFinal = outcomes.length > 0 && outcomes.every(value => ['Win', 'Loss', 'No Trade'].includes(value));
      const shouldComplete = allFinal;
      const shouldReopen = list.status === 'Completed' && !allFinal;
      if (shouldComplete && list.status !== 'Completed') {
        await Watchlist.updateOne({ _id: list._id, userId }, { $set: { status: 'Completed' } });
        list.status = 'Completed';
      } else if (shouldReopen) {
        await Watchlist.updateOne({ _id: list._id, userId }, { $set: { status: 'Active' } });
        list.status = 'Active';
      }
    }));
    res.json({ watchlists: lists.map(list => {
      const summary = countById.get(String(list._id));
      const outcomes = summary?.outcomes || [];
      const results = summary?.results || [];
      const pnlResults = results.filter(item => ['Win', 'Loss'].includes(item.outcome) && Number(item.entry) > 0 && Number(item.exit) > 0 && Number(item.quantity) > 0);
      const netPnl = pnlResults.reduce((total, item) => total + (item.direction === 'Sell' ? Number(item.entry) - Number(item.exit) : Number(item.exit) - Number(item.entry)) * Number(item.quantity) - Math.max(0, Number(item.charges) || 0), 0);
      return {
        ...list, stockCount: summary?.count || 0, symbols: summary?.symbols || [], markers: summary?.markers || [], statuses: summary?.statuses || [],
        shareCount: (summary?.shareQuantities || []).reduce((total, quantity) => total + (Number(quantity) || 0), 0),
        resultSummary: {
          wins: outcomes.filter(value => value === 'Win').length,
          losses: outcomes.filter(value => value === 'Loss').length,
          noTrades: outcomes.filter(value => value === 'No Trade').length,
          traded: outcomes.filter(value => value === 'Traded').length,
          pending: outcomes.filter(value => !value || value === 'Pending').length,
          netPnl, pnlAvailable: pnlResults.length > 0
        }
      };
    }) });
  } catch (error) {
    next(error);
  }
});

router.post('/watchlists', async (req, res, next) => {
  try {
    const watchlist = await Watchlist.create({ userId: userIdFor(req), ...watchlistFields(req.body, { creating: true }) });
    res.status(201).json({ watchlist: { ...watchlist.toObject(), stockCount: 0, shareCount: 0, resultSummary: { wins: 0, losses: 0, noTrades: 0, pending: 0, netPnl: 0, pnlAvailable: false }, symbols: [], markers: [], statuses: [] } });
  } catch (error) {
    if (error instanceof Error && error.code !== 11000 && error.name !== 'ValidationError') return res.status(error.status || 400).json({ error: error.message });
    next(error);
  }
});

router.get('/watchlists/:watchlistId', async (req, res, next) => {
  try {
    if (!isValidId(req.params.watchlistId)) return res.status(400).json({ error: 'Invalid watchlist ID.' });
    const userId = userIdFor(req);
    const watchlist = await Watchlist.findOne({ _id: req.params.watchlistId, userId }).lean();
    if (!watchlist) return res.status(404).json({ error: 'Watchlist not found.' });
    const items = await WatchlistItem.find({ userId, watchlistId: watchlist._id }).sort({ createdAt: 1 }).lean();
    res.json({ watchlist, items });
  } catch (error) {
    next(error);
  }
});

router.put('/watchlists/:watchlistId', async (req, res, next) => {
  try {
    if (!isValidId(req.params.watchlistId)) return res.status(400).json({ error: 'Invalid watchlist ID.' });
    const existing = await Watchlist.findOne({ _id: req.params.watchlistId, userId: userIdFor(req) });
    if (!existing) return res.status(404).json({ error: 'Watchlist not found.' });
    ensureFutureEditable(existing);
    const watchlist = await Watchlist.findOneAndUpdate(
      { _id: req.params.watchlistId, userId: userIdFor(req) },
      { $set: watchlistFields(req.body) },
      { new: true, runValidators: true }
    );
    if (!watchlist) return res.status(404).json({ error: 'Watchlist not found.' });
    res.json({ watchlist });
  } catch (error) {
    if (error instanceof Error && error.name !== 'ValidationError') return res.status(error.status || 400).json({ error: error.message });
    next(error);
  }
});

router.delete('/watchlists/:watchlistId', async (req, res, next) => {
  try {
    if (!isValidId(req.params.watchlistId)) return res.status(400).json({ error: 'Invalid watchlist ID.' });
    const userId = userIdFor(req);
    const existing = await Watchlist.findOne({ _id: req.params.watchlistId, userId });
    if (!existing) return res.status(404).json({ error: 'Watchlist not found.' });
    if (existing.tradingDate < todayInIndia()) {
      if (req.body?.confirmationPhrase !== 'KON-BANEGA-ROAD-PATI') {
        return res.status(400).json({ error: 'Type KON-BANEGA-ROAD-PATI exactly in uppercase to delete this past session.' });
      }
    } else {
      ensureFutureEditable(existing);
    }
    const watchlist = await Watchlist.findOneAndDelete({ _id: req.params.watchlistId, userId });
    await WatchlistItem.deleteMany({ userId, watchlistId: watchlist._id });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.post('/watchlists/:watchlistId/items', async (req, res, next) => {
  try {
    if (!isValidId(req.params.watchlistId)) return res.status(400).json({ error: 'Invalid watchlist ID.' });
    const userId = userIdFor(req);
    const watchlist = await Watchlist.findOne({ _id: req.params.watchlistId, userId }).select('_id tradingDate status');
    if (!watchlist) return res.status(404).json({ error: 'Watchlist not found.' });
    ensureFutureEditable(watchlist);
    const fields = stockFields(req.body, { creating: true });
    await fillMissingFutureLots([fields], new Map([[fields.symbol, fields.quantity]]));
    if (!fields.quantity) {
      const remembered = await previousQuantities(userId, watchlist.tradingDate, [fields.symbol]);
      if (remembered.has(fields.symbol)) fields.quantity = remembered.get(fields.symbol);
    }
    const item = await WatchlistItem.create({
      userId,
      watchlistId: watchlist._id,
      ...fields
    });
    res.status(201).json({ item });
  } catch (error) {
    if (duplicateError(error)) return res.status(409).json({ error: 'That stock is already in this watchlist.' });
    if (error instanceof Error && error.name !== 'ValidationError') return res.status(error.status || 400).json({ error: error.message });
    next(error);
  }
});

router.post('/watchlists/:watchlistId/items/bulk', async (req, res, next) => {
  try {
    if (!isValidId(req.params.watchlistId)) return res.status(400).json({ error: 'Invalid watchlist ID.' });
    const userId = userIdFor(req);
    const watchlist = await Watchlist.findOne({ _id: req.params.watchlistId, userId }).select('_id tradingDate');
    if (!watchlist) return res.status(404).json({ error: 'Watchlist not found.' });
    ensureFutureEditable(watchlist);
    if (!Array.isArray(req.body.items) || req.body.items.length > 500) return res.status(400).json({ error: 'Provide up to 500 stock-library entries.' });
    const normalized = req.body.items.map(item => stockFields({ symbol: item.symbol, stockName: item.stockName, quantity: item.quantity }, { creating: true }));
    await fillMissingFutureLots(normalized, new Map(req.body.items.map(item => [String(item.symbol || '').trim().toUpperCase(), item.quantity])));
    const rememberedQuantities = await previousQuantities(userId, watchlist.tradingDate, normalized.map(item => item.symbol));
    const operations = normalized.map(fields => ({
      updateOne: {
        filter: { userId, watchlistId: watchlist._id, symbol: fields.symbol },
        update: { $setOnInsert: { userId, watchlistId: watchlist._id, marker: '', labels: [], status: 'Watching', ...(rememberedQuantities.has(fields.symbol) && !fields.quantity ? { quantity: rememberedQuantities.get(fields.symbol) } : {}), ...fields } },
        upsert: true
      }
    }));
    const result = operations.length ? await WatchlistItem.bulkWrite(operations, { ordered: false }) : { upsertedCount: 0 };
    res.json({ addedCount: result.upsertedCount || 0, existingCount: normalized.length - (result.upsertedCount || 0) });
  } catch (error) {
    if (error instanceof Error && error.name !== 'ValidationError' && !duplicateError(error)) return res.status(error.status || 400).json({ error: error.message });
    next(error);
  }
});

router.put('/watchlists/:watchlistId/items/:itemId', async (req, res, next) => {
  try {
    if (!isValidId(req.params.watchlistId) || !isValidId(req.params.itemId)) return res.status(400).json({ error: 'Invalid stock or watchlist ID.' });
    const userId = userIdFor(req);
    const watchlist = await Watchlist.findOne({ _id: req.params.watchlistId, userId }).select('_id tradingDate');
    if (!watchlist) return res.status(404).json({ error: 'Watchlist not found.' });
    ensureFutureEditable(watchlist);
    const fields = stockFields(req.body);
    const unset = {};
    for (const key of ['entry', 'stopLoss', 'target', 'quantity', 'investmentAmount']) {
      if (Object.hasOwn(req.body || {}, key) && (req.body[key] === '' || req.body[key] === null || req.body[key] === undefined)) unset[key] = 1;
    }
    const item = await WatchlistItem.findOneAndUpdate(
      { _id: req.params.itemId, watchlistId: watchlist._id, userId },
      { $set: fields, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
      { new: true, runValidators: true }
    );
    if (!item) return res.status(404).json({ error: 'Stock not found in this watchlist.' });
    res.json({ item });
  } catch (error) {
    if (duplicateError(error)) return res.status(409).json({ error: 'That stock is already in this watchlist.' });
    if (error instanceof Error && error.name !== 'ValidationError') return res.status(error.status || 400).json({ error: error.message });
    next(error);
  }
});

router.delete('/watchlists/:watchlistId/items/:itemId', async (req, res, next) => {
  try {
    if (!isValidId(req.params.watchlistId) || !isValidId(req.params.itemId)) return res.status(400).json({ error: 'Invalid stock or watchlist ID.' });
    const watchlist = await Watchlist.findOne({ _id: req.params.watchlistId, userId: userIdFor(req) }).select('_id tradingDate');
    if (!watchlist) return res.status(404).json({ error: 'Watchlist not found.' });
    ensureFutureEditable(watchlist);
    const result = await WatchlistItem.deleteOne({
      _id: req.params.itemId,
      watchlistId: req.params.watchlistId,
      userId: userIdFor(req)
    });
    if (!result.deletedCount) return res.status(404).json({ error: 'Stock not found in this watchlist.' });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.put('/watchlists/:watchlistId/items/:itemId/outcome', async (req, res, next) => {
  try {
    if (!isValidId(req.params.watchlistId) || !isValidId(req.params.itemId)) {
      return res.status(400).json({ error: 'Invalid stock or watchlist ID.' });
    }
    const userId = userIdFor(req);
    const watchlist = await Watchlist.findOne({ _id: req.params.watchlistId, userId }).select('_id tradingDate status');
    if (!watchlist) return res.status(404).json({ error: 'Watchlist not found.' });
    const requestedOutcome = String(req.body.outcome || '');
    const outcome = requestedOutcome === 'Traded' ? 'Pending' : requestedOutcome;
    if (!['Pending', 'Win', 'Loss', 'No Trade'].includes(outcome)) {
      return res.status(400).json({ error: 'Choose Pending, Win, Loss or No Trade.' });
    }
    const existingItem = await WatchlistItem.findOne({ _id: req.params.itemId, watchlistId: watchlist._id, userId });
    if (!existingItem) return res.status(404).json({ error: 'Stock not found in this watchlist.' });
    if (watchlist.tradingDate < todayInIndia() && ['Win', 'Loss', 'No Trade'].includes(existingItem.outcome)) {
      return res.status(423).json({ error: 'This finalized result is locked because its trading day has passed. Pending stocks remain editable.' });
    }
    if (Array.isArray(existingItem.actualExitFills) && existingItem.actualExitFills.length && outcome === 'No Trade') {
      return res.status(409).json({ error: 'This stock already has recorded exits. Keep it Pending or close the remaining shares as Win or Loss.' });
    }
    const update = { $set: { outcome, outcomeUpdatedAt: new Date() } };
    const hasPendingTradeDetails = outcome === 'Pending' && Object.hasOwn(req.body, 'actualEntry');
    if (outcome === 'Win' || outcome === 'Loss' || hasPendingTradeDetails) {
      const actualEntry = Number(req.body.actualEntry);
      const actualExit = Number(req.body.actualExit);
      const actualQuantity = Number(req.body.actualQuantity);
      const actualCharges = req.body.actualCharges === '' || req.body.actualCharges === undefined
        ? 0
        : Number(req.body.actualCharges);
      const actualDirection = String(req.body.actualDirection || '');
      if (!Number.isFinite(actualEntry) || actualEntry <= 0
        || (outcome !== 'Pending' && (!Number.isFinite(actualExit) || actualExit <= 0))
        || !Number.isInteger(actualQuantity) || actualQuantity < 1
        || !Number.isFinite(actualCharges) || actualCharges < 0
        || !['Buy', 'Sell'].includes(actualDirection)) {
        return res.status(400).json({ error: 'Enter a valid entry price, whole share quantity, charges, and Buy/Sell direction. Closed trades also need a valid exit price.' });
      }
      let fills = existingItem.outcome !== 'No Trade' && Array.isArray(existingItem.actualExitFills)
        ? existingItem.actualExitFills.map(fill => ({ quantity: Number(fill.quantity), price: Number(fill.price), date: fill.date }))
        : [];
      let exitedQuantity = fills.reduce((sum, fill) => sum + fill.quantity, 0);
      if (exitedQuantity > actualQuantity) return res.status(400).json({ error: 'Total shares cannot be lower than the shares already exited.' });
      const partial = req.body.actualExitFill;
      if (partial && typeof partial === 'object') {
        const fill = { quantity: Number(partial.quantity), price: Number(partial.price), date: String(partial.date || watchlist.tradingDate) };
        if (!Number.isInteger(fill.quantity) || fill.quantity < 1 || fill.quantity > actualQuantity - exitedQuantity
          || !(fill.price > 0) || !Number.isFinite(fill.price) || !isDate(fill.date)) {
          return res.status(400).json({ error: `Enter a valid partial exit within the ${Math.max(0, actualQuantity - exitedQuantity)} remaining shares.` });
        }
        fills.push(fill);
        exitedQuantity += fill.quantity;
      }
      if (outcome !== 'Pending') {
        if (exitedQuantity > actualQuantity) return res.status(400).json({ error: 'Saved exit fills exceed the total share quantity.' });
        const remaining = actualQuantity - exitedQuantity;
        if (remaining > 0) {
          fills.push({ quantity: remaining, price: actualExit, date: watchlist.tradingDate });
          exitedQuantity += remaining;
        }
      }
      const averageExit = exitedQuantity
        ? fills.reduce((sum, fill) => sum + fill.quantity * fill.price, 0) / exitedQuantity
        : null;
      const gross = fills.reduce((sum, fill) => sum + (actualDirection === 'Sell' ? actualEntry - fill.price : fill.price - actualEntry) * fill.quantity, 0);
      const actualNetPnl = gross - actualCharges;
      const remaining = Math.max(0, actualQuantity - exitedQuantity);
      if (outcome !== 'Pending' && actualNetPnl !== 0) update.$set.outcome = actualNetPnl > 0 ? 'Win' : 'Loss';
      else if (outcome === 'Pending' && actualQuantity > 0 && remaining === 0 && actualNetPnl !== 0) update.$set.outcome = actualNetPnl > 0 ? 'Win' : 'Loss';
      update.$set = {
        ...update.$set,
        actualEntry,
        actualExit: averageExit,
        actualAverageExitPrice: averageExit,
        actualRemainingQuantity: remaining,
        actualExitFills: fills,
        actualQuantity,
        actualDirection,
        actualCharges
      };
      update.$unset = { actualEntryTime: 1, actualExitTime: 1 };
    } else {
      update.$unset = {
        actualEntry: 1,
        actualExit: 1,
        actualAverageExitPrice: 1,
        actualRemainingQuantity: 1,
        actualExitFills: 1,
        actualQuantity: 1,
        actualDirection: 1,
        actualCharges: 1,
        actualEntryTime: 1,
        actualExitTime: 1
      };
    }
    const item = await WatchlistItem.findOneAndUpdate(
      { _id: req.params.itemId, watchlistId: watchlist._id, userId },
      update,
      { new: true, runValidators: true }
    );
    if (!item) return res.status(404).json({ error: 'Stock not found in this watchlist.' });
    const [stockCount, pendingCount] = await Promise.all([
      WatchlistItem.countDocuments({ userId, watchlistId: watchlist._id }),
      WatchlistItem.countDocuments({ userId, watchlistId: watchlist._id, outcome: { $nin: ['Win', 'Loss', 'No Trade'] } })
    ]);
    let watchlistStatus;
    if (watchlist.status !== 'Archived' && stockCount > 0 && pendingCount === 0) watchlistStatus = 'Completed';
    else if (watchlist.status === 'Completed' && watchlist.tradingDate >= todayInIndia() && pendingCount > 0) watchlistStatus = 'Active';
    if (watchlistStatus && watchlistStatus !== watchlist.status) {
      await Watchlist.updateOne({ _id: watchlist._id, userId }, { $set: { status: watchlistStatus } });
    }
    res.json({ item, watchlistStatus: watchlistStatus || watchlist.status });
  } catch (error) {
    next(error);
  }
});

router.get('/stock-library', async (req, res, next) => {
  try {
    const stocks = await StockLibrary.find({ userId: userIdFor(req) }).sort({ symbol: 1 }).lean();
    res.json({ stocks });
  } catch (error) {
    next(error);
  }
});

router.post('/stock-library', async (req, res, next) => {
  try {
    const userId = userIdFor(req);
    const rows = Array.isArray(req.body.stocks) ? req.body.stocks : [req.body];
    if (rows.length > 500) return res.status(400).json({ error: 'Add up to 500 library stocks at a time.' });
    const normalized = rows.map(row => stockFields({ symbol: row.symbol, stockName: row.stockName }, { creating: true }));
    for (const stock of normalized) {
      await StockLibrary.updateOne(
        { userId, symbol: stock.symbol },
        { $set: { stockName: stock.stockName }, $setOnInsert: { userId, symbol: stock.symbol } },
        { upsert: true, runValidators: true }
      );
    }
    const stocks = await StockLibrary.find({ userId }).sort({ symbol: 1 }).lean();
    res.status(201).json({ stocks });
  } catch (error) {
    if (error instanceof Error && error.name !== 'ValidationError') return res.status(error.status || 400).json({ error: error.message });
    next(error);
  }
});

router.delete('/stock-library/:stockId', async (req, res, next) => {
  try {
    if (!isValidId(req.params.stockId)) return res.status(400).json({ error: 'Invalid library stock ID.' });
    const result = await StockLibrary.deleteOne({ _id: req.params.stockId, userId: userIdFor(req) });
    if (!result.deletedCount) return res.status(404).json({ error: 'Library stock not found.' });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
});



// User-specific market holiday overrides. Weekends are always treated as non-trading days.
router.get('/market-days', async (req, res, next) => {
  try { res.json({ days: await MarketDay.find({ userId: userIdFor(req) }).sort({ date: 1 }).lean() }); }
  catch (error) { next(error); }
});
router.put('/market-days/:date', async (req, res, next) => {
  try {
    const date = req.params.date;
    if (!isDate(date)) return res.status(400).json({ error: 'Enter a valid date.' });
    const isHoliday = req.body?.isHoliday !== false;
    if (!isHoliday) {
      await MarketDay.deleteOne({ userId: userIdFor(req), date });
      return res.json({ ok: true, removed: true });
    }
    const day = await MarketDay.findOneAndUpdate(
      { userId: userIdFor(req), date },
      { $set: { isHoliday: true, note: String(req.body?.note || '').slice(0, 200) } },
      { upsert: true, new: true, runValidators: true }
    );
    res.json({ day });
  } catch (error) { next(error); }
});

// Create an immutable, read-only snapshot share. Creating a share requires an authenticated account.
router.post('/shares', async (req, res, next) => {
  try {
    const userId = userIdFor(req);
    const { scope = 'watchlist', watchlistId, startDate, endDate } = req.body || {};
    let from = startDate, to = endDate, title = 'RECORD shared history';
    if (scope === 'watchlist') {
      if (!isValidId(watchlistId)) return res.status(400).json({ error: 'Choose a valid watchlist.' });
      const list = await Watchlist.findOne({ _id: watchlistId, userId }).lean();
      if (!list) return res.status(404).json({ error: 'Watchlist not found.' });
      from = to = list.tradingDate;
      title = list.name;
    } else {
      if (!['day', 'week', 'month'].includes(scope) || !isDate(from) || !isDate(to) || from > to) return res.status(400).json({ error: 'Choose a valid day, week or month range.' });
      const span = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000;
      if (span > 31) return res.status(400).json({ error: 'A share can cover at most 32 days.' });
      title = scope === 'day' ? `Trading day · ${from}` : scope === 'week' ? `Trading week · ${from} to ${to}` : `Trading month · ${from.slice(0, 7)}`;
    }
    const lists = await Watchlist.find({ userId, tradingDate: { $gte: from, $lte: to } }).sort({ tradingDate: 1 }).lean();
    const ids = lists.map(list => list._id);
    const items = await WatchlistItem.find({ userId, watchlistId: { $in: ids } }).sort({ createdAt: 1 }).lean();
    const listMap = new Map(lists.map(list => [String(list._id), list]));
    const snapshot = items.map(item => {
      const list = listMap.get(String(item.watchlistId));
      return { symbol: item.symbol, stockName: item.stockName, date: list?.tradingDate, day: list?.day, tradingType: list?.tradingType, entry: item.entry ?? '', stopLoss: item.stopLoss ?? '', target: item.target ?? '', quantity: item.quantity ?? '', investmentAmount: item.investmentAmount ?? '', strategy: item.strategy || '', marker: item.marker || '', labels: item.labels || [], outcome: item.outcome || 'Pending', summary: `${item.outcome || 'Pending'} · ${list?.tradingType || ''} · ${list?.name || ''}` };
    });
    const token = randomBytes(32).toString('hex');
    await SharedSnapshot.create({ userId, token, title, scope, startDate: from, endDate: to, snapshot, expiresAt: null });
    res.status(201).json({ url: `${req.protocol}://${req.get('host')}/api/shared/${token}`, token, count: snapshot.length });
  } catch (error) { next(error); }
});

// Import CSV rows or PDF text into a future watchlist. Existing symbols are skipped, never overwritten.
function parseCsvRows(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => line.trim());
  if (!lines.length) return [];
  const split = line => { const out=[]; let cell='', quoted=false; for(let i=0;i<line.length;i++){const ch=line[i]; if(ch==='"' && line[i+1]==='"' && quoted){cell+='"';i++;} else if(ch==='"'){quoted=!quoted;} else if(ch===',' && !quoted){out.push(cell.trim());cell='';} else cell+=ch;} out.push(cell.trim()); return out; };
  const first = split(lines[0]).map(value => value.toLowerCase());
  const hasHeader = first.some(value => ['symbol','stock','ticker','stock name','stock symbol','ticker symbol','tradingsymbol','scrip','name'].includes(value));
  const headers = hasHeader ? first : ['symbol','stockname'];
  return lines.slice(hasHeader ? 1 : 0).map(line => { const cols=split(line); const row={}; headers.forEach((key,index)=>row[key]=cols[index]||''); return { symbol: row.symbol || row['stock symbol'] || row['ticker symbol'] || row.tradingsymbol || row.scrip || row.ticker || row.stock || row['stock name'] || row.name || cols[0], stockName: row.stockname || row['stock name'] || row.name || cols[1] || '' }; }).filter(row => String(row.symbol||'').trim());
}
router.post('/watchlists/:watchlistId/import', async (req, res, next) => {
  try {
    if (!isValidId(req.params.watchlistId)) return res.status(400).json({ error: 'Invalid watchlist ID.' });
    const userId = userIdFor(req);
    const watchlist = await Watchlist.findOne({ _id: req.params.watchlistId, userId }).select('_id tradingDate');
    if (!watchlist) return res.status(404).json({ error: 'Watchlist not found.' });
    ensureFutureEditable(watchlist);
    let rows = [];
    if (req.body?.format === 'pdf') {
      const base64 = String(req.body?.base64 || '');
      if (!base64 || base64.length > 12_000_000) return res.status(400).json({ error: 'PDF is empty or too large (maximum about 9 MB).'});
      const pdfParse = (await import('pdf-parse')).default;
      const parsed = await pdfParse(Buffer.from(base64, 'base64'));
      rows = String(parsed.text || '').split(/\r?\n/).map(line => {
        const match = line.trim().match(/^([A-Z][A-Z0-9&._-]{1,19})(?:\s+(.+))?$/i);
        return match ? { symbol: match[1], stockName: (match[2] || '').trim() } : null;
      }).filter(Boolean);
    } else {
      rows = parseCsvRows(req.body?.text || '');
    }
    if (!rows.length) return res.status(400).json({ error: 'No stock symbols found. Use a CSV with a Symbol column, or a text-based PDF with one stock symbol per line.' });
    if (rows.length > 500) return res.status(400).json({ error: 'Import up to 500 stocks at a time.' });
    const normalized = rows.map(row => stockFields({ symbol: row.symbol, stockName: row.stockName || '', quantity: row.quantity }, { creating: true }));
    await fillMissingFutureLots(normalized, new Map(rows.map(row => [String(row.symbol || '').trim().toUpperCase(), row.quantity])));
    const operations = normalized.map(fields => ({ updateOne: { filter: { userId, watchlistId: watchlist._id, symbol: fields.symbol }, update: { $setOnInsert: { userId, watchlistId: watchlist._id, marker: '', labels: [], status: 'Watching', ...fields } }, upsert: true } }));
    const result = await WatchlistItem.bulkWrite(operations, { ordered: false });
    res.json({ imported: result.upsertedCount || 0, skipped: normalized.length - (result.upsertedCount || 0) });
  } catch (error) {
    if (error instanceof Error && error.name !== 'ValidationError') return res.status(error.status || 400).json({ error: error.message });
    next(error);
  }
});

router.get('/watchlist-backup', async (req, res, next) => {
  try {
    const userId = userIdFor(req);
    await importLegacyWatchlists(userId);
    const watchlists = await Watchlist.find({ userId }).sort({ tradingDate: -1, createdAt: -1 }).lean();
    const withItems = await Promise.all(watchlists.map(async watchlist => ({
      ...watchlist,
      items: await WatchlistItem.find({ userId, watchlistId: watchlist._id }).sort({ createdAt: 1 }).lean()
    })));
    const stocks = await StockLibrary.find({ userId }).sort({ symbol: 1 }).lean();
    res.json({ watchlists: withItems, stocks });
  } catch (error) {
    next(error);
  }
});

router.post('/watchlist-backup/restore', async (req, res, next) => {
  try {
    const userId = userIdFor(req);
    const watchlists = Array.isArray(req.body.watchlists) ? req.body.watchlists : [];
    const stocks = Array.isArray(req.body.stocks) ? req.body.stocks : [];
    if (watchlists.length > 500 || stocks.length > 500) return res.status(400).json({ error: 'A backup may include up to 500 watchlists and 500 library stocks.' });
    let restoredWatchlists = 0;
    let restoredItems = 0;

    for (const source of watchlists) {
      const fields = watchlistFields(source, { creating: true });
      const backupId = /^[\w-]{8,80}$/.test(String(source.backupId || '')) ? source.backupId : randomUUID();
      const expectedMigrationKey = `legacy:${fields.tradingDate}:${fields.tradingType}`;
      const migrationKey = source.migrationKey === expectedMigrationKey ? expectedMigrationKey : undefined;
      const watchlist = await Watchlist.findOneAndUpdate(
        { userId, backupId },
        { $setOnInsert: { userId, backupId, ...fields, ...(migrationKey ? { migrationKey } : {}) } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
      restoredWatchlists += 1;
      const sourceItems = Array.isArray(source.items) ? source.items : [];
      if (sourceItems.length > 5000) return res.status(400).json({ error: 'A watchlist backup may include up to 5000 stocks.' });
      for (const sourceItem of sourceItems) {
        const itemFields = stockFields(sourceItem, { creating: true });
        const outcome = ['Win', 'Loss', 'No Trade'].includes(sourceItem.outcome)
          ? sourceItem.outcome
          : 'Pending';
        const outcomeFields = { outcome };
        if (outcome === 'Win' || outcome === 'Loss') {
          const actualEntry = Number(sourceItem.actualEntry);
          const actualExit = Number(sourceItem.actualExit);
          const actualQuantity = Number(sourceItem.actualQuantity);
          const actualCharges = sourceItem.actualCharges === '' || sourceItem.actualCharges === undefined
            ? 0
            : Number(sourceItem.actualCharges);
          const actualDirection = String(sourceItem.actualDirection || '');
          if (!Number.isFinite(actualEntry) || actualEntry <= 0
            || !Number.isFinite(actualExit) || actualExit <= 0
            || !Number.isInteger(actualQuantity) || actualQuantity < 1
            || !Number.isFinite(actualCharges) || actualCharges < 0
            || !['Buy', 'Sell'].includes(actualDirection)) {
            return res.status(400).json({ error: 'A backup includes invalid actual trade details.' });
          }
          const actualNetPnl = (actualDirection === 'Sell' ? actualEntry - actualExit : actualExit - actualEntry)
            * actualQuantity - actualCharges;
          Object.assign(outcomeFields, {
            outcome: actualNetPnl > 0 ? 'Win' : actualNetPnl < 0 ? 'Loss' : outcome,
            actualEntry,
            actualExit,
            actualQuantity,
            actualDirection,
            actualCharges,
            ...(sourceItem.actualEntryTime ? { actualEntryTime: sourceItem.actualEntryTime } : {}),
            ...(sourceItem.actualExitTime ? { actualExitTime: sourceItem.actualExitTime } : {})
          });
        }
        const itemBackupId = /^[\w-]{8,80}$/.test(String(sourceItem.backupId || '')) ? sourceItem.backupId : randomUUID();
        try {
          const result = await WatchlistItem.findOneAndUpdate(
            { userId, backupId: itemBackupId },
            { $setOnInsert: {
              userId,
              watchlistId: watchlist._id,
              backupId: itemBackupId,
              ...(typeof sourceItem.legacySourceId === 'string' ? { legacySourceId: sourceItem.legacySourceId } : {}),
              ...itemFields,
              ...outcomeFields
            } },
            { upsert: true, new: true, setDefaultsOnInsert: true }
          );
          if (result.watchlistId.equals(watchlist._id)) restoredItems += 1;
        } catch (error) {
          if (!duplicateError(error)) throw error;
        }
      }
    }

    for (const source of stocks) {
      const fields = stockFields({ symbol: source.symbol, stockName: source.stockName }, { creating: true });
      await StockLibrary.updateOne(
        { userId, symbol: fields.symbol },
        { $set: { stockName: fields.stockName }, $setOnInsert: { userId, symbol: fields.symbol } },
        { upsert: true, runValidators: true }
      );
    }
    res.json({ ok: true, restoredWatchlists, restoredItems, restoredLibraryStocks: stocks.length });
  } catch (error) {
    if (duplicateError(error)) return res.status(409).json({ error: 'A backup entry conflicts with an existing stock.' });
    if (error instanceof Error && error.name !== 'ValidationError') return res.status(error.status || 400).json({ error: error.message });
    next(error);
  }
});

export default router;
