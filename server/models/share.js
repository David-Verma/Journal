import mongoose from 'mongoose';
const shareSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  token: { type: String, required: true, unique: true, index: true },
  title: { type: String, required: true, maxlength: 160 },
  scope: { type: String, enum: ['watchlist','day','week','month'], required: true },
  startDate: { type: String, required: true },
  endDate: { type: String, required: true },
  snapshot: { type: mongoose.Schema.Types.Mixed, required: true },
  expiresAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now }
});
shareSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, partialFilterExpression: { expiresAt: { $type: 'date' } } });
export const SharedSnapshot = mongoose.models.SharedSnapshot || mongoose.model('SharedSnapshot', shareSchema);
