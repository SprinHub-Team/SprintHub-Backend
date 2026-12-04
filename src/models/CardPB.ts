import mongoose, { Schema, InferSchemaType } from 'mongoose';
import { cardFields } from './cardFields';

export const CardPbSchema = new Schema(
  {
    ...cardFields,
    rank: { type: Number, default: 0 },
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', required: true },
    sprintId: { type: Schema.Types.ObjectId, ref: 'Sprint', default: null },
  },
  {
    timestamps: true,
    versionKey: false
  }
);

export type ICardPB = InferSchemaType<typeof CardPbSchema> & {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

export const CardPBModel = mongoose.model<ICardPB>('CardPB', CardPbSchema);