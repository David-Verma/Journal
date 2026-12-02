import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';

const tradingTypes = ['Intraday', 'Swing', 'Positional'];
const bookmarkColors = ['', 'red', 'green', 'yellow', 'blue', 'purple'];
const stockLabels = ['High Priority', 'Breakout', 'Breakdown', 'Support', 'Resistance', 'News', 'Watch Only'];
const stockStatuses = ['Watching', 'Ready', 'Triggered', 'Trade Taken', 'Skipped', 'Cancelled'];

const watchlistSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  tradingDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  day: { type: String, required: true },
  tradingType: { type: String, enum: tradingTypes, required: true },
  description: { type: String, trim: true, maxlength: 1000, default: '' },
  status: { type: String, enum: ['Active', 'Completed', 'Archived'], default: 'Active' },
  migrationKey: { type: String, default: undefined },
  backupId: { type: String, default: () => randomUUID() }
}, { timestamps: true });

watchlistSchema.index({ userId: 1, tradingDate: -1, createdAt: -1 });
watchlistSchema.index(
  { userId: 1, migrationKey: 1 },
  { unique: true, partialFilterExpression: { migrationKey: { $type: 'string' } } }
);
watchlistSchema.index(
  { userId: 1, backupId: 1 },
  { unique: true, partialFilterExpression: { backupId: { $type: 'string' } } }
);

const watchlistItemSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  watchlistId: { type: mongoose.Schema.Types.ObjectId, ref: 'Watchlist', required: true },
  symbol: { type: String, required: true, trim: true, uppercase: true, maxlength: 30 },
  stockName: { type: String, trim: true, maxlength: 120, default: '' },
  marker: { type: String, enum: bookmarkColors, default: '' },
  labels: { type: [{ type: String, enum: stockLabels }], default: [] },
  entry: { type: Number, min: 0 },
  stopLoss: { type: Number, min: 0 },
  target: { type: Number, min: 0 },
  quantity: { type: Number, min: 1 },
  investmentAmount: { type: Number, min: 0.01 },
  strategy: { type: String, trim: true, maxlength: 100, default: '' },
  reason: { type: String, trim: true, maxlength: 2000, default: '' },
  notes: { type: String, trim: true, maxlength: 5000, default: '' },
  status: { type: String, enum: stockStatuses, default: 'Watching' },
  outcome: { type: String, enum: ['Pending', 'Traded', 'Win', 'Loss', 'No Trade'], default: 'Pending' },
  actualEntry: { type: Number, min: 0 },
  actualExit: { type: Number, min: 0 },
  actualAverageExitPrice: { type: Number, min: 0 },
  actualRemainingQuantity: { type: Number, min: 0, validate: Number.isInteger },
  actualExitFills: [{
    quantity: { type: Number, required: true, min: 1, validate: Number.isInteger },
    price: { type: Number, required: true, min: 0.01 },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    time: { type: String, default: '', validate: value => !value || /^([01]\d|2[0-3]):[0-5]\d$/.test(value) }
  }],
  actualQuantity: { type: Number, min: 1 },
  actualDirection: { type: String, enum: ['Buy', 'Sell'] },
  actualCharges: { type: Number, min: 0, default: 0 },
  actualEntryTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  actualExitTime: { type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ },
  outcomeUpdatedAt: { type: Date },
  legacySourceId: { type: String, default: undefined },
  backupId: { type: String, default: () => randomUUID() }
}, { timestamps: true });

watchlistItemSchema.index({ userId: 1, watchlistId: 1, symbol: 1 }, { unique: true });
watchlistItemSchema.index({ userId: 1, watchlistId: 1, marker: 1, symbol: 1 });
watchlistItemSchema.index(
  { userId: 1, legacySourceId: 1 },
  { unique: true, partialFilterExpression: { legacySourceId: { $type: 'string' } } }
);
watchlistItemSchema.index(
  { userId: 1, backupId: 1 },
  { unique: true, partialFilterExpression: { backupId: { $type: 'string' } } }
);

const stockLibrarySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  symbol: { type: String, required: true, trim: true, uppercase: true, maxlength: 30 },
  stockName: { type: String, trim: true, maxlength: 120, default: '' }
}, { timestamps: true });

stockLibrarySchema.index({ userId: 1, symbol: 1 }, { unique: true });

export const Watchlist = mongoose.models.Watchlist || mongoose.model('Watchlist', watchlistSchema);
export const WatchlistItem = mongoose.models.WatchlistItem || mongoose.model('WatchlistItem', watchlistItemSchema);
export const StockLibrary = mongoose.models.StockLibrary || mongoose.model('StockLibrary', stockLibrarySchema);

export { bookmarkColors, stockLabels, stockStatuses, tradingTypes };
