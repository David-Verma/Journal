import express from 'express';
import mongoose from 'mongoose';
import { SheetEntry } from '../models/sheetEntry.js';

const router = express.Router();
const userIdFor = req => req.user._id;
const todayInIndia = () => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(new Date());
const isDate = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
};
const entryFields = body => {
  const symbol = String(body?.symbol || '').trim().toUpperCase();
  const date = String(body?.date || '');
  const entry = Number(body?.entry);
  const optionalPrice = value => value === '' || value === null || value === undefined ? null : Number(value);
  const dayHigh = optionalPrice(body?.dayHigh);
  const dayLow = optionalPrice(body?.dayLow);
  const dayClose = optionalPrice(body?.dayClose);
  const dayInstrument = ['Futures', 'Equity'].includes(body?.dayInstrument) ? body.dayInstrument : null;
  const dayContractSymbol = String(body?.dayContractSymbol || '').trim().toUpperCase();
  const tp = Number(body?.tp);
  const sl = Number(body?.sl);
  const quantity = Number(body?.quantity);
  const investmentAmount = body?.investmentAmount === '' || body?.investmentAmount === null || body?.investmentAmount === undefined ? null : Number(body.investmentAmount);
  const result = String(body?.result || 'Pending');
  const exitPrice = body?.exitPrice === '' || body?.exitPrice === null || body?.exitPrice === undefined ? null : Number(body.exitPrice);
  const exitFill = body?.exitFill && typeof body.exitFill === 'object'
    ? {
      quantity: Number(body.exitFill.quantity),
      price: Number(body.exitFill.price),
      date: String(body.exitFill.date || '')
    }
    : null;
  if (!symbol || symbol.length > 30) throw new Error('Enter a stock symbol with up to 30 characters.');
  if (!isDate(date)) throw new Error('Choose a valid trading date.');
  if (!Number.isFinite(entry) || entry <= 0 || !Number.isFinite(tp) || tp <= 0 || !Number.isFinite(sl) || sl <= 0) throw new Error('Enter a positive entry price, target price, and stop loss.');
  for (const [label, value] of [['High', dayHigh], ['Low', dayLow], ['Close', dayClose]]) {
    if (value !== null && (!Number.isFinite(value) || value <= 0)) throw new Error(`Daily ${label.toLowerCase()} price must be greater than zero.`);
  }
  if (dayHigh !== null && dayLow !== null && dayHigh < dayLow) throw new Error('Daily high must be greater than or equal to the daily low.');
  if (dayHigh !== null && dayLow !== null && dayClose !== null) {
    const tightTarget = Number((dayClose + (dayHigh - dayLow) / 2).toFixed(2));
    const tightStopLoss = Number(dayLow.toFixed(2));
    if (body?.enforceTightLevels === true) {
      if (Number(tp) !== tightTarget) throw new Error(`Target price must use Close + (High - Low) / 2 = ${tightTarget}.`);
      if (Number(sl) !== tightStopLoss) throw new Error(`Stop loss must equal the daily low = ${tightStopLoss}.`);
    }
  }
  if (dayContractSymbol.length > 80) throw new Error('Daily price contract symbol is too long.');
  if (!Number.isInteger(quantity) || quantity < 1) throw new Error('Enter a whole number quantity of at least 1.');
  if (investmentAmount !== null && (!Number.isFinite(investmentAmount) || investmentAmount <= 0)) throw new Error('Investment budget must be greater than zero.');
  if (!['Pending', 'TP Hit', 'SL Hit', 'Exit', 'Win', 'Loss', 'No Trade'].includes(result)) throw new Error('Choose a valid result.');
  if (exitPrice !== null && (!Number.isFinite(exitPrice) || exitPrice <= 0)) throw new Error('Exit price must be greater than zero.');
  if (result === 'Exit' && !(exitPrice > 0)) throw new Error('Fetch a current market price before exiting this sheet trade.');
  if (exitFill) {
    if (!Number.isInteger(exitFill.quantity) || exitFill.quantity < 1) throw new Error('Partial exit quantity must be a whole number.');
    if (!Number.isFinite(exitFill.price) || exitFill.price <= 0) throw new Error('Partial exit price must be greater than zero.');
    if (exitFill.date && !isDate(exitFill.date)) throw new Error('Choose a valid partial exit date.');
  }
  return { symbol, date, entry, dayHigh, dayLow, dayClose, dayInstrument, dayContractSymbol, tp, sl, quantity, investmentAmount, result, exitPrice: result === 'Exit' ? exitPrice : null, exitFill };
};

const applyExitFill = (fields, existing = null) => {
  const originalQuantity = existing?.quantity ? Number(existing.quantity) : Number(fields.quantity);
  const entryFill = fields.exitFill;
  delete fields.exitFill;
  let fills = Array.isArray(existing?.exitFills) ? existing.exitFills.map(fill => ({
    quantity: Number(fill.quantity),
    price: Number(fill.price),
    date: fill.date || existing.exitDate || ''
  })) : [];

  if (entryFill) {
    const alreadyExited = fills.reduce((sum, fill) => sum + fill.quantity, 0);
    if (alreadyExited + entryFill.quantity > originalQuantity) {
      throw new Error(`Only ${Math.max(0, originalQuantity - alreadyExited)} shares can be exited.`);
    }
    fills.push({
      quantity: entryFill.quantity,
      price: entryFill.price,
      date: entryFill.date || todayInIndia()
    });
  }

  const exitedBeforeFinalFill = fills.reduce((sum, fill) => sum + fill.quantity, 0);
  const remainingBeforeFinalFill = Math.max(0, originalQuantity - exitedBeforeFinalFill);
  const terminalExitPrices = {
    'TP Hit': Number(fields.tp), Win: Number(fields.tp),
    'SL Hit': Number(fields.sl), Loss: Number(fields.sl),
    Exit: Number(fields.exitPrice)
  };
  const terminalPrice = terminalExitPrices[fields.result];
  // A manual fill can be partial. A terminal result closes only the remaining
  // quantity at its selected exit level, while preserving earlier fills.
  if (!entryFill && remainingBeforeFinalFill > 0 && terminalPrice > 0) {
    fills.push({ quantity: remainingBeforeFinalFill, price: terminalPrice, date: todayInIndia() });
  } else if (!entryFill && remainingBeforeFinalFill === 0 && terminalPrice > 0 && fills.length) {
    // The last fill is the terminal TP/SL close. Keep its quantity/date but
    // align its price with the selected result if the user corrects it.
    fills[fills.length - 1] = { ...fills[fills.length - 1], price: terminalPrice };
  }

  if (entryFill || fills.length) {
    const finalExitedQuantity = fills.reduce((sum, fill) => sum + fill.quantity, 0);
    const remainingQuantity = Math.max(0, originalQuantity - finalExitedQuantity);
    const averageExitPrice = finalExitedQuantity > 0
      ? fills.reduce((sum, fill) => sum + fill.quantity * fill.price, 0) / finalExitedQuantity
      : null;
    fields.exitFills = fills;
    fields.remainingQuantity = remainingQuantity;
    fields.averageExitPrice = averageExitPrice;
    // A partial manual fill remains open; an explicit terminal outcome closes it.
    fields.result = remainingQuantity > 0 ? 'Pending' : (fields.result === 'Pending' ? 'Pending' : fields.result);
    fields.exitPrice = remainingQuantity === 0 ? averageExitPrice : null;
  } else {
    fields.exitFills = fills;
    fields.remainingQuantity = undefined;
    fields.averageExitPrice = undefined;
    fields.exitPrice = null;
  }
  return fields;
};

router.get('/sheets', async (req, res, next) => {
  try {
    const entries = await SheetEntry.find({ userId: userIdFor(req) }).sort({ date: -1, createdAt: -1 }).lean();
    res.json({ entries });
  } catch (error) { next(error); }
});

router.post('/sheets', async (req, res, next) => {
  try {
    const fields = applyExitFill(entryFields(req.body));
    fields.exitDate = fields.result === 'Pending' ? null : fields.exitFills?.at(-1)?.date || todayInIndia();
    const entry = await SheetEntry.create({ userId: userIdFor(req), ...fields });
    res.status(201).json({ entry });
  } catch (error) {
    if (error instanceof Error && error.name !== 'ValidationError') return res.status(400).json({ error: error.message });
    next(error);
  }
});

router.put('/sheets/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid sheet entry.' });
    const filter = { _id: req.params.id, userId: userIdFor(req) };
    const existing = await SheetEntry.findOne(filter).lean();
    if (!existing) return res.status(404).json({ error: 'Sheet entry not found.' });
    const fields = applyExitFill(entryFields(req.body), existing);
    fields.exitDate = fields.result === 'Pending' ? null : fields.exitFills?.at(-1)?.date
      || (existing.result === 'Pending' || !existing.exitDate ? todayInIndia() : existing.exitDate);
    // Automatic TP/SL marks must never overwrite a terminal result with a
    // stale quote request. Manual edits remain allowed through the UI.
    const updateFilter = req.body?.automatic === true ? { ...filter, result: 'Pending' } : filter;
    const entry = await SheetEntry.findOneAndUpdate(
      updateFilter,
      { $set: fields },
      { new: true, runValidators: true }
    );
    if (!entry) {
      if (req.body?.automatic === true) {
        const latest = await SheetEntry.findOne(filter).lean();
        if (!latest) return res.status(404).json({ error: 'Sheet entry not found.' });
        return res.json({ entry: latest });
      }
      return res.status(404).json({ error: 'Sheet entry not found.' });
    }
    res.json({ entry });
  } catch (error) {
    if (error instanceof Error && error.name !== 'ValidationError') return res.status(400).json({ error: error.message });
    next(error);
  }
});

router.delete('/sheets/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid sheet entry.' });
    const result = await SheetEntry.deleteOne({ _id: req.params.id, userId: userIdFor(req) });
    if (!result.deletedCount) return res.status(404).json({ error: 'Sheet entry not found.' });
    res.json({ ok: true });
  } catch (error) { next(error); }
});

export default router;
