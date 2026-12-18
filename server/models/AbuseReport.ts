import mongoose, { type Document, Schema, type Types } from 'mongoose';

export interface IAbuseReport extends Document {
  reporterUserId: Types.ObjectId;
  matchId?: Types.ObjectId;
  targetReportId?: Types.ObjectId;
  reason: string;
  details: string;
  status: 'OPEN' | 'REVIEWED' | 'DISMISSED';
  adminResolutionNotes?: string;
  reviewedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const AbuseReportSchema = new Schema<IAbuseReport>(
  {
    reporterUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    matchId: { type: Schema.Types.ObjectId, ref: 'Match' },
    targetReportId: { type: Schema.Types.ObjectId, ref: 'Report' },
    reason: { type: String, required: true, trim: true, maxlength: 120 },
    details: { type: String, required: true, trim: true, maxlength: 1000 },
    status: { type: String, enum: ['OPEN', 'REVIEWED', 'DISMISSED'], default: 'OPEN', index: true },
    adminResolutionNotes: { type: String, maxlength: 800 },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const AbuseReport =
  mongoose.models.AbuseReport || mongoose.model<IAbuseReport>('AbuseReport', AbuseReportSchema);
