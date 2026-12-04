import { Schema } from 'mongoose';

export const cardFields = {
  title: { type: String, required: true },
  description: { type: String },
  assignedTo: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  startDate: { type: Date },
  dueDate: { type: Date },
  priority: { type: String, enum: ['alta', 'media', 'baja'], default: 'media' },
  status: { type: String, enum: ['pendiente', 'en_progreso', 'completada'], default: 'pendiente' },
  completedAt: { type: Date, default: null },
  subtasks: [{ id: { type: String, required: true }, title: { type: String, required: true }, completed: { type: Boolean, default: false }, _id: false }],
  files: [{
    path: { type: String, required: true },
    fileName: { type: String, required: true },
    url: { type: String, required: true },
    _id: false,
  }],
} as const;
