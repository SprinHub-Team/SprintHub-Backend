import mongoose, { Schema, InferSchemaType } from 'mongoose';
import { CommentModel } from './Comment';
import { cardFields } from './cardFields';

const CardSchema = new Schema(
  {
    ...cardFields,
    columnId: { type: Schema.Types.ObjectId, ref: 'Column', required: true },
    sourceBacklogId: { type: Schema.Types.ObjectId, ref: 'CardPB' },
  },
  { timestamps: true,
    versionKey: false
  }
);

CardSchema.index({ sourceBacklogId: 1 }, { unique: true, sparse: true });

CardSchema.pre('findOneAndDelete', async function(){

  const cardId = this.getQuery()._id;
  await CommentModel.deleteMany({cardId});

});

export type ICard = InferSchemaType<typeof CardSchema> & {
  _id: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export const CardModel = mongoose.model<ICard>('Card', CardSchema);
