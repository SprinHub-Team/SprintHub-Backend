import moongose, { Schema, InferSchemaType } from 'mongoose';

const SprintSchema = new Schema(
  {
    name: { type: String, required: true },
    goal: { type: String },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    status: {
        type: String,
        enum: ['planificado', 'activo', 'completado'],
        default: 'planificado'
    },
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', required: true },
    boardId: { type: Schema.Types.ObjectId, ref: 'Board' },
<<<<<<< HEAD
    carryover: {
      type: new Schema({
        sprintId: { type: Schema.Types.ObjectId, ref: 'Sprint', required: true },
        count: { type: Number, required: true },
      }, { _id: false }),
    },
=======
>>>>>>> 1209a72771acb3228d76e7bbd3a6b29e91dc51f0
  },
  {
    timestamps: true,
    versionKey: false
  }
);

// Enforce the single-active-sprint rule even when requests arrive concurrently.
SprintSchema.index({ groupId: 1 }, { unique: true, partialFilterExpression: { status: 'activo' } });

SprintSchema.index({ status: 1, endDate: 1 });
SprintSchema.index({ boardId: 1, endDate: 1 });

export type ISprint = InferSchemaType<typeof SprintSchema> & {
  _id: moongose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
};

export const SprintModel = moongose.model<ISprint>('Sprint', SprintSchema);
