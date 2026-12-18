import mongoose, { type Document, Schema, type Types } from 'mongoose';

export interface INotification extends Document {
  recipientUserId: Types.ObjectId;
  matchId: Types.ObjectId;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    recipientUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    matchId: { type: Schema.Types.ObjectId, ref: 'Match', required: true },
    title: { type: String, required: true, maxlength: 160 },
    message: { type: String, required: true, maxlength: 600 },
    isRead: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// Prevent duplicate notifications for the same recipient and match
NotificationSchema.index({ recipientUserId: 1, matchId: 1 }, { unique: true });
NotificationSchema.index({ recipientUserId: 1, isRead: 1, createdAt: -1 });

export const Notification =
  mongoose.models.Notification || mongoose.model<INotification>('Notification', NotificationSchema);
