import mongoose, { type Document, Schema, type Types } from 'mongoose';

export interface IChatMessage extends Document {
  matchId: Types.ObjectId;
  senderUserId: Types.ObjectId;
  body: string;
  createdAt: Date;
}

const ChatMessageSchema = new Schema<IChatMessage>({
  matchId: { type: Schema.Types.ObjectId, ref: 'Match', required: true, index: true },
  senderUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  body: { type: String, required: true, maxlength: 2000 },
}, { timestamps: { createdAt: true, updatedAt: false } });

ChatMessageSchema.index({ matchId: 1, createdAt: 1 });
export const ChatMessage = mongoose.models.ChatMessage ||
  mongoose.model<IChatMessage>('ChatMessage', ChatMessageSchema);
