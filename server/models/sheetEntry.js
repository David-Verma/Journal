import mongoose from 'mongoose';

const sheetEntrySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  symbol: { type: String, required: true, trim: true, uppercase: true, maxlength: 30 },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  entry: { type: Number, required: true, min: 0.01 },
  dayHigh: { type: Number, min: 0.01 },
  dayLow: { type: Number, min: 0.01 },
  dayClose: { type: Number, min: 0.01 },
  dayInstrument: { type: String, enum: ['Futures', 'Equity'] },
  dayContractSymbol: { type: String, trim: true, uppercase: true, maxlength: 80 },
  tp: { type: Number, required: true, min: 0.01 },
  sl: { type: Number, required: true, min: 0.01 },
  quantity: { type: Number, required: true, min: 1, validate: Number.isInteger },
  investmentAmount: { type: Number, min: 0.01 },
  result: { type: String, enum: ['Pending', 'TP Hit', 'SL Hit', 'Exit', 'Win', 'Loss', 'No Trade'], default: 'Pending' },
  exitPrice: { type: Number, min: 0.01 },
  averageExitPrice: { type: Number, min: 0.01 },
  remainingQuantity: { type: Number, min: 0, validate: Number.isInteger },
  exitFills: [{
    quantity: { type: Number, required: true, min: 1, validate: Number.isInteger },
    price: { type: Number, required: true, min: 0.01 },
    date: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ }
  }],
  exitDate: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ }
}, { timestamps: true });

sheetEntrySchema.index({ userId: 1, date: -1, createdAt: -1 });

export const SheetEntry = mongoose.models.SheetEntry || mongoose.model('SheetEntry', sheetEntrySchema);
