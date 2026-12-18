import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { ConfidenceBand, ItemStatus, ReportType, UserRole } from '../../shared/constants.ts';
import type { IImageMetadata } from '../models/Report.ts';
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

function genId(): string {
  return crypto.randomBytes(12).toString('hex');
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toIso(d?: Date | string | null): string | null {
  if (!d) return null;
  return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

function fromIso(s: unknown): Date {
  return typeof s === 'string' && s ? new Date(s) : new Date();
}

function fromIsoOpt(s: unknown): Date | undefined {
  return typeof s === 'string' && s ? new Date(s) : undefined;
}

export class SqliteStore implements DataStore {
  mode = 'local-sqlite' as const;
  private db: DatabaseSync;

  constructor(dbPath?: string) {
    const resolved =
      dbPath || path.resolve(process.cwd(), 'storage', 'findit.sqlite');
    if (resolved !== ':memory:') {
      fs.mkdirSync(path.dirname(resolved), { recursive: true });
    }
    this.db = new DatabaseSync(resolved);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  private initSchema() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        studentId TEXT,
        department TEXT,
        passwordHash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'STUDENT',
        emailVerified INTEGER NOT NULL DEFAULT 0,
        emailVerificationTokenHash TEXT,
        emailVerificationExpires TEXT,
        passwordResetTokenHash TEXT,
        passwordResetExpires TEXT,
        accountStatus TEXT NOT NULL DEFAULT 'ACTIVE',
        tokenVersion INTEGER NOT NULL DEFAULT 1,
        failedLoginAttempts INTEGER NOT NULL DEFAULT 0,
        lockUntil TEXT,
        falseClaimCount INTEGER NOT NULL DEFAULT 0,
        lastLoginAt TEXT,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_users_role_status ON users(role, accountStatus);

      CREATE TABLE IF NOT EXISTS reports (
        id TEXT PRIMARY KEY,
        userId TEXT NOT NULL,
        reportType TEXT NOT NULL,
        itemName TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL,
        colour TEXT NOT NULL,
        location TEXT NOT NULL,
        date TEXT NOT NULL,
        approximateTime TEXT,
        privateImageReference TEXT,
        imageMetadataJson TEXT,
        privateDistinguishingFeatures TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING',
        duplicateSignature TEXT NOT NULL,
        flagReason TEXT,
        expiresAt TEXT NOT NULL,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL,
        FOREIGN KEY (userId) REFERENCES users(id)
      );
      CREATE INDEX IF NOT EXISTS idx_reports_user ON reports(userId, createdAt DESC);
      CREATE INDEX IF NOT EXISTS idx_reports_candidates ON reports(reportType, status, category, date DESC);
      CREATE INDEX IF NOT EXISTS idx_reports_dup ON reports(userId, duplicateSignature, createdAt DESC);

      CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY,
        lostReportId TEXT NOT NULL,
        foundReportId TEXT NOT NULL,
        lostUserId TEXT NOT NULL,
        foundUserId TEXT NOT NULL,
        similarityScore INTEGER NOT NULL,
        confidenceBand TEXT NOT NULL,
        scoreBreakdownJson TEXT NOT NULL,
        matchHighlightsJson TEXT NOT NULL,
        matchStatus TEXT NOT NULL DEFAULT 'MATCH_FOUND',
        studentResponsesJson TEXT NOT NULL,
        adminDecisionJson TEXT NOT NULL,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL,
        UNIQUE(lostReportId, foundReportId),
        FOREIGN KEY (lostReportId) REFERENCES reports(id),
        FOREIGN KEY (foundReportId) REFERENCES reports(id)
      );
      CREATE INDEX IF NOT EXISTS idx_matches_users ON matches(lostUserId, foundUserId, createdAt DESC);
      CREATE INDEX IF NOT EXISTS idx_matches_status ON matches(matchStatus, similarityScore DESC);

      CREATE TABLE IF NOT EXISTS claims (
        id TEXT PRIMARY KEY,
        matchId TEXT NOT NULL UNIQUE,
        claimingStudentId TEXT NOT NULL,
        verificationResponse TEXT NOT NULL,
        finderAdditionalNote TEXT,
        verificationComparisonScore INTEGER NOT NULL DEFAULT 0,
        claimStatus TEXT NOT NULL DEFAULT 'UNDER_ADMIN_REVIEW',
        adminNotes TEXT,
        reviewedBy TEXT,
        reviewedAt TEXT,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL,
        FOREIGN KEY (matchId) REFERENCES matches(id)
      );
      CREATE INDEX IF NOT EXISTS idx_claims_status ON claims(claimStatus, createdAt DESC);

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        recipientUserId TEXT NOT NULL,
        matchId TEXT NOT NULL,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        isRead INTEGER NOT NULL DEFAULT 0,
        createdAt TEXT NOT NULL,
        UNIQUE(recipientUserId, matchId),
        FOREIGN KEY (recipientUserId) REFERENCES users(id),
        FOREIGN KEY (matchId) REFERENCES matches(id)
      );
      CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(recipientUserId, isRead, createdAt DESC);

      CREATE TABLE IF NOT EXISTS abuse_reports (
        id TEXT PRIMARY KEY,
        reporterUserId TEXT NOT NULL,
        matchId TEXT,
        targetReportId TEXT,
        reason TEXT NOT NULL,
        details TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'OPEN',
        adminResolutionNotes TEXT,
        reviewedBy TEXT,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        actorUserId TEXT NOT NULL,
        actorRole TEXT NOT NULL,
        action TEXT NOT NULL,
        targetType TEXT NOT NULL,
        targetId TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        metadataJson TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit_logs(timestamp DESC);

      CREATE TABLE IF NOT EXISTS chat_messages (
        id TEXT PRIMARY KEY,
        matchId TEXT NOT NULL,
        senderUserId TEXT NOT NULL,
        body TEXT NOT NULL,
        createdAt TEXT NOT NULL,
        FOREIGN KEY (matchId) REFERENCES matches(id) ON DELETE CASCADE,
        FOREIGN KEY (senderUserId) REFERENCES users(id)
      );
      CREATE INDEX IF NOT EXISTS idx_chat_match_created ON chat_messages(matchId, createdAt ASC);

      CREATE TABLE IF NOT EXISTS match_jobs (
        id TEXT PRIMARY KEY,
        reportId TEXT NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'PENDING',
        attempts INTEGER NOT NULL DEFAULT 0,
        lastError TEXT,
        nextRunAt TEXT NOT NULL,
        createdAt TEXT NOT NULL,
        updatedAt TEXT NOT NULL
      );
    `);
  }

  private mapUser(row: Record<string, unknown>, includeSecrets = false): UserRecord {
    const user: UserRecord = {
      id: String(row.id),
      name: String(row.name),
      email: String(row.email),
      studentId: row.studentId ? String(row.studentId) : undefined,
      department: row.department ? String(row.department) : undefined,
      role: row.role as UserRole,
      emailVerified: Boolean(row.emailVerified),
      accountStatus: row.accountStatus as 'ACTIVE' | 'SUSPENDED',
      tokenVersion: Number(row.tokenVersion),
      failedLoginAttempts: Number(row.failedLoginAttempts || 0),
      lockUntil: fromIsoOpt(row.lockUntil),
      falseClaimCount: Number(row.falseClaimCount || 0),
      lastLoginAt: fromIsoOpt(row.lastLoginAt),
      createdAt: fromIso(row.createdAt),
      updatedAt: fromIso(row.updatedAt),
    };
    if (includeSecrets) {
      user.passwordHash = String(row.passwordHash);
      user.emailVerificationTokenHash = row.emailVerificationTokenHash
        ? String(row.emailVerificationTokenHash)
        : undefined;
      user.emailVerificationExpires = fromIsoOpt(row.emailVerificationExpires);
      user.passwordResetTokenHash = row.passwordResetTokenHash
        ? String(row.passwordResetTokenHash)
        : undefined;
      user.passwordResetExpires = fromIsoOpt(row.passwordResetExpires);
    }
    return user;
  }

  private mapReport(row: Record<string, unknown>, includePrivate = false): ReportRecord {
    const rep: ReportRecord = {
      id: String(row.id),
      userId: String(row.userId),
      reportType: row.reportType as ReportType,
      itemName: String(row.itemName),
      category: String(row.category),
      description: String(row.description),
      colour: String(row.colour),
      location: String(row.location),
      date: fromIso(row.date),
      approximateTime: row.approximateTime ? String(row.approximateTime) : undefined,
      privateImageReference: row.privateImageReference ? String(row.privateImageReference) : null,
      imageMetadata: parseJson<IImageMetadata | undefined>(row.imageMetadataJson, undefined),
      status: row.status as ItemStatus,
      duplicateSignature: String(row.duplicateSignature),
      flagReason: row.flagReason ? String(row.flagReason) : undefined,
      expiresAt: fromIso(row.expiresAt),
      createdAt: fromIso(row.createdAt),
      updatedAt: fromIso(row.updatedAt),
    };
    if (includePrivate) {
      rep.privateDistinguishingFeatures = String(row.privateDistinguishingFeatures);
    }
    return rep;
  }

  private mapMatch(row: Record<string, unknown>): MatchRecord {
    return {
      id: String(row.id),
      lostReportId: String(row.lostReportId),
      foundReportId: String(row.foundReportId),
      lostUserId: String(row.lostUserId),
      foundUserId: String(row.foundUserId),
      similarityScore: Number(row.similarityScore),
      confidenceBand: row.confidenceBand as ConfidenceBand,
      scoreBreakdown: parseJson(row.scoreBreakdownJson, {
        nameAndCategory: 0,
        description: 0,
        colour: 0,
        location: 0,
        dateTime: 0,
        imageAttributes: null,
      }),
      matchHighlights: parseJson<string[]>(row.matchHighlightsJson, []),
      matchStatus: row.matchStatus as ItemStatus,
      studentResponses: parseJson(row.studentResponsesJson, {
        lostReporter: { status: 'PENDING' },
        foundReporter: { status: 'PENDING' },
      }),
      adminDecision: parseJson(row.adminDecisionJson, { decision: 'PENDING' }),
      createdAt: fromIso(row.createdAt),
      updatedAt: fromIso(row.updatedAt),
    };
  }

  private mapClaim(row: Record<string, unknown>, includeSecrets = false): ClaimRecord {
    const c: ClaimRecord = {
      id: String(row.id),
      matchId: String(row.matchId),
      claimingStudentId: String(row.claimingStudentId),
      verificationComparisonScore: Number(row.verificationComparisonScore || 0),
      claimStatus: row.claimStatus as ItemStatus,
      adminNotes: row.adminNotes ? String(row.adminNotes) : undefined,
      reviewedBy: row.reviewedBy ? String(row.reviewedBy) : undefined,
      reviewedAt: fromIsoOpt(row.reviewedAt),
      createdAt: fromIso(row.createdAt),
      updatedAt: fromIso(row.updatedAt),
    };
    if (includeSecrets) {
      c.verificationResponse = String(row.verificationResponse);
      c.finderAdditionalNote = row.finderAdditionalNote
        ? String(row.finderAdditionalNote)
        : undefined;
    }
    return c;
  }

  async countUsers(filter?: { role?: UserRole }): Promise<number> {
    if (filter?.role) {
      const row = this.db
        .prepare('SELECT COUNT(*) as cnt FROM users WHERE role = ?')
        .get(filter.role) as { cnt: number };
      return row.cnt;
    }
    const row = this.db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
    return row.cnt;
  }

  async findUserByEmail(email: string, includeSecrets = false): Promise<UserRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(email.toLowerCase()) as Record<string, unknown> | undefined;
    return row ? this.mapUser(row, includeSecrets) : null;
  }

  async findUserById(id: string, includeSecrets = false): Promise<UserRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapUser(row, includeSecrets) : null;
  }

  async findUserByVerificationTokenHash(hash: string): Promise<UserRecord | null> {
    const now = new Date().toISOString();
    const row = this.db
      .prepare(
        'SELECT * FROM users WHERE emailVerificationTokenHash = ? AND emailVerificationExpires > ?'
      )
      .get(hash, now) as Record<string, unknown> | undefined;
    return row ? this.mapUser(row, true) : null;
  }

  async findUserByResetTokenHash(hash: string): Promise<UserRecord | null> {
    const now = new Date().toISOString();
    const row = this.db
      .prepare('SELECT * FROM users WHERE passwordResetTokenHash = ? AND passwordResetExpires > ?')
      .get(hash, now) as Record<string, unknown> | undefined;
    return row ? this.mapUser(row, true) : null;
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
    const id = genId();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO users (id, name, email, studentId, department, passwordHash, role, emailVerified, emailVerificationTokenHash, emailVerificationExpires, accountStatus, tokenVersion, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.name,
        input.email.toLowerCase(),
        input.studentId || null,
        input.department || null,
        input.passwordHash,
        input.role,
        input.emailVerified ? 1 : 0,
        input.emailVerificationTokenHash || null,
        toIso(input.emailVerificationExpires),
        input.accountStatus,
        input.tokenVersion,
        now,
        now
      );
    return (await this.findUserById(id, true))!;
  }

  async updateUserById(id: string, updates: Partial<UserRecord>): Promise<UserRecord | null> {
    const existing = await this.findUserById(id, true);
    if (!existing) return null;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE users SET
          name = ?, studentId = ?, department = ?, passwordHash = ?, role = ?,
          emailVerified = ?, emailVerificationTokenHash = ?, emailVerificationExpires = ?,
          passwordResetTokenHash = ?, passwordResetExpires = ?,
          accountStatus = ?, tokenVersion = ?, failedLoginAttempts = ?,
          lockUntil = ?, falseClaimCount = ?, lastLoginAt = ?, updatedAt = ?
         WHERE id = ?`
      )
      .run(
        updates.name ?? existing.name,
        updates.studentId !== undefined ? updates.studentId || null : existing.studentId || null,
        updates.department !== undefined ? updates.department || null : existing.department || null,
        updates.passwordHash ?? existing.passwordHash!,
        updates.role ?? existing.role,
        (updates.emailVerified ?? existing.emailVerified) ? 1 : 0,
        'emailVerificationTokenHash' in updates
          ? updates.emailVerificationTokenHash || null
          : existing.emailVerificationTokenHash || null,
        'emailVerificationExpires' in updates
          ? toIso(updates.emailVerificationExpires)
          : toIso(existing.emailVerificationExpires),
        'passwordResetTokenHash' in updates
          ? updates.passwordResetTokenHash || null
          : existing.passwordResetTokenHash || null,
        'passwordResetExpires' in updates
          ? toIso(updates.passwordResetExpires)
          : toIso(existing.passwordResetExpires),
        updates.accountStatus ?? existing.accountStatus,
        updates.tokenVersion ?? existing.tokenVersion,
        updates.failedLoginAttempts ?? existing.failedLoginAttempts,
        'lockUntil' in updates ? toIso(updates.lockUntil) : toIso(existing.lockUntil),
        updates.falseClaimCount ?? existing.falseClaimCount,
        'lastLoginAt' in updates ? toIso(updates.lastLoginAt) : toIso(existing.lastLoginAt),
        now,
        id
      );
    return this.findUserById(id, true);
  }

  async incrementUserTokenVersion(id: string): Promise<void> {
    this.db
      .prepare('UPDATE users SET tokenVersion = tokenVersion + 1, updatedAt = ? WHERE id = ?')
      .run(new Date().toISOString(), id);
  }

  async incrementUserFalseClaimCount(id: string): Promise<void> {
    this.db
      .prepare('UPDATE users SET falseClaimCount = falseClaimCount + 1, updatedAt = ? WHERE id = ?')
      .run(new Date().toISOString(), id);
  }

  async listStudents(opts: { search?: string; page: number; limit: number }) {
    const offset = (opts.page - 1) * opts.limit;
    let where = "role = 'STUDENT'";
    const params: (string | number)[] = [];
    if (opts.search?.trim()) {
      const q = `%${opts.search.trim().toLowerCase()}%`;
      where += ' AND (LOWER(name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(COALESCE(studentId, "")) LIKE ?)';
      params.push(q, q, q);
    }
    const countRow = this.db
      .prepare(`SELECT COUNT(*) as cnt FROM users WHERE ${where}`)
      .get(...params) as { cnt: number };
    const rows = this.db
      .prepare(`SELECT * FROM users WHERE ${where} ORDER BY createdAt DESC LIMIT ? OFFSET ?`)
      .all(...params, opts.limit, offset) as Record<string, unknown>[];
    return { users: rows.map((r) => this.mapUser(r, false)), total: countRow.cnt };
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
    const id = genId();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO reports (id, userId, reportType, itemName, category, description, colour, location, date, approximateTime, privateImageReference, privateDistinguishingFeatures, status, duplicateSignature, expiresAt, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.userId,
        input.reportType,
        input.itemName,
        input.category,
        input.description,
        input.colour,
        input.location,
        input.date.toISOString(),
        input.approximateTime || null,
        input.privateImageReference || null,
        input.privateDistinguishingFeatures,
        input.status,
        input.duplicateSignature,
        input.expiresAt.toISOString(),
        now,
        now
      );
    return (await this.findReportById(id, { includePrivate: true }))!;
  }

  async findReportById(
    id: string,
    opts?: { includePrivate?: boolean; populateUser?: boolean }
  ): Promise<ReportRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM reports WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    const rep = this.mapReport(row, Boolean(opts?.includePrivate));
    if (opts?.populateUser) {
      const user = await this.findUserById(rep.userId);
      rep.reporter = user
        ? {
            id: user.id,
            name: user.name,
            email: user.email,
            studentId: user.studentId,
            department: user.department,
            accountStatus: user.accountStatus,
          }
        : null;
    }
    return rep;
  }

  async findActiveDuplicateReport(
    userId: string,
    duplicateSignature: string,
    sinceDate: Date
  ): Promise<ReportRecord | null> {
    const row = this.db
      .prepare(
        `SELECT * FROM reports
         WHERE userId = ? AND duplicateSignature = ?
           AND status NOT IN ('CLOSED', 'REJECTED', 'EXPIRED')
           AND createdAt > ?
         LIMIT 1`
      )
      .get(userId, duplicateSignature, sinceDate.toISOString()) as
      | Record<string, unknown>
      | undefined;
    return row ? this.mapReport(row, false) : null;
  }

  async listStudentReports(
    userId: string,
    opts: { reportType?: string; status?: string; search?: string; page: number; limit: number }
  ) {
    const offset = (opts.page - 1) * opts.limit;
    let where = 'userId = ?';
    const params: (string | number)[] = [userId];
    if (opts.reportType) {
      where += ' AND reportType = ?';
      params.push(opts.reportType);
    }
    if (opts.status) {
      where += ' AND status = ?';
      params.push(opts.status);
    }
    if (opts.search?.trim()) {
      const q = `%${opts.search.trim().toLowerCase()}%`;
      where += ' AND (LOWER(itemName) LIKE ? OR LOWER(location) LIKE ? OR LOWER(category) LIKE ?)';
      params.push(q, q, q);
    }
    const countRow = this.db
      .prepare(`SELECT COUNT(*) as cnt FROM reports WHERE ${where}`)
      .get(...params) as { cnt: number };
    const rows = this.db
      .prepare(`SELECT * FROM reports WHERE ${where} ORDER BY createdAt DESC LIMIT ? OFFSET ?`)
      .all(...params, opts.limit, offset) as Record<string, unknown>[];
    return { reports: rows.map((r) => this.mapReport(r, false)), total: countRow.cnt };
  }

  async listAdminReports(opts: {
    reportType?: string;
    status?: string;
    search?: string;
    page: number;
    limit: number;
  }) {
    const offset = (opts.page - 1) * opts.limit;
    let where = '1 = 1';
    const params: (string | number)[] = [];
    if (opts.reportType) {
      where += ' AND reportType = ?';
      params.push(opts.reportType);
    }
    if (opts.status) {
      where += ' AND status = ?';
      params.push(opts.status);
    }
    if (opts.search?.trim()) {
      const q = `%${opts.search.trim().toLowerCase()}%`;
      where += ' AND (LOWER(itemName) LIKE ? OR LOWER(location) LIKE ? OR LOWER(category) LIKE ?)';
      params.push(q, q, q);
    }
    const countRow = this.db
      .prepare(`SELECT COUNT(*) as cnt FROM reports WHERE ${where}`)
      .get(...params) as { cnt: number };
    const rows = this.db
      .prepare(`SELECT * FROM reports WHERE ${where} ORDER BY createdAt DESC LIMIT ? OFFSET ?`)
      .all(...params, opts.limit, offset) as Record<string, unknown>[];

    const reports: ReportRecord[] = [];
    for (const r of rows) {
      const rep = this.mapReport(r, false);
      const u = await this.findUserById(rep.userId);
      rep.reporter = u
        ? { id: u.id, name: u.name, email: u.email, studentId: u.studentId }
        : null;
      reports.push(rep);
    }
    return { reports, total: countRow.cnt };
  }

  async updateReportById(
    id: string,
    updates: Partial<ReportRecord>
  ): Promise<ReportRecord | null> {
    const existing = await this.findReportById(id, { includePrivate: true });
    if (!existing) return null;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE reports SET status = ?, flagReason = ?, imageMetadataJson = ?, updatedAt = ? WHERE id = ?`
      )
      .run(
        updates.status ?? existing.status,
        'flagReason' in updates ? updates.flagReason || null : existing.flagReason || null,
        updates.imageMetadata
          ? JSON.stringify(updates.imageMetadata)
          : existing.imageMetadata
            ? JSON.stringify(existing.imageMetadata)
            : null,
        now,
        id
      );
    return this.findReportById(id, { includePrivate: false });
  }

  async updateReportsStatusMany(
    ids: string[],
    nextStatus: ItemStatus,
    onlyIfCurrentStatusIn?: ItemStatus[]
  ): Promise<void> {
    if (ids.length === 0) return;
    const now = new Date().toISOString();
    const idPlaceholders = ids.map(() => '?').join(',');
    if (onlyIfCurrentStatusIn && onlyIfCurrentStatusIn.length > 0) {
      const statusPlaceholders = onlyIfCurrentStatusIn.map(() => '?').join(',');
      this.db
        .prepare(
          `UPDATE reports SET status = ?, updatedAt = ? WHERE id IN (${idPlaceholders}) AND status IN (${statusPlaceholders})`
        )
        .run(nextStatus, now, ...ids, ...onlyIfCurrentStatusIn);
    } else {
      this.db
        .prepare(`UPDATE reports SET status = ?, updatedAt = ? WHERE id IN (${idPlaceholders})`)
        .run(nextStatus, now, ...ids);
    }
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
    const statusPlaceholders = opts.activeStatuses.map(() => '?').join(',');
    const rows = this.db
      .prepare(
        `SELECT * FROM reports
         WHERE reportType = ?
           AND status IN (${statusPlaceholders})
           AND category = ?
           AND userId != ?
           AND expiresAt > ?
           AND date >= ? AND date <= ?
         ORDER BY date DESC
         LIMIT ?`
      )
      .all(
        opts.oppositeType,
        ...opts.activeStatuses,
        opts.category,
        opts.excludeUserId,
        new Date().toISOString(),
        opts.dateMin.toISOString(),
        opts.dateMax.toISOString(),
        opts.limit
      ) as Record<string, unknown>[];
    return rows.map((r) => this.mapReport(r, false));
  }

  async expireReportsBefore(now: Date): Promise<void> {
    this.db
      .prepare(
        `UPDATE reports SET status = 'EXPIRED', updatedAt = ? WHERE status IN ('PENDING', 'MATCH_FOUND') AND expiresAt < ?`
      )
      .run(now.toISOString(), now.toISOString());
  }

  async countReports(filter?: {
    userId?: string;
    reportType?: ReportType;
    statuses?: ItemStatus[];
  }): Promise<number> {
    let where = '1 = 1';
    const params: string[] = [];
    if (filter?.userId) {
      where += ' AND userId = ?';
      params.push(filter.userId);
    }
    if (filter?.reportType) {
      where += ' AND reportType = ?';
      params.push(filter.reportType);
    }
    if (filter?.statuses && filter.statuses.length > 0) {
      where += ` AND status IN (${filter.statuses.map(() => '?').join(',')})`;
      params.push(...filter.statuses);
    }
    const row = this.db
      .prepare(`SELECT COUNT(*) as cnt FROM reports WHERE ${where}`)
      .get(...params) as { cnt: number };
    return row.cnt;
  }

  async findMatchByPair(lostReportId: string, foundReportId: string): Promise<MatchRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM matches WHERE lostReportId = ? AND foundReportId = ?')
      .get(lostReportId, foundReportId) as Record<string, unknown> | undefined;
    return row ? this.mapMatch(row) : null;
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
    const id = genId();
    const now = new Date().toISOString();
    const defaultResponses = {
      lostReporter: { status: 'PENDING' },
      foundReporter: { status: 'PENDING' },
    };
    const defaultDecision = { decision: 'PENDING' };
    this.db
      .prepare(
        `INSERT INTO matches (id, lostReportId, foundReportId, lostUserId, foundUserId, similarityScore, confidenceBand, scoreBreakdownJson, matchHighlightsJson, matchStatus, studentResponsesJson, adminDecisionJson, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.lostReportId,
        input.foundReportId,
        input.lostUserId,
        input.foundUserId,
        input.similarityScore,
        input.confidenceBand,
        JSON.stringify(input.scoreBreakdown),
        JSON.stringify(input.matchHighlights),
        input.matchStatus,
        JSON.stringify(defaultResponses),
        JSON.stringify(defaultDecision),
        now,
        now
      );
    return (await this.findMatchById(id))!;
  }

  async findMatchById(
    id: string,
    opts?: { populateReports?: boolean; includePrivate?: boolean; populateUsers?: boolean }
  ): Promise<MatchRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM matches WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    const match = this.mapMatch(row);
    if (opts?.populateReports) {
      match.lostReport = await this.findReportById(match.lostReportId, {
        includePrivate: opts.includePrivate,
      });
      match.foundReport = await this.findReportById(match.foundReportId, {
        includePrivate: opts.includePrivate,
      });
    }
    if (opts?.populateUsers) {
      match.lostUser = await this.findUserById(match.lostUserId);
      match.foundUser = await this.findUserById(match.foundUserId);
    }
    return match;
  }

  async listParticipantMatches(userId: string, opts: { page: number; limit: number }) {
    const offset = (opts.page - 1) * opts.limit;
    const countRow = this.db
      .prepare('SELECT COUNT(*) as cnt FROM matches WHERE lostUserId = ? OR foundUserId = ?')
      .get(userId, userId) as { cnt: number };
    const rows = this.db
      .prepare(
        'SELECT * FROM matches WHERE lostUserId = ? OR foundUserId = ? ORDER BY createdAt DESC LIMIT ? OFFSET ?'
      )
      .all(userId, userId, opts.limit, offset) as Record<string, unknown>[];

    const matches: MatchRecord[] = [];
    for (const r of rows) {
      const m = this.mapMatch(r);
      m.lostReport = await this.findReportById(m.lostReportId);
      m.foundReport = await this.findReportById(m.foundReportId);
      matches.push(m);
    }
    return { matches, total: countRow.cnt };
  }

  async listAdminMatches(opts: { status?: string; page: number; limit: number }) {
    const offset = (opts.page - 1) * opts.limit;
    let where = '1 = 1';
    const params: (string | number)[] = [];
    if (opts.status) {
      where += ' AND matchStatus = ?';
      params.push(opts.status);
    }
    const countRow = this.db
      .prepare(`SELECT COUNT(*) as cnt FROM matches WHERE ${where}`)
      .get(...params) as { cnt: number };
    const rows = this.db
      .prepare(
        `SELECT * FROM matches WHERE ${where} ORDER BY similarityScore DESC, createdAt DESC LIMIT ? OFFSET ?`
      )
      .all(...params, opts.limit, offset) as Record<string, unknown>[];

    const matches: MatchRecord[] = [];
    for (const r of rows) {
      const m = this.mapMatch(r);
      m.lostReport = await this.findReportById(m.lostReportId);
      m.foundReport = await this.findReportById(m.foundReportId);
      m.lostUser = await this.findUserById(m.lostUserId);
      m.foundUser = await this.findUserById(m.foundUserId);
      matches.push(m);
    }
    return { matches, total: countRow.cnt };
  }

  async updateMatchById(id: string, updates: Partial<MatchRecord>): Promise<MatchRecord | null> {
    const existing = await this.findMatchById(id);
    if (!existing) return null;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE matches SET matchStatus = ?, studentResponsesJson = ?, adminDecisionJson = ?, updatedAt = ? WHERE id = ?`
      )
      .run(
        updates.matchStatus ?? existing.matchStatus,
        JSON.stringify(updates.studentResponses ?? existing.studentResponses),
        JSON.stringify(updates.adminDecision ?? existing.adminDecision),
        now,
        id
      );
    return this.findMatchById(id);
  }

  async countMatches(filter?: {
    participantUserId?: string;
    statuses?: ItemStatus[];
  }): Promise<number> {
    let where = '1 = 1';
    const params: string[] = [];
    if (filter?.participantUserId) {
      where += ' AND (lostUserId = ? OR foundUserId = ?)';
      params.push(filter.participantUserId, filter.participantUserId);
    }
    if (filter?.statuses && filter.statuses.length > 0) {
      where += ` AND matchStatus IN (${filter.statuses.map(() => '?').join(',')})`;
      params.push(...filter.statuses);
    }
    const row = this.db
      .prepare(`SELECT COUNT(*) as cnt FROM matches WHERE ${where}`)
      .get(...params) as { cnt: number };
    return row.cnt;
  }

  async findClaimByMatchId(matchId: string, includeSecrets = false): Promise<ClaimRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM claims WHERE matchId = ?')
      .get(matchId) as Record<string, unknown> | undefined;
    return row ? this.mapClaim(row, includeSecrets) : null;
  }

  async findClaimsByMatchIds(matchIds: string[]): Promise<ClaimRecord[]> {
    if (matchIds.length === 0) return [];
    const ph = matchIds.map(() => '?').join(',');
    const rows = this.db
      .prepare(`SELECT * FROM claims WHERE matchId IN (${ph})`)
      .all(...matchIds) as Record<string, unknown>[];
    return rows.map((r) => this.mapClaim(r, false));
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
    const existing = await this.findClaimByMatchId(matchId, true);
    const now = new Date().toISOString();
    if (existing) {
      this.db
        .prepare(
          `UPDATE claims SET claimingStudentId = ?, verificationResponse = ?, verificationComparisonScore = ?, claimStatus = ?, updatedAt = ? WHERE matchId = ?`
        )
        .run(
          input.claimingStudentId,
          input.verificationResponse,
          input.verificationComparisonScore,
          input.claimStatus,
          now,
          matchId
        );
    } else {
      this.db
        .prepare(
          `INSERT INTO claims (id, matchId, claimingStudentId, verificationResponse, verificationComparisonScore, claimStatus, createdAt, updatedAt)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          genId(),
          matchId,
          input.claimingStudentId,
          input.verificationResponse,
          input.verificationComparisonScore,
          input.claimStatus,
          now,
          now
        );
    }
    return (await this.findClaimByMatchId(matchId, false))!;
  }

  async updateClaimByMatchId(
    matchId: string,
    updates: Partial<ClaimRecord>
  ): Promise<ClaimRecord | null> {
    const existing = await this.findClaimByMatchId(matchId, true);
    if (!existing) return null;
    const now = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE claims SET finderAdditionalNote = ?, claimStatus = ?, adminNotes = ?, reviewedBy = ?, reviewedAt = ?, updatedAt = ? WHERE matchId = ?`
      )
      .run(
        updates.finderAdditionalNote ?? existing.finderAdditionalNote ?? null,
        updates.claimStatus ?? existing.claimStatus,
        updates.adminNotes ?? existing.adminNotes ?? null,
        updates.reviewedBy ?? existing.reviewedBy ?? null,
        toIso(updates.reviewedAt ?? existing.reviewedAt),
        now,
        matchId
      );
    return this.findClaimByMatchId(matchId, false);
  }

  async listAdminClaims(opts: { status?: string; page: number; limit: number }) {
    const offset = (opts.page - 1) * opts.limit;
    let where = '1 = 1';
    const params: (string | number)[] = [];
    if (opts.status) {
      where += ' AND claimStatus = ?';
      params.push(opts.status);
    }
    const countRow = this.db
      .prepare(`SELECT COUNT(*) as cnt FROM claims WHERE ${where}`)
      .get(...params) as { cnt: number };
    const rows = this.db
      .prepare(`SELECT * FROM claims WHERE ${where} ORDER BY createdAt DESC LIMIT ? OFFSET ?`)
      .all(...params, opts.limit, offset) as Record<string, unknown>[];

    const claims: ClaimRecord[] = [];
    for (const r of rows) {
      const c = this.mapClaim(r, false);
      c.claimingStudent = await this.findUserById(c.claimingStudentId);
      c.match = await this.findMatchById(c.matchId);
      claims.push(c);
    }
    return { claims, total: countRow.cnt };
  }

  async countClaims(filter?: { claimStatus?: ItemStatus }): Promise<number> {
    if (filter?.claimStatus) {
      const row = this.db
        .prepare('SELECT COUNT(*) as cnt FROM claims WHERE claimStatus = ?')
        .get(filter.claimStatus) as { cnt: number };
      return row.cnt;
    }
    const row = this.db.prepare('SELECT COUNT(*) as cnt FROM claims').get() as { cnt: number };
    return row.cnt;
  }

  async createChatMessage(input: { matchId: string; senderUserId: string; body: string }) {
    const id = genId();
    const createdAt = new Date().toISOString();
    this.db.prepare(
      'INSERT INTO chat_messages (id, matchId, senderUserId, body, createdAt) VALUES (?, ?, ?, ?, ?)'
    ).run(id, input.matchId, input.senderUserId, input.body, createdAt);
    return { id, matchId: input.matchId, senderUserId: input.senderUserId,
      body: input.body, createdAt: fromIso(createdAt) };
  }

  async listChatMessages(matchId: string, limit: number) {
    const rows = this.db.prepare(
      'SELECT * FROM chat_messages WHERE matchId = ? ORDER BY createdAt ASC LIMIT ?'
    ).all(matchId, limit) as Record<string, unknown>[];
    return rows.map((row) => ({
      id: String(row.id), matchId: String(row.matchId), senderUserId: String(row.senderUserId),
      body: String(row.body), createdAt: fromIso(row.createdAt),
    }));
  }

  async upsertNotificationUnique(input: {
    recipientUserId: string;
    matchId: string;
    title: string;
    message: string;
  }): Promise<void> {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO notifications (id, recipientUserId, matchId, title, message, isRead, createdAt)
         VALUES (?, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        genId(),
        input.recipientUserId,
        input.matchId,
        input.title,
        input.message,
        new Date().toISOString()
      );
  }

  async listUserNotifications(userId: string, opts: { page: number; limit: number }) {
    const offset = (opts.page - 1) * opts.limit;
    const totalRow = this.db
      .prepare('SELECT COUNT(*) as cnt FROM notifications WHERE recipientUserId = ?')
      .get(userId) as { cnt: number };
    const unreadRow = this.db
      .prepare('SELECT COUNT(*) as cnt FROM notifications WHERE recipientUserId = ? AND isRead = 0')
      .get(userId) as { cnt: number };
    const rows = this.db
      .prepare(
        'SELECT * FROM notifications WHERE recipientUserId = ? ORDER BY createdAt DESC LIMIT ? OFFSET ?'
      )
      .all(userId, opts.limit, offset) as Record<string, unknown>[];

    return {
      notifications: rows.map((r) => ({
        id: String(r.id),
        recipientUserId: String(r.recipientUserId),
        matchId: String(r.matchId),
        title: String(r.title),
        message: String(r.message),
        isRead: Boolean(r.isRead),
        createdAt: fromIso(r.createdAt),
      })),
      total: totalRow.cnt,
      unreadCount: unreadRow.cnt,
    };
  }

  async markNotificationRead(id: string, userId: string): Promise<NotificationRecord | null> {
    const existing = this.db
      .prepare('SELECT * FROM notifications WHERE id = ? AND recipientUserId = ?')
      .get(id, userId) as Record<string, unknown> | undefined;
    if (!existing) return null;
    this.db.prepare('UPDATE notifications SET isRead = 1 WHERE id = ?').run(id);
    return {
      id: String(existing.id),
      recipientUserId: String(existing.recipientUserId),
      matchId: String(existing.matchId),
      title: String(existing.title),
      message: String(existing.message),
      isRead: true,
      createdAt: fromIso(existing.createdAt),
    };
  }

  async markAllNotificationsRead(userId: string): Promise<void> {
    this.db
      .prepare('UPDATE notifications SET isRead = 1 WHERE recipientUserId = ? AND isRead = 0')
      .run(userId);
  }

  async updateNotificationsByMatchId(
    matchId: string,
    updates: { title: string; message: string; isRead: boolean }
  ): Promise<void> {
    this.db
      .prepare('UPDATE notifications SET title = ?, message = ?, isRead = ? WHERE matchId = ?')
      .run(updates.title, updates.message, updates.isRead ? 1 : 0, matchId);
  }

  async countUnreadNotifications(userId: string): Promise<number> {
    const row = this.db
      .prepare('SELECT COUNT(*) as cnt FROM notifications WHERE recipientUserId = ? AND isRead = 0')
      .get(userId) as { cnt: number };
    return row.cnt;
  }

  async createAbuseReport(input: {
    reporterUserId: string;
    matchId?: string;
    reason: string;
    details: string;
  }): Promise<AbuseReportRecord> {
    const id = genId();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO abuse_reports (id, reporterUserId, matchId, reason, details, status, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, 'OPEN', ?, ?)`
      )
      .run(id, input.reporterUserId, input.matchId || null, input.reason, input.details, now, now);
    return {
      id,
      reporterUserId: input.reporterUserId,
      matchId: input.matchId,
      reason: input.reason,
      details: input.details,
      status: 'OPEN',
      createdAt: new Date(now),
      updatedAt: new Date(now),
    };
  }

  async listAbuseReports(): Promise<AbuseReportRecord[]> {
    const rows = this.db
      .prepare('SELECT * FROM abuse_reports ORDER BY createdAt DESC LIMIT 50')
      .all() as Record<string, unknown>[];
    const result: AbuseReportRecord[] = [];
    for (const r of rows) {
      const reporter = await this.findUserById(String(r.reporterUserId));
      result.push({
        id: String(r.id),
        reporterUserId: String(r.reporterUserId),
        matchId: r.matchId ? String(r.matchId) : undefined,
        reason: String(r.reason),
        details: String(r.details),
        status: r.status as 'OPEN' | 'REVIEWED' | 'DISMISSED',
        adminResolutionNotes: r.adminResolutionNotes ? String(r.adminResolutionNotes) : undefined,
        reviewedBy: r.reviewedBy ? String(r.reviewedBy) : undefined,
        createdAt: fromIso(r.createdAt),
        updatedAt: fromIso(r.updatedAt),
        reporter: reporter ? { name: reporter.name, email: reporter.email } : null,
      });
    }
    return result;
  }

  async updateAbuseReportById(
    id: string,
    updates: {
      status: 'OPEN' | 'REVIEWED' | 'DISMISSED';
      adminResolutionNotes: string;
      reviewedBy: string;
    }
  ): Promise<AbuseReportRecord | null> {
    const row = this.db
      .prepare('SELECT * FROM abuse_reports WHERE id = ?')
      .get(id) as Record<string, unknown> | undefined;
    if (!row) return null;
    const now = new Date().toISOString();
    this.db
      .prepare(
        'UPDATE abuse_reports SET status = ?, adminResolutionNotes = ?, reviewedBy = ?, updatedAt = ? WHERE id = ?'
      )
      .run(updates.status, updates.adminResolutionNotes, updates.reviewedBy, now, id);
    return {
      id: String(row.id),
      reporterUserId: String(row.reporterUserId),
      matchId: row.matchId ? String(row.matchId) : undefined,
      reason: String(row.reason),
      details: String(row.details),
      status: updates.status,
      adminResolutionNotes: updates.adminResolutionNotes,
      reviewedBy: updates.reviewedBy,
      createdAt: fromIso(row.createdAt),
      updatedAt: new Date(now),
    };
  }

  async countOpenAbuseReports(): Promise<number> {
    const row = this.db
      .prepare("SELECT COUNT(*) as cnt FROM abuse_reports WHERE status = 'OPEN'")
      .get() as { cnt: number };
    return row.cnt;
  }

  async createAuditLog(input: {
    actorUserId: string;
    actorRole: 'STUDENT' | 'ADMIN' | 'SYSTEM';
    action: string;
    targetType: AuditLogRecord['targetType'];
    targetId: string;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO audit_logs (id, actorUserId, actorRole, action, targetType, targetId, timestamp, metadataJson)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        genId(),
        input.actorUserId,
        input.actorRole,
        input.action,
        input.targetType,
        input.targetId,
        new Date().toISOString(),
        JSON.stringify(input.metadata || {})
      );
  }

  async listAuditLogs(opts: { page: number; limit: number }) {
    const offset = (opts.page - 1) * opts.limit;
    const countRow = this.db
      .prepare('SELECT COUNT(*) as cnt FROM audit_logs')
      .get() as { cnt: number };
    const rows = this.db
      .prepare('SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT ? OFFSET ?')
      .all(opts.limit, offset) as Record<string, unknown>[];

    const logs: AuditLogRecord[] = [];
    for (const r of rows) {
      const actor = await this.findUserById(String(r.actorUserId));
      logs.push({
        id: String(r.id),
        actorUserId: String(r.actorUserId),
        actorRole: r.actorRole as 'STUDENT' | 'ADMIN' | 'SYSTEM',
        action: String(r.action),
        targetType: r.targetType as AuditLogRecord['targetType'],
        targetId: String(r.targetId),
        timestamp: fromIso(r.timestamp),
        metadata: parseJson(r.metadataJson, {}),
        actor: actor ? { name: actor.name, email: actor.email, role: actor.role } : null,
      });
    }
    return { logs, total: countRow.cnt };
  }

  async enqueueMatchJob(reportId: string): Promise<void> {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT OR IGNORE INTO match_jobs (id, reportId, status, attempts, nextRunAt, createdAt, updatedAt)
         VALUES (?, ?, 'PENDING', 0, ?, ?, ?)`
      )
      .run(genId(), reportId, now, now, now);
  }

  async claimMatchJob(reportId: string): Promise<MatchJobRecord | null> {
    const row = this.db
      .prepare("SELECT * FROM match_jobs WHERE reportId = ? AND status IN ('PENDING', 'FAILED')")
      .get(reportId) as Record<string, unknown> | undefined;
    if (!row) return null;
    const now = new Date().toISOString();
    const nextAttempts = Number(row.attempts) + 1;
    this.db
      .prepare("UPDATE match_jobs SET status = 'PROCESSING', attempts = ?, updatedAt = ? WHERE id = ?")
      .run(nextAttempts, now, row.id as string);
    return {
      id: String(row.id),
      reportId: String(row.reportId),
      status: 'PROCESSING',
      attempts: nextAttempts,
      lastError: row.lastError ? String(row.lastError) : undefined,
      nextRunAt: fromIso(row.nextRunAt),
    };
  }

  async updateMatchJob(
    reportId: string,
    updates: { status: MatchJobRecord['status']; lastError?: string; nextRunAt?: Date }
  ): Promise<void> {
    const now = new Date().toISOString();
    this.db
      .prepare(
        'UPDATE match_jobs SET status = ?, lastError = ?, nextRunAt = ?, updatedAt = ? WHERE reportId = ?'
      )
      .run(
        updates.status,
        updates.lastError || null,
        updates.nextRunAt ? updates.nextRunAt.toISOString() : now,
        now,
        reportId
      );
  }

  async findDueMatchJobs(limit: number): Promise<MatchJobRecord[]> {
    const rows = this.db
      .prepare(
        "SELECT * FROM match_jobs WHERE status = 'PENDING' AND nextRunAt <= ? AND attempts < 5 LIMIT ?"
      )
      .all(new Date().toISOString(), limit) as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      reportId: String(r.reportId),
      status: r.status as MatchJobRecord['status'],
      attempts: Number(r.attempts),
      lastError: r.lastError ? String(r.lastError) : undefined,
      nextRunAt: fromIso(r.nextRunAt),
    }));
  }
}
