import mongoose, { type Document, Schema, type Types } from 'mongoose';
import { CONFIDENCE_BANDS, ITEM_STATUSES } from '../../shared/constants.ts';

export interface IMatch extends Document {
  lostReportId: Types.ObjectId;
  foundReportId: Types.ObjectId;
  lostUserId: Types.ObjectId;
  foundUserId: Types.ObjectId;
  similarityScore: number;
  confidenceBand: (typeof CONFIDENCE_BANDS)[number];
  scoreBreakdown: {
    nameAndCategory: number;
    description: number;
    colour: number;
    location: number;
    dateTime: number;
    imageAttributes: number | null;
  };
  matchHighlights: string[];
  matchStatus: (typeof ITEM_STATUSES)[number];
  studentResponses: {
    lostReporter: {
      status: 'PENDING' | 'ACCEPTED' | 'DECLINED';
      respondedAt?: Date;
    };
    foundReporter: {
      status: 'PENDING' | 'ACCEPTED' | 'DECLINED';
      respondedAt?: Date;
    };
  };
  adminDecision: {
    decision: 'PENDING' | 'APPROVED' | 'REJECTED' | 'RETURNED';
    reason?: string;
    decidedBy?: Types.ObjectId;
    decidedAt?: Date;
  };
  createdAt: Date;
  updatedAt: Date;
}

const MatchSchema = new Schema<IMatch>(
  {
    lostReportId: { type: Schema.Types.ObjectId, ref: 'Report', required: true },
    foundReportId: { type: Schema.Types.ObjectId, ref: 'Report', required: true },
    lostUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    foundUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    similarityScore: { type: Number, required: true, min: 0, max: 100 },
    confidenceBand: { type: String, enum: CONFIDENCE_BANDS, required: true },
    scoreBreakdown: {
      nameAndCategory: { type: Number, required: true },
      description: { type: Number, required: true },
      colour: { type: Number, required: true },
      location: { type: Number, required: true },
      dateTime: { type: Number, required: true },
      imageAttributes: { type: Number, default: null },
    },
    matchHighlights: { type: [String], default: [] },
    matchStatus: {
      type: String,
      enum: ITEM_STATUSES,
      default: 'MATCH_FOUND',
      index: true,
    },
    studentResponses: {
      lostReporter: {
        status: { type: String, enum: ['PENDING', 'ACCEPTED', 'DECLINED'], default: 'PENDING' },
        respondedAt: { type: Date },
      },
      foundReporter: {
        status: { type: String, enum: ['PENDING', 'ACCEPTED', 'DECLINED'], default: 'PENDING' },
        respondedAt: { type: Date },
      },
    },
    adminDecision: {
      decision: {
        type: String,
        enum: ['PENDING', 'APPROVED', 'REJECTED', 'RETURNED'],
        default: 'PENDING',
      },
      reason: { type: String, maxlength: 800 },
      decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
      decidedAt: { type: Date },
    },
  },
  { timestamps: true }
);

// Unique constraint guarantees no duplicate match records for the same report pair
MatchSchema.index({ lostReportId: 1, foundReportId: 1 }, { unique: true });
MatchSchema.index({ matchStatus: 1, similarityScore: -1, createdAt: -1 });

export const Match = mongoose.models.Match || mongoose.model<IMatch>('Match', MatchSchema);
