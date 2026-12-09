import mongoose, { Schema, InferSchemaType } from 'mongoose';
import { GroupModel } from './Group';

export const passwordChallengePurposes = ['profile', 'recovery'] as const;
export type PasswordChallengePurpose = (typeof passwordChallengePurposes)[number];

const ChallengeSchema = new Schema({
    requestId: { type: String, required: true },
    purpose: { type: String, enum: passwordChallengePurposes, required: true },
    digest: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    remainingAttempts: { type: Number, required: true },
}, { _id: false });

const UserSchema = new Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    document: { type: String, required: true, unique: true },
    passwordHash: { type: String, required: true },
    tokenVersion: { type: Number, default: 0 },
    passwordChallengeRequestedAt: { type: Date, select: false },
    passwordChallenge: { type: ChallengeSchema, select: false },
    profilePicture: {
      path:{ type: String },
      fileName: { type: String },
      url: { type: String },
    }
  },
  { timestamps: true, versionKey: false }
);

UserSchema.pre('findOneAndDelete', async function () {
  const userId = this.getQuery()._id;
  if (!userId) return;
  await GroupModel.updateMany(
    { 'members.user': userId },
    { $pull: { members: { user: userId } } }
  );
});

export type IUser = InferSchemaType<typeof UserSchema> & {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

export const UserModel = mongoose.model<IUser>('User', UserSchema);
