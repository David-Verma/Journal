import mongoose from 'mongoose';

const userDataSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', unique: true, required: true },
  data: { type: mongoose.Schema.Types.Mixed, required: true },
  updatedAt: { type: Date, default: Date.now }
}, { minimize: false });

export const UserData = mongoose.models.UserData || mongoose.model('UserData', userDataSchema);
