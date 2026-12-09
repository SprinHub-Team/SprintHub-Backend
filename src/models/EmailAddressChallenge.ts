import mongoose, { Schema } from 'mongoose';

const emailAddressChallengeSchema = new Schema({
  _id: { type: String, required: true },
  email: { type: String, required: true },
  requestId: { type: String, required: true },
  digest: { type: String, required: true },
  requestedAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true },
  remainingAttempts: { type: Number, required: true },
}, { versionKey: false });

emailAddressChallengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const EmailAddressChallenge = mongoose.model('EmailAddressChallenge', emailAddressChallengeSchema);
