import mongoose, { type Document, Schema, type Types } from 'mongoose';
import { ITEM_STATUSES } from '../../shared/constants.ts';

export interface IClaim extends Document {
  matchId: Types.ObjectId;
  claimingStudentId: Types.ObjectId;
  verificationResponse: string;
  finderAdditionalNote?: string;
  verificationComparisonScore: number;
  claimStatus: (typeof ITEM_STATUSES)[number];
  adminNotes?: string;
  reviewedBy?: Types.ObjectId;
  reviewedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ClaimSchema = new Schema<IClaim>(
  {
    matchId: { type: Schema.Types.ObjectId, ref: 'Match', required: true, unique: true },
    claimingStudentId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    verificationResponse: {
      type: String,
      required: true,
      trim: true,
      minlength: 5,
      maxlength: 1500,
      select: false,
    },
    finderAdditionalNote: {
      type: String,
      trim: true,
      maxlength: 1000,
      select: false,
    },
    verificationComparisonScore: { type: Number, default: 0, min: 0, max: 100 },
    claimStatus: {
      type: String,
      enum: ITEM_STATUSES,
      default: 'UNDER_ADMIN_REVIEW',
      index: true,
    },
    adminNotes: { type: String, maxlength: 1000 },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
  },
  { timestamps: true }
);

ClaimSchema.index({ claimStatus: 1, createdAt: -1 });

export const Claim = mongoose.models.Claim || mongoose.model<IClaim>('Claim', ClaimSchema);
