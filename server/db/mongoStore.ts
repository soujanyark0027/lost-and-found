import type { ConfidenceBand, ItemStatus, ReportType, UserRole } from '../../shared/constants.ts';
import { AbuseReport, type IAbuseReport } from '../models/AbuseReport.ts';
import { AuditLog, type IAuditLog } from '../models/AuditLog.ts';
import { Claim, type IClaim } from '../models/Claim.ts';
import { ChatMessage } from '../models/ChatMessage.ts';
import { Match, type IMatch } from '../models/Match.ts';
import { MatchJob, type IMatchJob } from '../models/MatchJob.ts';
import { Notification, type INotification } from '../models/Notification.ts';
import { Report, type IReport } from '../models/Report.ts';
import { User, type IUser } from '../models/User.ts';
import type {
  AbuseReportRecord,
  AuditLogRecord,
  ClaimRecord,
  DataStore,
  MatchJobRecord,
  MatchRecord,
  NotificationRecord,
  ReportRecord,
  UserRecord,
} from './types.ts';

function mapMongoUser(doc: IUser, includeSecrets = false): UserRecord {
  const user: UserRecord = {
    id: String(doc._id),
    name: doc.name,
    email: doc.email,
    studentId: doc.studentId,
    department: doc.department,
    role: doc.role,
    emailVerified: doc.emailVerified,
    accountStatus: doc.accountStatus,
    tokenVersion: doc.tokenVersion,
    failedLoginAttempts: doc.failedLoginAttempts || 0,
    lockUntil: doc.lockUntil,
    falseClaimCount: doc.falseClaimCount || 0,
    lastLoginAt: doc.lastLoginAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
  if (includeSecrets) {
    user.passwordHash = doc.passwordHash;
    user.emailVerificationTokenHash = doc.emailVerificationTokenHash;
    user.emailVerificationExpires = doc.emailVerificationExpires;
    user.passwordResetTokenHash = doc.passwordResetTokenHash;
    user.passwordResetExpires = doc.passwordResetExpires;
  }
  return user;
}

function mapMongoReport(doc: IReport, includePrivate = false): ReportRecord {
  const rawUser = doc.userId as unknown;
  let reporter: ReportRecord['reporter'] = undefined;
  let userIdStr = String(doc.userId);
  if (rawUser && typeof rawUser === 'object' && '_id' in rawUser) {
    const u = rawUser as {
      _id: unknown;
      name: string;
      email: string;
      studentId?: string;
      department?: string;
      accountStatus?: string;
    };
    userIdStr = String(u._id);
    reporter = {
      id: userIdStr,
      name: u.name,
      email: u.email,
      studentId: u.studentId,
      department: u.department,
      accountStatus: u.accountStatus,
    };
  }
  const rep: ReportRecord = {
    id: String(doc._id),
    userId: userIdStr,
    reportType: doc.reportType,
    itemName: doc.itemName,
    category: doc.category,
    description: doc.description,
    colour: doc.colour,
    location: doc.location,
    date: doc.date,
    approximateTime: doc.approximateTime,
    privateImageReference: doc.privateImageReference ?? null,
    imageMetadata: doc.imageMetadata,
    status: doc.status,
    duplicateSignature: doc.duplicateSignature,
    flagReason: doc.flagReason,
    expiresAt: doc.expiresAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    reporter,
  };
  if (includePrivate) {
    rep.privateDistinguishingFeatures = doc.privateDistinguishingFeatures;
  }
  return rep;
}

function mapMongoMatch(doc: IMatch, includePrivate = false): MatchRecord {
  const rawLostRep = doc.lostReportId as unknown;
  const rawFoundRep = doc.foundReportId as unknown;
  const rawLostUsr = doc.lostUserId as unknown;
  const rawFoundUsr = doc.foundUserId as unknown;

  const isPopLost = Boolean(rawLostRep && typeof rawLostRep === 'object' && 'itemName' in rawLostRep);
  const isPopFound = Boolean(rawFoundRep && typeof rawFoundRep === 'object' && 'itemName' in rawFoundRep);
  const isPopLostU = Boolean(rawLostUsr && typeof rawLostUsr === 'object' && 'email' in rawLostUsr);
  const isPopFoundU = Boolean(rawFoundUsr && typeof rawFoundUsr === 'object' && 'email' in rawFoundUsr);

  return {
    id: String(doc._id),
    lostReportId: isPopLost ? String((rawLostRep as IReport)._id) : String(doc.lostReportId),
    foundReportId: isPopFound ? String((rawFoundRep as IReport)._id) : String(doc.foundReportId),
    lostUserId: isPopLostU ? String((rawLostUsr as IUser)._id) : String(doc.lostUserId),
    foundUserId: isPopFoundU ? String((rawFoundUsr as IUser)._id) : String(doc.foundUserId),
    similarityScore: doc.similarityScore,
    confidenceBand: doc.confidenceBand,
    scoreBreakdown: doc.scoreBreakdown,
    matchHighlights: doc.matchHighlights,
    matchStatus: doc.matchStatus,
    studentResponses: doc.studentResponses,
    adminDecision: {
      decision: doc.adminDecision.decision,
      reason: doc.adminDecision.reason,
      decidedBy: doc.adminDecision.decidedBy ? String(doc.adminDecision.decidedBy) : undefined,
      decidedAt: doc.adminDecision.decidedAt,
    },
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    lostReport: isPopLost ? mapMongoReport(rawLostRep as IReport, includePrivate) : undefined,
    foundReport: isPopFound ? mapMongoReport(rawFoundRep as IReport, includePrivate) : undefined,
    lostUser: isPopLostU ? mapMongoUser(rawLostUsr as IUser, false) : undefined,
    foundUser: isPopFoundU ? mapMongoUser(rawFoundUsr as IUser, false) : undefined,
  };
}

function mapMongoClaim(doc: IClaim, includeSecrets = false): ClaimRecord {
  const rawUser = doc.claimingStudentId as unknown;
  const rawMatch = doc.matchId as unknown;
  const isPopU = Boolean(rawUser && typeof rawUser === 'object' && 'email' in rawUser);
  const isPopM = Boolean(rawMatch && typeof rawMatch === 'object' && 'similarityScore' in rawMatch);

  const c: ClaimRecord = {
    id: String(doc._id),
    matchId: isPopM ? String((rawMatch as IMatch)._id) : String(doc.matchId),
    claimingStudentId: isPopU ? String((rawUser as IUser)._id) : String(doc.claimingStudentId),
    verificationComparisonScore: doc.verificationComparisonScore,
    claimStatus: doc.claimStatus,
    adminNotes: doc.adminNotes,
    reviewedBy: doc.reviewedBy ? String(doc.reviewedBy) : undefined,
    reviewedAt: doc.reviewedAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    claimingStudent: isPopU ? mapMongoUser(rawUser as IUser, false) : undefined,
    match: isPopM ? mapMongoMatch(rawMatch as IMatch, false) : undefined,
  };
  if (includeSecrets) {
    c.verificationResponse = doc.verificationResponse;
    c.finderAdditionalNote = doc.finderAdditionalNote;
  }
  return c;
}

export class MongoStore implements DataStore {
  mode = 'mongodb-atlas' as const;

  async countUsers(filter?: { role?: UserRole }): Promise<number> {
    return User.countDocuments(filter?.role ? { role: filter.role } : {});
  }

  async findUserByEmail(email: string, includeSecrets = false): Promise<UserRecord | null> {
    const q = User.findOne({ email: email.toLowerCase() });
    if (includeSecrets) {
      q.select('+passwordHash +emailVerificationTokenHash +emailVerificationExpires +passwordResetTokenHash +passwordResetExpires');
    }
    const doc = await q.exec();
    return doc ? mapMongoUser(doc, includeSecrets) : null;
  }

  async findUserById(id: string, includeSecrets = false): Promise<UserRecord | null> {
    const q = User.findById(id);
    if (includeSecrets) {
      q.select('+passwordHash +emailVerificationTokenHash +emailVerificationExpires +passwordResetTokenHash +passwordResetExpires');
    }
    const doc = await q.exec();
    return doc ? mapMongoUser(doc, includeSecrets) : null;
  }

  async findUserByVerificationTokenHash(hash: string): Promise<UserRecord | null> {
    const doc = await User.findOne({
      emailVerificationTokenHash: hash,
      emailVerificationExpires: { $gt: new Date() },
    })
      .select('+emailVerificationTokenHash +emailVerificationExpires')
      .exec();
    return doc ? mapMongoUser(doc, true) : null;
  }

  async findUserByResetTokenHash(hash: string): Promise<UserRecord | null> {
    const doc = await User.findOne({
      passwordResetTokenHash: hash,
      passwordResetExpires: { $gt: new Date() },
    })
      .select('+passwordResetTokenHash +passwordResetExpires')
      .exec();
    return doc ? mapMongoUser(doc, true) : null;
  }

  async createUser(input: {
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
  }): Promise<UserRecord> {
    const doc = await User.create(input);
    return mapMongoUser(doc, true);
  }

  async updateUserById(id: string, updates: Partial<UserRecord>): Promise<UserRecord | null> {
    const doc = await User.findByIdAndUpdate(id, { $set: updates }, { new: true }).exec();
    return doc ? mapMongoUser(doc, false) : null;
  }

  async incrementUserTokenVersion(id: string): Promise<void> {
    await User.updateOne({ _id: id }, { $inc: { tokenVersion: 1 } });
  }

  async incrementUserFalseClaimCount(id: string): Promise<void> {
    await User.updateOne({ _id: id }, { $inc: { falseClaimCount: 1 } });
  }

  async listStudents(opts: { search?: string; page: number; limit: number }) {
    const skip = (opts.page - 1) * opts.limit;
    const filter: Record<string, unknown> = { role: 'STUDENT' };
    if (opts.search?.trim()) {
      const safeRegex = new RegExp(
        opts.search.trim().slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'i'
      );
      filter.$or = [{ name: safeRegex }, { email: safeRegex }, { studentId: safeRegex }];
    }
    const [docs, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(opts.limit).exec(),
      User.countDocuments(filter),
    ]);
    return { users: docs.map((d) => mapMongoUser(d, false)), total };
  }

  async createReport(input: {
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
  }): Promise<ReportRecord> {
    const doc = await Report.create(input);
    return mapMongoReport(doc, true);
  }

  async findReportById(
    id: string,
    opts?: { includePrivate?: boolean; populateUser?: boolean }
  ): Promise<ReportRecord | null> {
    const q = Report.findById(id);
    if (opts?.includePrivate) q.select('+privateDistinguishingFeatures');
    if (opts?.populateUser) q.populate('userId', 'name email studentId department accountStatus');
    const doc = await q.exec();
    return doc ? mapMongoReport(doc, Boolean(opts?.includePrivate)) : null;
  }

  async findActiveDuplicateReport(
    userId: string,
    duplicateSignature: string,
    sinceDate: Date
  ): Promise<ReportRecord | null> {
    const doc = await Report.findOne({
      userId,
      duplicateSignature,
      status: { $nin: ['CLOSED', 'REJECTED', 'EXPIRED'] },
      createdAt: { $gt: sinceDate },
    }).exec();
    return doc ? mapMongoReport(doc, false) : null;
  }

  async listStudentReports(
    userId: string,
    opts: { reportType?: string; status?: string; search?: string; page: number; limit: number }
  ) {
    const skip = (opts.page - 1) * opts.limit;
    const filter: Record<string, unknown> = { userId };
    if (opts.reportType) filter.reportType = opts.reportType;
    if (opts.status) filter.status = opts.status;
    if (opts.search?.trim()) {
      const safeRegex = new RegExp(
        opts.search.trim().slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'i'
      );
      filter.$or = [{ itemName: safeRegex }, { location: safeRegex }, { category: safeRegex }];
    }
    const [docs, total] = await Promise.all([
      Report.find(filter).sort({ createdAt: -1 }).skip(skip).limit(opts.limit).exec(),
      Report.countDocuments(filter),
    ]);
    return { reports: docs.map((d) => mapMongoReport(d, false)), total };
  }

  async listAdminReports(opts: {
    reportType?: string;
    status?: string;
    search?: string;
    page: number;
    limit: number;
  }) {
    const skip = (opts.page - 1) * opts.limit;
    const filter: Record<string, unknown> = {};
    if (opts.reportType) filter.reportType = opts.reportType;
    if (opts.status) filter.status = opts.status;
    if (opts.search?.trim()) {
      const safeRegex = new RegExp(
        opts.search.trim().slice(0, 60).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'i'
      );
      filter.$or = [{ itemName: safeRegex }, { location: safeRegex }, { category: safeRegex }];
    }
    const [docs, total] = await Promise.all([
      Report.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(opts.limit)
        .populate('userId', 'name email studentId accountStatus')
        .exec(),
      Report.countDocuments(filter),
    ]);
    return { reports: docs.map((d) => mapMongoReport(d, false)), total };
  }

  async updateReportById(
    id: string,
    updates: Partial<ReportRecord>
  ): Promise<ReportRecord | null> {
    const doc = await Report.findByIdAndUpdate(id, { $set: updates }, { new: true }).exec();
    return doc ? mapMongoReport(doc, false) : null;
  }

  async updateReportsStatusMany(
    ids: string[],
    nextStatus: ItemStatus,
    onlyIfCurrentStatusIn?: ItemStatus[]
  ): Promise<void> {
    const filter: Record<string, unknown> = { _id: { $in: ids } };
    if (onlyIfCurrentStatusIn?.length) {
      filter.status = { $in: onlyIfCurrentStatusIn };
    }
    await Report.updateMany(filter, { $set: { status: nextStatus } });
  }

  async findCandidateOppositeReports(opts: {
    oppositeType: ReportType;
    activeStatuses: ItemStatus[];
    category: string;
    excludeUserId: string;
    dateMin: Date;
    dateMax: Date;
    limit: number;
  }): Promise<ReportRecord[]> {
    const docs = await Report.find({
      reportType: opts.oppositeType,
      status: { $in: opts.activeStatuses },
      category: opts.category,
      userId: { $ne: opts.excludeUserId },
      expiresAt: { $gt: new Date() },
      date: { $gte: opts.dateMin, $lte: opts.dateMax },
    })
      .sort({ date: -1 })
      .limit(opts.limit)
      .exec();
    return docs.map((d) => mapMongoReport(d, false));
  }

  async expireReportsBefore(now: Date): Promise<void> {
    await Report.updateMany(
      { status: { $in: ['PENDING', 'MATCH_FOUND'] }, expiresAt: { $lt: now } },
      { $set: { status: 'EXPIRED' } }
    );
  }

  async countReports(filter?: {
    userId?: string;
    reportType?: ReportType;
    statuses?: ItemStatus[];
  }): Promise<number> {
    const q: Record<string, unknown> = {};
    if (filter?.userId) q.userId = filter.userId;
    if (filter?.reportType) q.reportType = filter.reportType;
    if (filter?.statuses?.length) q.status = { $in: filter.statuses };
    return Report.countDocuments(q);
  }

  async findMatchByPair(lostReportId: string, foundReportId: string): Promise<MatchRecord | null> {
    const doc = await Match.findOne({ lostReportId, foundReportId }).exec();
    return doc ? mapMongoMatch(doc) : null;
  }

  async createMatch(input: {
    lostReportId: string;
    foundReportId: string;
    lostUserId: string;
    foundUserId: string;
    similarityScore: number;
    confidenceBand: ConfidenceBand;
    scoreBreakdown: MatchRecord['scoreBreakdown'];
    matchHighlights: string[];
    matchStatus: ItemStatus;
  }): Promise<MatchRecord> {
    const doc = await Match.create(input);
    return mapMongoMatch(doc);
  }

  async findMatchById(
    id: string,
    opts?: { populateReports?: boolean; includePrivate?: boolean; populateUsers?: boolean }
  ): Promise<MatchRecord | null> {
    const q = Match.findById(id);
    if (opts?.populateReports) {
      const sel = opts.includePrivate ? '+privateDistinguishingFeatures' : undefined;
      q.populate({ path: 'lostReportId', select: sel });
      q.populate({ path: 'foundReportId', select: sel });
    }
    if (opts?.populateUsers) {
      q.populate('lostUserId', 'name email studentId falseClaimCount accountStatus');
      q.populate('foundUserId', 'name email studentId accountStatus');
    }
    const doc = await q.exec();
    return doc ? mapMongoMatch(doc, Boolean(opts?.includePrivate)) : null;
  }

  async listParticipantMatches(userId: string, opts: { page: number; limit: number }) {
    const skip = (opts.page - 1) * opts.limit;
    const filter = { $or: [{ lostUserId: userId }, { foundUserId: userId }] };
    const [docs, total] = await Promise.all([
      Match.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(opts.limit)
        .populate('lostReportId', 'reportType itemName category colour location date status')
        .populate('foundReportId', 'reportType itemName category colour location date status')
        .exec(),
      Match.countDocuments(filter),
    ]);
    return { matches: docs.map((d) => mapMongoMatch(d, false)), total };
  }

  async listAdminMatches(opts: { status?: string; page: number; limit: number }) {
    const skip = (opts.page - 1) * opts.limit;
    const filter: Record<string, unknown> = {};
    if (opts.status) filter.matchStatus = opts.status;
    const [docs, total] = await Promise.all([
      Match.find(filter)
        .sort({ similarityScore: -1, createdAt: -1 })
        .skip(skip)
        .limit(opts.limit)
        .populate('lostReportId', 'itemName category colour location date status')
        .populate('foundReportId', 'itemName category colour location date status')
        .populate('lostUserId', 'name email')
        .populate('foundUserId', 'name email')
        .exec(),
      Match.countDocuments(filter),
    ]);
    return { matches: docs.map((d) => mapMongoMatch(d, false)), total };
  }

  async updateMatchById(id: string, updates: Partial<MatchRecord>): Promise<MatchRecord | null> {
    const doc = await Match.findByIdAndUpdate(id, { $set: updates }, { new: true }).exec();
    return doc ? mapMongoMatch(doc) : null;
  }

  async countMatches(filter?: {
    participantUserId?: string;
    statuses?: ItemStatus[];
  }): Promise<number> {
    const q: Record<string, unknown> = {};
    if (filter?.participantUserId) {
      q.$or = [
        { lostUserId: filter.participantUserId },
        { foundUserId: filter.participantUserId },
      ];
    }
    if (filter?.statuses?.length) {
      q.matchStatus = { $in: filter.statuses };
    }
    return Match.countDocuments(q);
  }

  async findClaimByMatchId(matchId: string, includeSecrets = false): Promise<ClaimRecord | null> {
    const q = Claim.findOne({ matchId });
    if (includeSecrets) q.select('+verificationResponse +finderAdditionalNote');
    const doc = await q.exec();
    return doc ? mapMongoClaim(doc, includeSecrets) : null;
  }

  async findClaimsByMatchIds(matchIds: string[]): Promise<ClaimRecord[]> {
    const docs = await Claim.find({ matchId: { $in: matchIds } }).exec();
    return docs.map((d) => mapMongoClaim(d, false));
  }

  async upsertClaimByMatchId(
    matchId: string,
    input: {
      claimingStudentId: string;
      verificationResponse: string;
      verificationComparisonScore: number;
      claimStatus: ItemStatus;
    }
  ): Promise<ClaimRecord> {
    const doc = await Claim.findOneAndUpdate(
      { matchId },
      { $set: input },
      { upsert: true, new: true }
    ).exec();
    return mapMongoClaim(doc!, false);
  }

  async updateClaimByMatchId(
    matchId: string,
    updates: Partial<ClaimRecord>
  ): Promise<ClaimRecord | null> {
    const doc = await Claim.findOneAndUpdate({ matchId }, { $set: updates }, { new: true }).exec();
    return doc ? mapMongoClaim(doc, false) : null;
  }

  async listAdminClaims(opts: { status?: string; page: number; limit: number }) {
    const skip = (opts.page - 1) * opts.limit;
    const filter: Record<string, unknown> = {};
    if (opts.status) filter.claimStatus = opts.status;
    const [docs, total] = await Promise.all([
      Claim.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(opts.limit)
        .populate('claimingStudentId', 'name email studentId falseClaimCount')
        .populate('matchId', 'similarityScore confidenceBand matchStatus')
        .exec(),
      Claim.countDocuments(filter),
    ]);
    return { claims: docs.map((d) => mapMongoClaim(d, false)), total };
  }

  async countClaims(filter?: { claimStatus?: ItemStatus }): Promise<number> {
    return Claim.countDocuments(filter?.claimStatus ? { claimStatus: filter.claimStatus } : {});
  }

  async createChatMessage(input: { matchId: string; senderUserId: string; body: string }) {
    const doc = await ChatMessage.create(input);
    return {
      id: String(doc._id), matchId: String(doc.matchId), senderUserId: String(doc.senderUserId),
      body: doc.body, createdAt: doc.createdAt,
    };
  }

  async listChatMessages(matchId: string, limit: number) {
    const docs = await ChatMessage.find({ matchId }).sort({ createdAt: 1 }).limit(limit).exec();
    return docs.map((doc) => ({
      id: String(doc._id), matchId: String(doc.matchId), senderUserId: String(doc.senderUserId),
      body: doc.body, createdAt: doc.createdAt,
    }));
  }

  async upsertNotificationUnique(input: {
    recipientUserId: string;
    matchId: string;
    title: string;
    message: string;
  }): Promise<void> {
    await Notification.updateOne(
      { recipientUserId: input.recipientUserId, matchId: input.matchId },
      { $setOnInsert: { ...input, isRead: false } },
      { upsert: true }
    );
  }

  async listUserNotifications(userId: string, opts: { page: number; limit: number }) {
    const skip = (opts.page - 1) * opts.limit;
    const filter = { recipientUserId: userId };
    const [docs, total, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(opts.limit).exec(),
      Notification.countDocuments(filter),
      Notification.countDocuments({ recipientUserId: userId, isRead: false }),
    ]);
    return {
      notifications: docs.map((n: INotification) => ({
        id: String(n._id),
        recipientUserId: String(n.recipientUserId),
        matchId: String(n.matchId),
        title: n.title,
        message: n.message,
        isRead: n.isRead,
        createdAt: n.createdAt,
      })),
      total,
      unreadCount,
    };
  }

  async markNotificationRead(id: string, userId: string): Promise<NotificationRecord | null> {
    const doc = await Notification.findOneAndUpdate(
      { _id: id, recipientUserId: userId },
      { $set: { isRead: true } },
      { new: true }
    ).exec();
    return doc
      ? {
          id: String(doc._id),
          recipientUserId: String(doc.recipientUserId),
          matchId: String(doc.matchId),
          title: doc.title,
          message: doc.message,
          isRead: doc.isRead,
          createdAt: doc.createdAt,
        }
      : null;
  }

  async markAllNotificationsRead(userId: string): Promise<void> {
    await Notification.updateMany(
      { recipientUserId: userId, isRead: false },
      { $set: { isRead: true } }
    );
  }

  async updateNotificationsByMatchId(
    matchId: string,
    updates: { title: string; message: string; isRead: boolean }
  ): Promise<void> {
    await Notification.updateMany({ matchId }, { $set: updates });
  }

  async countUnreadNotifications(userId: string): Promise<number> {
    return Notification.countDocuments({ recipientUserId: userId, isRead: false });
  }

  async createAbuseReport(input: {
    reporterUserId: string;
    matchId?: string;
    reason: string;
    details: string;
  }): Promise<AbuseReportRecord> {
    const doc = await AbuseReport.create({ ...input, status: 'OPEN' });
    return {
      id: String(doc._id),
      reporterUserId: String(doc.reporterUserId),
      matchId: doc.matchId ? String(doc.matchId) : undefined,
      reason: doc.reason,
      details: doc.details,
      status: doc.status,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }

  async listAbuseReports(): Promise<AbuseReportRecord[]> {
    const docs = await AbuseReport.find({})
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('reporterUserId', 'name email')
      .exec();
    return docs.map((d: IAbuseReport) => {
      const u = d.reporterUserId as unknown as { _id: unknown; name: string; email: string } | null;
      return {
        id: String(d._id),
        reporterUserId: u && '_id' in u ? String(u._id) : String(d.reporterUserId),
        matchId: d.matchId ? String(d.matchId) : undefined,
        reason: d.reason,
        details: d.details,
        status: d.status,
        adminResolutionNotes: d.adminResolutionNotes,
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
        reporter: u && 'name' in u ? { name: u.name, email: u.email } : null,
      };
    });
  }

  async updateAbuseReportById(
    id: string,
    updates: {
      status: 'OPEN' | 'REVIEWED' | 'DISMISSED';
      adminResolutionNotes: string;
      reviewedBy: string;
    }
  ): Promise<AbuseReportRecord | null> {
    const doc = await AbuseReport.findByIdAndUpdate(id, { $set: updates }, { new: true }).exec();
    return doc
      ? {
          id: String(doc._id),
          reporterUserId: String(doc.reporterUserId),
          matchId: doc.matchId ? String(doc.matchId) : undefined,
          reason: doc.reason,
          details: doc.details,
          status: doc.status,
          adminResolutionNotes: doc.adminResolutionNotes,
          createdAt: doc.createdAt,
          updatedAt: doc.updatedAt,
        }
      : null;
  }

  async countOpenAbuseReports(): Promise<number> {
    return AbuseReport.countDocuments({ status: 'OPEN' });
  }

  async createAuditLog(input: {
    actorUserId: string;
    actorRole: 'STUDENT' | 'ADMIN' | 'SYSTEM';
    action: string;
    targetType: AuditLogRecord['targetType'];
    targetId: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    await AuditLog.create({ ...input, timestamp: new Date() });
  }

  async listAuditLogs(opts: { page: number; limit: number }) {
    const skip = (opts.page - 1) * opts.limit;
    const [docs, total] = await Promise.all([
      AuditLog.find({})
        .sort({ timestamp: -1 })
        .skip(skip)
        .limit(opts.limit)
        .populate('actorUserId', 'name email role')
        .exec(),
      AuditLog.countDocuments({}),
    ]);
    return {
      logs: docs.map((d: IAuditLog) => {
        const u = d.actorUserId as unknown as {
          _id: unknown;
          name: string;
          email: string;
          role: string;
        } | null;
        return {
          id: String(d._id),
          actorUserId: u && '_id' in u ? String(u._id) : String(d.actorUserId),
          actorRole: d.actorRole,
          action: d.action,
          targetType: d.targetType,
          targetId: d.targetId,
          timestamp: d.timestamp,
          metadata: d.metadata,
          actor: u && 'name' in u ? { name: u.name, email: u.email, role: u.role } : null,
        };
      }),
      total,
    };
  }

  async enqueueMatchJob(reportId: string): Promise<void> {
    await MatchJob.updateOne(
      { reportId },
      { $setOnInsert: { reportId, status: 'PENDING', attempts: 0, nextRunAt: new Date() } },
      { upsert: true }
    );
  }

  async claimMatchJob(reportId: string): Promise<MatchJobRecord | null> {
    const doc = (await MatchJob.findOneAndUpdate(
      { reportId, status: { $in: ['PENDING', 'FAILED'] } },
      { $set: { status: 'PROCESSING' }, $inc: { attempts: 1 } },
      { new: true }
    ).exec()) as IMatchJob | null;
    if (!doc) return null;
    return {
      id: String(doc._id),
      reportId: String(doc.reportId),
      status: doc.status,
      attempts: doc.attempts,
      lastError: doc.lastError,
      nextRunAt: doc.nextRunAt,
    };
  }

  async updateMatchJob(
    reportId: string,
    updates: { status: MatchJobRecord['status']; lastError?: string; nextRunAt?: Date }
  ): Promise<void> {
    await MatchJob.updateOne({ reportId }, { $set: updates });
  }

  async findDueMatchJobs(limit: number): Promise<MatchJobRecord[]> {
    const docs = await MatchJob.find({
      status: 'PENDING',
      nextRunAt: { $lte: new Date() },
      attempts: { $lt: 5 },
    })
      .limit(limit)
      .exec();
    return docs.map((d) => ({
      id: String(d._id),
      reportId: String(d.reportId),
      status: d.status,
      attempts: d.attempts,
      lastError: d.lastError,
      nextRunAt: d.nextRunAt,
    }));
  }
}
