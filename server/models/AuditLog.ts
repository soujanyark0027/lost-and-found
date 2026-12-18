import mongoose, { type Document, Schema, type Types } from 'mongoose';

export interface IAuditLog extends Document {
  actorUserId: Types.ObjectId;
  actorRole: 'STUDENT' | 'ADMIN' | 'SYSTEM';
  action: string;
  targetType: 'REPORT' | 'MATCH' | 'CLAIM' | 'USER' | 'SYSTEM' | 'ABUSE_REPORT';
  targetId: string;
  timestamp: Date;
  metadata?: Record<string, unknown>;
}

const AuditLogSchema = new Schema<IAuditLog>({
  actorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  actorRole: { type: String, enum: ['STUDENT', 'ADMIN', 'SYSTEM'], required: true },
  action: { type: String, required: true, maxlength: 120, index: true },
  targetType: {
    type: String,
    enum: ['REPORT', 'MATCH', 'CLAIM', 'USER', 'SYSTEM', 'ABUSE_REPORT'],
    required: true,
    index: true,
  },
  targetId: { type: String, required: true, maxlength: 120 },
  timestamp: { type: Date, default: Date.now, index: true },
  metadata: { type: Schema.Types.Mixed, default: {} },
});

AuditLogSchema.index({ timestamp: -1 });

export const AuditLog =
  mongoose.models.AuditLog || mongoose.model<IAuditLog>('AuditLog', AuditLogSchema);
