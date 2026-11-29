import mongoose from 'mongoose';

const fyersSessionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  encryptedAccessToken: { type: String, required: true },
  iv: { type: String, required: true },
  authTag: { type: String, required: true },
  expiresAt: { type: Date, required: true },
  updatedAt: { type: Date, default: Date.now }
});

export const FyersSession = mongoose.models.FyersSession || mongoose.model('FyersSession', fyersSessionSchema);
