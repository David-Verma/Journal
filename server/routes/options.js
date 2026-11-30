import express from 'express';
import mongoose from 'mongoose';
import { OptionEntry } from '../models/optionEntry.js';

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
  return { symbol, stockName, contractSymbol, entryGreeks, date, entryTime, targetHitDate, targetHitTime, stopLossHitDate, stopLossHitTime, action, optionType, expiryTimestamp, strike, expiry: expiry || undefined, entry, target, stopLoss, underlyingTarget, underlyingStopLoss, lots, lotSize, quantity, investmentAmount: entry * quantity, marginRequired, availableMargin, exit, exitDate, exitTime, result, charges };
}

router.get('/options', async (req, res, next) => {
  try {
    const entries = await OptionEntry.find({ userId: userIdFor(req) }).sort({ date: -1, createdAt: -1 }).lean();
    res.json({ entries });
  } catch (error) { next(error); }
});

router.post('/options', async (req, res, next) => {
  try {
    const entry = await OptionEntry.create({ userId: userIdFor(req), ...optionFields(req.body) });
    res.status(201).json({ entry });
  } catch (error) {
    if (error instanceof Error && (error.name === 'Error' || error.name === 'ValidationError')) return res.status(400).json({ error: error.message });
    next(error);
  }
});

router.put('/options/:id', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ error: 'Invalid option record.' });
    const entry = await OptionEntry.findOneAndUpdate(
      { _id: req.params.id, userId: userIdFor(req) },
      { $set: optionFields(req.body) },
      { new: true, runValidators: true }
    );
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
