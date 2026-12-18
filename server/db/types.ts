import type { ConfidenceBand, ItemStatus, ReportType, UserRole } from '../../shared/constants.ts';
import type { IImageMetadata } from '../models/Report.ts';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  studentId?: string;
  department?: string;
  passwordHash?: string;
  role: UserRole;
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

export interface ReportRecord {
  id: string;
  userId: string;
  reportType: ReportType;
  itemName: string;
  category: string;
  description: string;
  colour: string;
  location: string;
  date: Date;
  approximateTime?: string;
  privateImageReference?: string | null;
  imageMetadata?: IImageMetadata;
  privateDistinguishingFeatures?: string;
  status: ItemStatus;
  duplicateSignature: string;
  flagReason?: string;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
  reporter?: {
    id: string;
    name: string;
    email: string;
    studentId?: string;
    department?: string;
    accountStatus?: string;
  } | null;
}

export interface MatchRecord {
  id: string;
  lostReportId: string;
  foundReportId: string;
  lostUserId: string;
  foundUserId: string;
  similarityScore: number;
  confidenceBand: ConfidenceBand;
  scoreBreakdown: {
    nameAndCategory: number;
    description: number;
    colour: number;
    location: number;
    dateTime: number;
    imageAttributes: number | null;
  };
  matchHighlights: string[];
  matchStatus: ItemStatus;
  studentResponses: {
    lostReporter: { status: 'PENDING' | 'ACCEPTED' | 'DECLINED'; respondedAt?: Date };
    foundReporter: { status: 'PENDING' | 'ACCEPTED' | 'DECLINED'; respondedAt?: Date };
  };
  adminDecision: {
    decision: 'PENDING' | 'APPROVED' | 'REJECTED' | 'RETURNED';
    reason?: string;
    decidedBy?: string;
    decidedAt?: Date;
  };
  createdAt: Date;
  updatedAt: Date;
  lostReport?: ReportRecord | null;
  foundReport?: ReportRecord | null;
  lostUser?: Partial<UserRecord> | null;
  foundUser?: Partial<UserRecord> | null;
}

export interface ClaimRecord {
  id: string;
  matchId: string;
  claimingStudentId: string;
  verificationResponse?: string;
  finderAdditionalNote?: string;
  verificationComparisonScore: number;
  claimStatus: ItemStatus;
  adminNotes?: string;
  reviewedBy?: string;
  reviewedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  claimingStudent?: Partial<UserRecord> | null;
  match?: Partial<MatchRecord> | null;
}

export interface ChatMessageRecord {
  id: string;
  matchId: string;
  senderUserId: string;
  body: string;
  createdAt: Date;
  senderName?: string;
}

export interface NotificationRecord {
  id: string;
  recipientUserId: string;
  matchId: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: Date;
}

export interface AbuseReportRecord {
  id: string;
  reporterUserId: string;
  matchId?: string;
  targetReportId?: string;
  reason: string;
  details: string;
  status: 'OPEN' | 'REVIEWED' | 'DISMISSED';
  adminResolutionNotes?: string;
  reviewedBy?: string;
  createdAt: Date;
  updatedAt: Date;
  reporter?: { name: string; email: string } | null;
}

export interface AuditLogRecord {
  id: string;
  actorUserId: string;
  actorRole: 'STUDENT' | 'ADMIN' | 'SYSTEM';
  action: string;
  targetType: 'REPORT' | 'MATCH' | 'CLAIM' | 'USER' | 'SYSTEM' | 'ABUSE_REPORT';
  targetId: string;
  timestamp: Date;
  metadata?: Record<string, unknown>;
  actor?: { name: string; email: string; role: string } | null;
}

export interface MatchJobRecord {
  id: string;
  reportId: string;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  attempts: number;
  lastError?: string;
  nextRunAt: Date;
}

export interface DataStore {
  mode: 'mongodb-atlas' | 'local-sqlite';

  // Users
  countUsers(filter?: { role?: UserRole }): Promise<number>;
  findUserByEmail(email: string, includeSecrets?: boolean): Promise<UserRecord | null>;
  findUserById(id: string, includeSecrets?: boolean): Promise<UserRecord | null>;
  findUserByVerificationTokenHash(hash: string): Promise<UserRecord | null>;
  findUserByResetTokenHash(hash: string): Promise<UserRecord | null>;
  createUser(input: {
    name: string;
    email: string;
    studentId?: string;
    department?: string;
    passwordHash: string;
    role: UserRole;
    emailVerified: boolean;
    emailVerificationTokenHash?: string;
    emailVerificationExpires?: Date;
    accountStatus: 'ACTIVE' | 'SUSPENDED';
    tokenVersion: number;
  }): Promise<UserRecord>;
  updateUserById(id: string, updates: Partial<UserRecord>): Promise<UserRecord | null>;
  incrementUserTokenVersion(id: string): Promise<void>;
  incrementUserFalseClaimCount(id: string): Promise<void>;
  listStudents(opts: { search?: string; page: number; limit: number }): Promise<{
    users: UserRecord[];
    total: number;
  }>;

  // Reports
  createReport(input: {
    userId: string;
    reportType: ReportType;
    itemName: string;
    category: string;
    description: string;
    colour: string;
    location: string;
    date: Date;
    approximateTime?: string;
    privateImageReference?: string | null;
    privateDistinguishingFeatures: string;
    status: ItemStatus;
    duplicateSignature: string;
    expiresAt: Date;
  }): Promise<ReportRecord>;
  findReportById(
    id: string,
    opts?: { includePrivate?: boolean; populateUser?: boolean }
  ): Promise<ReportRecord | null>;
  findActiveDuplicateReport(
    userId: string,
    duplicateSignature: string,
    sinceDate: Date
  ): Promise<ReportRecord | null>;
  listStudentReports(
    userId: string,
    opts: { reportType?: string; status?: string; search?: string; page: number; limit: number }
  ): Promise<{ reports: ReportRecord[]; total: number }>;
  listAdminReports(opts: {
    reportType?: string;
    status?: string;
    search?: string;
    page: number;
    limit: number;
  }): Promise<{ reports: ReportRecord[]; total: number }>;
  updateReportById(id: string, updates: Partial<ReportRecord>): Promise<ReportRecord | null>;
  updateReportsStatusMany(
    ids: string[],
    nextStatus: ItemStatus,
    onlyIfCurrentStatusIn?: ItemStatus[]
  ): Promise<void>;
  findCandidateOppositeReports(opts: {
    oppositeType: ReportType;
    activeStatuses: ItemStatus[];
    category: string;
    excludeUserId: string;
    dateMin: Date;
    dateMax: Date;
    limit: number;
  }): Promise<ReportRecord[]>;
  expireReportsBefore(now: Date): Promise<void>;
  countReports(filter?: {
    userId?: string;
    reportType?: ReportType;
    statuses?: ItemStatus[];
  }): Promise<number>;

  // Matches
  findMatchByPair(lostReportId: string, foundReportId: string): Promise<MatchRecord | null>;
  createMatch(input: {
    lostReportId: string;
    foundReportId: string;
    lostUserId: string;
    foundUserId: string;
    similarityScore: number;
    confidenceBand: ConfidenceBand;
    scoreBreakdown: MatchRecord['scoreBreakdown'];
    matchHighlights: string[];
    matchStatus: ItemStatus;
  }): Promise<MatchRecord>;
  findMatchById(
    id: string,
    opts?: { populateReports?: boolean; includePrivate?: boolean; populateUsers?: boolean }
  ): Promise<MatchRecord | null>;
  listParticipantMatches(
    userId: string,
    opts: { page: number; limit: number }
  ): Promise<{ matches: MatchRecord[]; total: number }>;
  listAdminMatches(opts: { status?: string; page: number; limit: number }): Promise<{
    matches: MatchRecord[];
    total: number;
  }>;
  updateMatchById(id: string, updates: Partial<MatchRecord>): Promise<MatchRecord | null>;
  countMatches(filter?: {
    participantUserId?: string;
    statuses?: ItemStatus[];
  }): Promise<number>;

  // Claims
  findClaimByMatchId(matchId: string, includeSecrets?: boolean): Promise<ClaimRecord | null>;
  findClaimsByMatchIds(matchIds: string[]): Promise<ClaimRecord[]>;
  upsertClaimByMatchId(
    matchId: string,
    input: {
      claimingStudentId: string;
      verificationResponse: string;
      verificationComparisonScore: number;
      claimStatus: ItemStatus;
    }
  ): Promise<ClaimRecord>;
  updateClaimByMatchId(matchId: string, updates: Partial<ClaimRecord>): Promise<ClaimRecord | null>;
  listAdminClaims(opts: { status?: string; page: number; limit: number }): Promise<{
    claims: ClaimRecord[];
    total: number;
  }>;
  countClaims(filter?: { claimStatus?: ItemStatus }): Promise<number>;

  // Chat
  createChatMessage(input: {
    matchId: string;
    senderUserId: string;
    body: string;
  }): Promise<ChatMessageRecord>;
  listChatMessages(matchId: string, limit: number): Promise<ChatMessageRecord[]>;

  // Notifications
  upsertNotificationUnique(input: {
    recipientUserId: string;
    matchId: string;
    title: string;
    message: string;
  }): Promise<void>;
  listUserNotifications(
    userId: string,
    opts: { page: number; limit: number }
  ): Promise<{ notifications: NotificationRecord[]; total: number; unreadCount: number }>;
  markNotificationRead(id: string, userId: string): Promise<NotificationRecord | null>;
  markAllNotificationsRead(userId: string): Promise<void>;
  updateNotificationsByMatchId(
    matchId: string,
    updates: { title: string; message: string; isRead: boolean }
  ): Promise<void>;
  countUnreadNotifications(userId: string): Promise<number>;

  // Abuse Reports
  createAbuseReport(input: {
    reporterUserId: string;
    matchId?: string;
    reason: string;
    details: string;
  }): Promise<AbuseReportRecord>;
  listAbuseReports(): Promise<AbuseReportRecord[]>;
  updateAbuseReportById(
    id: string,
    updates: {
      status: 'OPEN' | 'REVIEWED' | 'DISMISSED';
      adminResolutionNotes: string;
      reviewedBy: string;
    }
  ): Promise<AbuseReportRecord | null>;
  countOpenAbuseReports(): Promise<number>;

  // Audit Logs
  createAuditLog(input: {
    actorUserId: string;
    actorRole: 'STUDENT' | 'ADMIN' | 'SYSTEM';
    action: string;
    targetType: AuditLogRecord['targetType'];
    targetId: string;
    metadata?: Record<string, unknown>;
  }): Promise<void>;
  listAuditLogs(opts: { page: number; limit: number }): Promise<{
    logs: AuditLogRecord[];
    total: number;
  }>;

  // Match Jobs
  enqueueMatchJob(reportId: string): Promise<void>;
  claimMatchJob(reportId: string): Promise<MatchJobRecord | null>;
  updateMatchJob(
    reportId: string,
    updates: { status: MatchJobRecord['status']; lastError?: string; nextRunAt?: Date }
  ): Promise<void>;
  findDueMatchJobs(limit: number): Promise<MatchJobRecord[]>;
}
