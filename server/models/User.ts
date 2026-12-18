import mongoose, { type Document, Schema } from 'mongoose';

export interface IUser extends Document {
  name: string;
  email: string;
  studentId?: string;
  department?: string;
  passwordHash: string;
  role: 'STUDENT' | 'ADMIN';
  emailVerified: boolean;
  emailVerificationTokenHash?: string;
  emailVerificationExpires?: Date;
  passwordResetTokenHash?: string;
  passwordResetExpires?: Date;
  accountStatus: 'ACTIVE' | 'SUSPENDED';
  tokenVersion: number;
  failedLoginAttempts: number;
  lockUntil?: Date;
  falseClaimCount: number;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 180,
    },
    studentId: { type: String, trim: true, maxlength: 40 },
    department: { type: String, trim: true, maxlength: 100 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['STUDENT', 'ADMIN'], default: 'STUDENT', index: true },
    emailVerified: { type: Boolean, default: false },
    emailVerificationTokenHash: { type: String, select: false },
    emailVerificationExpires: { type: Date, select: false },
    passwordResetTokenHash: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
    accountStatus: {
      type: String,
      enum: ['ACTIVE', 'SUSPENDED'],
      default: 'ACTIVE',
      index: true,
    },
    tokenVersion: { type: Number, default: 1 },
    failedLoginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date },
    falseClaimCount: { type: Number, default: 0 },
    lastLoginAt: { type: Date },
  },
  { timestamps: true }
);

UserSchema.index({ role: 1, accountStatus: 1 });

export const User = mongoose.models.User || mongoose.model<IUser>('User', UserSchema);
