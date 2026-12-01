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
  if (!symbol || symbol.length > 30) throw new Error('Enter a stock symbol with up to 30 characters.');
  if (!isDate(date)) throw new Error('Choose a valid trading date.');
  if (!Number.isFinite(entry) || entry <= 0 || !Number.isFinite(tp) || tp <= 0 || !Number.isFinite(sl) || sl <= 0) throw new Error('Enter a positive entry price, target price, and stop loss.');
  for (const [label, value] of [['High', dayHigh], ['Low', dayLow], ['Close', dayClose]]) {
    if (value !== null && (!Number.isFinite(value) || value <= 0)) throw new Error(`Daily ${label.toLowerCase()} price must be greater than zero.`);
  }
  if (dayHigh !== null && dayLow !== null && dayHigh < dayLow) throw new Error('Daily high must be greater than or equal to the daily low.');
  if (dayContractSymbol.length > 80) throw new Error('Daily price contract symbol is too long.');
  if (!Number.isInteger(quantity) || quantity < 1) throw new Error('Enter a whole number quantity of at least 1.');
  if (investmentAmount !== null && (!Number.isFinite(investmentAmount) || investmentAmount <= 0)) throw new Error('Investment budget must be greater than zero.');
  if (!['Pending', 'TP Hit', 'SL Hit', 'Exit', 'Win', 'Loss', 'No Trade'].includes(result)) throw new Error('Choose a valid result.');
  if (exitPrice !== null && (!Number.isFinite(exitPrice) || exitPrice <= 0)) throw new Error('Exit price must be greater than zero.');
  if (result === 'Exit' && !(exitPrice > 0)) throw new Error('Fetch a current market price before exiting this sheet trade.');
  return { symbol, date, entry, dayHigh, dayLow, dayClose, dayInstrument, dayContractSymbol, tp, sl, quantity, investmentAmount, result, exitPrice: result === 'Exit' ? exitPrice : null };
};

router.get('/sheets', async (req, res, next) => {
  try {
    const entries = await SheetEntry.find({ userId: userIdFor(req) }).sort({ date: -1, createdAt: -1 }).lean();
    res.json({ entries });
  } catch (error) { next(error); }
});

router.post('/sheets', async (req, res, next) => {
  try {
    const fields = entryFields(req.body);
    fields.exitDate = fields.result === 'Pending' ? null : todayInIndia();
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
    const fields = entryFields(req.body);
    fields.exitDate = fields.result === 'Pending'
      ? null
      : existing.result === 'Pending' || !existing.exitDate ? todayInIndia() : existing.exitDate;
    const entry = await SheetEntry.findOneAndUpdate(
      filter,
      { $set: fields },
      { new: true, runValidators: true }
    );
    if (!entry) return res.status(404).json({ error: 'Sheet entry not found.' });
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
