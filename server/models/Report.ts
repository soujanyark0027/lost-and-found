import mongoose, { type Document, Schema, type Types } from 'mongoose';
import { ITEM_CATEGORIES, ITEM_STATUSES, REPORT_TYPES } from '../../shared/constants.ts';

export interface IImageMetadata {
  analyzed: boolean;
  objectType?: string;
  primaryColors: string[];
  brandOrModelHints?: string;
  material?: string;
  distinctiveVisualPatterns?: string;
  errorNote?: string;
  analyzedAt?: Date;
}

export interface IReport extends Document {
  userId: Types.ObjectId;
  reportType: 'LOST' | 'FOUND';
  itemName: string;
  category: string;
  description: string;
  colour: string;
  location: string;
  date: Date;
  approximateTime?: string;
  privateImageReference?: string | null;
  imageMetadata?: IImageMetadata;
  privateDistinguishingFeatures: string;
  status: (typeof ITEM_STATUSES)[number];
  duplicateSignature: string;
  flagReason?: string;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ReportSchema = new Schema<IReport>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reportType: { type: String, enum: REPORT_TYPES, required: true, index: true },
    itemName: { type: String, required: true, trim: true, minlength: 2, maxlength: 140 },
    category: { type: String, enum: ITEM_CATEGORIES, required: true, index: true },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 2000 },
    colour: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    location: { type: String, required: true, trim: true, minlength: 2, maxlength: 140 },
    date: { type: Date, required: true, index: true },
    approximateTime: { type: String, trim: true, maxlength: 40 },
    privateImageReference: { type: String, default: null },
    imageMetadata: {
      analyzed: { type: Boolean, default: false },
      objectType: { type: String, maxlength: 120 },
      primaryColors: { type: [String], default: [] },
      brandOrModelHints: { type: String, maxlength: 120 },
      material: { type: String, maxlength: 100 },
      distinctiveVisualPatterns: { type: String, maxlength: 240 },
      errorNote: { type: String, maxlength: 240 },
      analyzedAt: { type: Date },
    },
    privateDistinguishingFeatures: {
      type: String,
      required: true,
      trim: true,
      minlength: 4,
      maxlength: 1200,
      select: false,
    },
    status: {
      type: String,
      enum: ITEM_STATUSES,
      default: 'PENDING',
      index: true,
    },
    duplicateSignature: { type: String, required: true, index: true },
    flagReason: { type: String, maxlength: 500 },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
      index: true,
    },
  },
  { timestamps: true }
);

ReportSchema.index({ reportType: 1, status: 1, category: 1, date: -1 });
ReportSchema.index({ userId: 1, createdAt: -1 });
ReportSchema.index({ userId: 1, duplicateSignature: 1, createdAt: -1 });

export const Report = mongoose.models.Report || mongoose.model<IReport>('Report', ReportSchema);
