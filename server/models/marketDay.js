import mongoose from 'mongoose';
const marketDaySchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  isHoliday: { type: Boolean, default: true },
  note: { type: String, trim: true, maxlength: 200, default: '' }
}, { timestamps: true });
marketDaySchema.index({ userId: 1, date: 1 }, { unique: true });
export const MarketDay = mongoose.models.MarketDay || mongoose.model('MarketDay', marketDaySchema);
