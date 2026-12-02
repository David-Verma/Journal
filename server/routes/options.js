import express from 'express';
import mongoose from 'mongoose';
import { OptionEntry } from '../models/optionEntry.js';
import { Watchlist, WatchlistItem } from '../models/watchlist.js';

const router = express.Router();
const userIdFor = req => req.user._id;
const validDate = value => {
  if (!value) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
};
const optionalNumber = (value, name) => {
  if (value === '' || value === null || value === undefined) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error(`${name} must be zero or greater.`);
  return number;
};
function optionFields(body = {}) {
  const symbol = String(body.symbol || '').trim().toUpperCase();
  const stockName = String(body.stockName || '').trim().slice(0, 120);
  const contractSymbol = String(body.contractSymbol || '').trim().toUpperCase().slice(0, 60);
  const entryGreeks = body.entryGreeks && typeof body.entryGreeks === 'object' ? Object.fromEntries(['delta','gamma','theta','vega','iv'].map(key => [key, body.entryGreeks[key] !== null && body.entryGreeks[key] !== undefined && body.entryGreeks[key] !== '' && Number.isFinite(Number(body.entryGreeks[key])) ? Number(body.entryGreeks[key]) : null])) : null;
  const date = String(body.date || '');
  const entryTime = String(body.entryTime || '');
  const targetHitDate = String(body.targetHitDate || '');
  const targetHitTime = String(body.targetHitTime || '');
  const stopLossHitDate = String(body.stopLossHitDate || '');
  const stopLossHitTime = String(body.stopLossHitTime || '');
  const exitDate = String(body.exitDate || '');
  const exitTime = String(body.exitTime || '');
  const expiry = String(body.expiry || '');
  const expiryTimestamp = String(body.expiryTimestamp || '').slice(0, 20);
  const action = String(body.action || '');
  const optionType = String(body.optionType || '');
  const strike = Number(body.strike);
  const entry = Number(body.entry);
  const lots = Number(body.lots);
  const lotSize = Number(body.lotSize);
  const quantity = lots * lotSize;
  const result = String(body.result || 'Pending');
  let exit = optionalNumber(body.exit, 'Exit price');
  const target = optionalNumber(body.target, 'Target');
  const stopLoss = optionalNumber(body.stopLoss, 'Stop loss');
  const underlyingTarget = optionalNumber(body.underlyingTarget, 'Underlying target');
  const underlyingStopLoss = optionalNumber(body.underlyingStopLoss, 'Underlying stop loss');
  const charges = optionalNumber(body.charges, 'Charges') ?? 0;
  const chargesSynced = body.chargesSynced === true;
  const marginRequired = optionalNumber(body.marginRequired, 'Required margin');
  const availableMargin = optionalNumber(body.availableMargin, 'Available margin');
  if (result === 'TP Hit' && !(exit > 0) && target > 0) exit = target;
  if (result === 'SL Hit' && !(exit > 0) && stopLoss > 0) exit = stopLoss;
  if (!symbol || symbol.length > 30) throw new Error('Enter a valid stock or index symbol.');
  if (!validDate(date) || !date) throw new Error('Choose a valid trade date.');
  if (entryTime && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(entryTime)) throw new Error('Enter a valid entry time.');
  if (!validDate(targetHitDate) || !validDate(stopLossHitDate) || !validDate(exitDate)) throw new Error('Enter valid TP, SL, and exit dates.');
  if ([targetHitTime, stopLossHitTime, exitTime].some(value => value && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value))) throw new Error('Enter valid TP, SL, and exit times.');
  if (!validDate(expiry)) throw new Error('Choose a valid expiry date.');
  if (!['Buy', 'Sell'].includes(action)) throw new Error('Choose Buy or Sell.');
  if (!['CE', 'PE'].includes(optionType)) throw new Error('Choose CE or PE.');
  if (!Number.isFinite(strike) || strike <= 0 || !Number.isFinite(entry) || entry <= 0) throw new Error('Enter a valid strike and entry premium.');
  if (underlyingTarget !== null && underlyingTarget <= 0) throw new Error('Underlying target must be greater than zero.');
  if (underlyingStopLoss !== null && underlyingStopLoss <= 0) throw new Error('Underlying stop loss must be greater than zero.');
  if (!Number.isInteger(lots) || lots < 1 || !Number.isInteger(lotSize) || lotSize < 1 || !Number.isSafeInteger(quantity)) throw new Error('Enter valid whole lots and lot size.');
  if (!['Pending', 'TP Hit', 'SL Hit', 'Win', 'Loss', 'No Trade'].includes(result)) throw new Error('Choose a valid result.');
  // TP/SL premium targets are optional. A trigger can be recorded before its
  // exact option premium is available; its P&L remains unset until an exit is entered.
  if (['Win', 'Loss'].includes(result) && !(exit > 0)) throw new Error('Enter the exit premium before recording a manual Win or Loss.');
  return { symbol, stockName, contractSymbol, entryGreeks, date, entryTime, targetHitDate, targetHitTime, stopLossHitDate, stopLossHitTime, action, optionType, expiryTimestamp, strike, expiry: expiry || undefined, entry, target, stopLoss, underlyingTarget, underlyingStopLoss, lots, lotSize, quantity, investmentAmount: entry * quantity, marginRequired, availableMargin, exit, exitDate, exitTime, result, charges, chargesSynced };
}

function applyOptionExitFills(fields, body = {}, existing = null) {
  const resetFills = fields.result === 'Pending' && existing?.result !== 'Pending' && Array.isArray(body.exitFills) && body.exitFills.length === 0;
  const fills = !resetFills && Array.isArray(existing?.exitFills) ? existing.exitFills.map(fill => ({
    quantity: Number(fill.quantity), price: Number(fill.price), date: fill.date, time: fill.time || ''
  })) : [];
  let exited = fills.reduce((sum, fill) => sum + fill.quantity, 0);
  if (exited > fields.quantity) throw new Error('Saved exit fills exceed the option trade quantity. Edit the lots or quantities before saving.');
  const partial = body.partialExit;
  if (partial && typeof partial === 'object') {
    const quantity = Number(partial.quantity), price = Number(partial.price);
    const date = String(partial.date || '');
    const time = String(partial.time || '');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > fields.quantity - exited || quantity % fields.lotSize !== 0) throw new Error(`Enter a whole-lot partial exit quantity from ${fields.lotSize} to ${Math.max(0, fields.quantity - exited)} remaining units.`);
    if (!(price > 0) || !Number.isFinite(price)) throw new Error('Enter a valid partial exit premium.');
    if (!validDate(date) || !date || (time && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))) throw new Error('Enter a valid partial exit date and time.');
    fills.push({ quantity, price, date, time });
    exited += quantity;
    fields.result = 'Pending';
  } else if (['TP Hit', 'SL Hit', 'Win', 'Loss'].includes(fields.result) && exited < fields.quantity) {
    const price = fields.exit || (fields.result === 'TP Hit' ? fields.target : fields.result === 'SL Hit' ? fields.stopLoss : null);
    if (!(price > 0)) throw new Error('Enter an exit premium before closing the remaining contracts.');
    fills.push({ quantity: fields.quantity - exited, price, date: fields.exitDate || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()), time: fields.exitTime || '' });
    exited = fields.quantity;
  }
  const average = exited ? fills.reduce((sum, fill) => sum + fill.quantity * fill.price, 0) / exited : null;
  fields.exitFills = fills;
  fields.remainingQuantity = fields.quantity - exited;
  fields.averageExitPrice = average;
  if (fills.length) {
    fields.exit = fields.remainingQuantity === 0 ? average : null;
    fields.exitDate = fills.at(-1).date;
    fields.exitTime = fills.at(-1).time || fields.exitTime;
  }
  return fields;
}

router.get('/options', async (req, res, next) => {
  try {
    const userId = userIdFor(req);
    const entries = await OptionEntry.find({ userId }).sort({ date: -1, createdAt: -1 }).lean();
    const linkable = entries.filter(entry => !entry.linkedStock?.itemId && entry.result !== 'No Trade');
    const symbols = [...new Set(linkable.map(entry => entry.symbol).filter(Boolean))];
    const dates = [...new Set(linkable.map(entry => entry.date).filter(Boolean))];
    let linkCandidates = [];
    if (symbols.length && dates.length) {
      const sessions = await Watchlist.find({ userId, tradingDate: { $in: dates } }).select('_id tradingDate').lean();
      const sessionDates = new Map(sessions.map(session => [String(session._id), session.tradingDate]));
      const items = sessions.length ? await WatchlistItem.find({
        userId, watchlistId: { $in: sessions.map(session => session._id) }, symbol: { $in: symbols }, outcome: { $in: ['Win', 'Loss'] },
        actualEntry: { $gt: 0 }, actualExit: { $gt: 0 }, actualQuantity: { $gt: 0 }
      }).lean() : [];
      const optionByKey = new Map();
      for (const entry of linkable) {
        const key = `${entry.symbol}|${entry.date}`;
        optionByKey.set(key, [...(optionByKey.get(key) || []), entry]);
      }
      linkCandidates = items.flatMap(item => {
        const date = sessionDates.get(String(item.watchlistId));
        const matchingOptions = optionByKey.get(`${item.symbol}|${date}`) || [];
        if (!matchingOptions.length) return [];
        const direction = item.actualDirection || 'Buy';
        const quantity = Number(item.actualQuantity);
        const entry = Number(item.actualEntry);
        const exit = Number(item.actualExit);
        const charges = Number(item.actualCharges) || 0;
        return matchingOptions.map(option => ({
          optionId: String(option._id),
          stock: {
            itemId: String(item._id), symbol: item.symbol, stockName: item.stockName || item.symbol, date,
            outcome: item.outcome, direction, entry, exit, quantity, charges,
            target: Number(item.target) || null, stopLoss: Number(item.stopLoss) || null,
            entryTime: item.actualEntryTime || '', exitTime: item.actualExitTime || '',
            pnl: (direction === 'Sell' ? entry - exit : exit - entry) * quantity - charges,
            notional: entry * quantity
          }
        }));
      });
    }
    res.json({ entries, linkCandidates });
  } catch (error) { next(error); }
});

router.put('/options/:id/link-stock', async (req, res, next) => {
  try {
    const userId = userIdFor(req);
    const { itemId } = req.body || {};
    if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(itemId)) return res.status(400).json({ error: 'Invalid option or stock record.' });
    const [option, item] = await Promise.all([
      OptionEntry.findOne({ _id: req.params.id, userId }),
      WatchlistItem.findOne({ _id: itemId, userId })
    ]);
    if (!option) return res.status(404).json({ error: 'Option record not found.' });
    if (!item) return res.status(404).json({ error: 'Stock record not found.' });
    const session = await Watchlist.findOne({ _id: item.watchlistId, userId }).select('tradingDate').lean();
    if (!session || session.tradingDate !== option.date || item.symbol !== option.symbol) return res.status(409).json({ error: 'Only the same symbol on the same trading date can be linked.' });
    if (!['Win', 'Loss'].includes(item.outcome) || item.outcome === 'No Trade') return res.status(409).json({ error: 'Only a completed stock Win or Loss can be linked. No Trade stays separate.' });
    if (!(Number(item.actualEntry) > 0 && Number(item.actualExit) > 0 && Number(item.actualQuantity) > 0)) return res.status(409).json({ error: 'The stock entry, exit, and quantity are required before linking.' });
    if (option.linkedStock?.itemId) return res.status(409).json({ error: 'This option record already has a linked stock trade.' });
    const direction = item.actualDirection || 'Buy';
    const entry = Number(item.actualEntry), exit = Number(item.actualExit), quantity = Number(item.actualQuantity), charges = Number(item.actualCharges) || 0;
    option.linkedStock = {
      itemId: item._id, symbol: item.symbol, stockName: item.stockName || item.symbol, date: session.tradingDate,
      outcome: item.outcome, direction, entry, exit, quantity, charges,
      target: Number(item.target) || null, stopLoss: Number(item.stopLoss) || null,
      entryTime: item.actualEntryTime || '', exitTime: item.actualExitTime || '',
      pnl: (direction === 'Sell' ? entry - exit : exit - entry) * quantity - charges,
      notional: entry * quantity
    };
    await option.save();
    res.json({ entry: option.toObject() });
  } catch (error) {
    if (error instanceof Error && (error.name === 'Error' || error.name === 'ValidationError')) return res.status(400).json({ error: error.message });
    next(error);
  }
});

router.post('/options', async (req, res, next) => {
  try {
    const fields = applyOptionExitFills(optionFields(req.body), req.body);
    const entry = await OptionEntry.create({ userId: userIdFor(req), ...fields });
    res.status(201).json({ entry });
  } catch (error) {
    if (error instanceof Error && (error.name === 'Error' || error.name === 'ValidationError')) return res.status(400).json({ error: error.message });
    next(error);
  }
});

router.put('/options/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid option record.' });
    const current = await OptionEntry.findOne({ _id: req.params.id, userId: userIdFor(req) });
    if (!current) return res.status(404).json({ error: 'Option record not found.' });
    const fields = applyOptionExitFills(optionFields(req.body), req.body, current);
    const update = { $set: fields };
    if (current.linkedStock?.itemId && (current.linkedStock.symbol !== fields.symbol || current.linkedStock.date !== fields.date)) update.$unset = { linkedStock: 1 };
    const entry = await OptionEntry.findOneAndUpdate({ _id: req.params.id, userId: userIdFor(req) }, update, { new: true, runValidators: true });
    if (!entry) return res.status(404).json({ error: 'Option record not found.' });
    res.json({ entry });
  } catch (error) {
    if (error instanceof Error && (error.name === 'Error' || error.name === 'ValidationError')) return res.status(400).json({ error: error.message });
    next(error);
  }
});

router.delete('/options/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid option record.' });
    const result = await OptionEntry.deleteOne({ _id: req.params.id, userId: userIdFor(req) });
    if (!result.deletedCount) return res.status(404).json({ error: 'Option record not found.' });
    res.json({ ok: true });
  } catch (error) { next(error); }
});

export default router;
