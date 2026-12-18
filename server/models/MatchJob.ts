import mongoose, { type Document, Schema, type Types } from 'mongoose';

export interface IMatchJob extends Document {
  reportId: Types.ObjectId;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  attempts: number;
  lastError?: string;
  nextRunAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const MatchJobSchema = new Schema<IMatchJob>(
  {
    reportId: { type: Schema.Types.ObjectId, ref: 'Report', required: true, unique: true },
    status: {
      type: String,
      enum: ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'],
      default: 'PENDING',
      index: true,
    },
    attempts: { type: Number, default: 0 },
    lastError: { type: String, maxlength: 300 },
    nextRunAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

export const MatchJob =
  mongoose.models.MatchJob || mongoose.model<IMatchJob>('MatchJob', MatchJobSchema);
