import mongoose from 'mongoose';

const optionEntrySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  symbol: { type: String, required: true, trim: true, uppercase: true, maxlength: 30 },
  stockName: { type: String, trim: true, maxlength: 120, default: '' },
  contractSymbol: { type: String, trim: true, uppercase: true, maxlength: 60, default: '' },
  entryGreeks: { type: mongoose.Schema.Types.Mixed, default: null },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  entryTime: { type: String, default: '', validate: value => !value || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) },
  targetHitDate: { type: String, default: '', validate: value => !value || /^\d{4}-\d{2}-\d{2}$/.test(value) },
  targetHitTime: { type: String, default: '', validate: value => !value || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) },
  stopLossHitDate: { type: String, default: '', validate: value => !value || /^\d{4}-\d{2}-\d{2}$/.test(value) },
  stopLossHitTime: { type: String, default: '', validate: value => !value || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) },
  action: { type: String, enum: ['Buy', 'Sell'], required: true },
  optionType: { type: String, enum: ['CE', 'PE'], required: true },
  expiryTimestamp: { type: String, default: '' },
  strike: { type: Number, required: true, min: 0.01 },
  expiry: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
  entry: { type: Number, required: true, min: 0.01 },
  target: { type: Number, min: 0 },
  stopLoss: { type: Number, min: 0 },
  underlyingTarget: { type: Number, min: 0.01 },
  underlyingStopLoss: { type: Number, min: 0.01 },
  lots: { type: Number, required: true, min: 1, validate: Number.isInteger },
  lotSize: { type: Number, required: true, min: 1, validate: Number.isInteger },
  quantity: { type: Number, required: true, min: 1, validate: Number.isInteger },
  investmentAmount: { type: Number, required: true, min: 0.01 },
  // Broker margin is a separate read-only snapshot, never premium cash flow.
  marginRequired: { type: Number, min: 0 },
  availableMargin: { type: Number, min: 0 },
  // A confirmed same-session stock result snapshot, kept with the option record
  // so combined reporting survives watchlist edits or cleanup.
  linkedStock: {
    itemId: { type: mongoose.Schema.Types.ObjectId },
    symbol: { type: String, trim: true, uppercase: true, maxlength: 30 },
    stockName: { type: String, trim: true, maxlength: 120, default: '' },
    date: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
    outcome: { type: String, enum: ['Win', 'Loss'] },
    direction: { type: String, enum: ['Buy', 'Sell'] },
    entry: { type: Number, min: 0 },
    exit: { type: Number, min: 0 },
    target: { type: Number, min: 0 },
    stopLoss: { type: Number, min: 0 },
    entryTime: { type: String, default: '' },
    exitTime: { type: String, default: '' },
    quantity: { type: Number, min: 1 },
    charges: { type: Number, min: 0, default: 0 },
    pnl: { type: Number },
    notional: { type: Number, min: 0 }
  },
  // Daily option close marks are valuation snapshots only; they never close a trade.
  eodMarks: [{
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    premium: { type: Number, required: true, min: 0 },
    markToMarket: { type: Number, required: true },
    capturedAt: { type: Date, default: Date.now },
    priceBasis: { type: String, default: 'last one-minute close' }
  }],
  exit: { type: Number, min: 0 },
  averageExitPrice: { type: Number, min: 0 },
  remainingQuantity: { type: Number, min: 0, validate: Number.isInteger },
  exitFills: [{
    quantity: { type: Number, required: true, min: 1, validate: Number.isInteger },
    price: { type: Number, required: true, min: 0.01 },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    time: { type: String, default: '', validate: value => !value || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) }
  }],
  exitDate: { type: String, default: '', validate: value => !value || /^\d{4}-\d{2}-\d{2}$/.test(value) },
  exitTime: { type: String, default: '', validate: value => !value || /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) },
  result: { type: String, enum: ['Pending', 'TP Hit', 'SL Hit', 'Win', 'Loss', 'No Trade'], default: 'Pending' },
  charges: { type: Number, min: 0, default: 0 },
  chargesSynced: { type: Boolean, default: false }
}, { timestamps: true });

optionEntrySchema.index({ userId: 1, date: -1, createdAt: -1 });

export const OptionEntry = mongoose.models.OptionEntry || mongoose.model('OptionEntry', optionEntrySchema);
