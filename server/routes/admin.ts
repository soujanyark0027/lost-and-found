import { Router } from 'express';
import { z } from 'zod';
import { ITEM_STATUSES, REPORT_TYPES } from '../../shared/constants.ts';
import { getStore } from '../db/index.ts';
import { requireAuth, requireRole } from '../middleware/auth.ts';
import { HttpError } from '../middleware/errorHandler.ts';
import { recordAuditLog } from '../services/audit.ts';

const router = Router();

router.use(requireAuth, requireRole('ADMIN'));

router.get('/stats', async (_req, res, next) => {
  try {
    const store = getStore();
    const [
      totalStudents,
      totalLostReports,
      totalFoundReports,
      totalMatches,
      pendingVerifications,
      verifiedClaims,
      returnedItems,
      openAbuseReports,
    ] = await Promise.all([
      store.countUsers({ role: 'STUDENT' }),
      store.countReports({ reportType: 'LOST' }),
      store.countReports({ reportType: 'FOUND' }),
      store.countMatches({}),
      store.countMatches({ statuses: ['VERIFICATION_PENDING', 'UNDER_ADMIN_REVIEW'] }),
      store.countClaims({ claimStatus: 'VERIFIED' }),
      store.countMatches({ statuses: ['RETURNED'] }),
      store.countOpenAbuseReports(),
    ]);

    res.json({
      stats: {
        totalStudents,
        totalLostReports,
        totalFoundReports,
        totalMatches,
        pendingVerifications,
        verifiedClaims,
        returnedItems,
        openAbuseReports,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/reports', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 15)));

    const reportType =
      typeof req.query.reportType === 'string' &&
      (REPORT_TYPES as readonly string[]).includes(req.query.reportType)
        ? req.query.reportType
        : undefined;
    const status =
      typeof req.query.status === 'string' &&
      (ITEM_STATUSES as readonly string[]).includes(req.query.status)
        ? req.query.status
        : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;

    const { reports, total } = await getStore().listAdminReports({
      reportType,
      status,
      search,
      page,
      limit,
    });

    res.json({
      reports: reports.map((r) => ({
        id: r.id,
        reportType: r.reportType,
        itemName: r.itemName,
        category: r.category,
        colour: r.colour,
        location: r.location,
        date: r.date,
        status: r.status,
        hasImage: Boolean(r.privateImageReference),
        flagReason: r.flagReason,
        reporter: r.reporter || null,
        createdAt: r.createdAt,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/reports/:id', async (req, res, next) => {
  try {
    const report = await getStore().findReportById(req.params.id, {
      includePrivate: true,
      populateUser: true,
    });

    if (!report) throw new HttpError(404, 'Report not found.');

    await recordAuditLog({
      actorUserId: req.authUser!.id,
      actorRole: 'ADMIN',
      action: 'ADMIN_INSPECT_REPORT',
      targetType: 'REPORT',
      targetId: report.id,
    });

    res.json({
      report: {
        id: report.id,
        reportType: report.reportType,
        itemName: report.itemName,
        category: report.category,
        description: report.description,
        colour: report.colour,
        location: report.location,
        date: report.date,
        approximateTime: report.approximateTime,
        hasImage: Boolean(report.privateImageReference),
        imageUrl: report.privateImageReference ? `/api/reports/${report.id}/image` : null,
        imageMetadata: report.imageMetadata,
        privateDistinguishingFeatures: report.privateDistinguishingFeatures,
        status: report.status,
        flagReason: report.flagReason,
        reporter: report.reporter || null,
        createdAt: report.createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

const updateReportStatusSchema = z.object({
  status: z.enum(ITEM_STATUSES),
  flagReason: z.string().trim().max(500).optional(),
});

router.patch('/reports/:id/status', async (req, res, next) => {
  try {
    const parsed = updateReportStatusSchema.parse(req.body);
    const store = getStore();
    const report = await store.findReportById(req.params.id);
    if (!report) throw new HttpError(404, 'Report not found.');

    const previousStatus = report.status;
    await store.updateReportById(report.id, {
      status: parsed.status,
      flagReason: parsed.flagReason !== undefined ? parsed.flagReason : report.flagReason,
    });

    await recordAuditLog({
      actorUserId: req.authUser!.id,
      actorRole: 'ADMIN',
      action: 'ADMIN_UPDATE_REPORT_STATUS',
      targetType: 'REPORT',
      targetId: report.id,
      metadata: { previousStatus, nextStatus: parsed.status },
    });

    res.json({ message: 'Report status updated.', status: parsed.status });
  } catch (err) {
    next(err);
  }
});

router.get('/matches', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 15)));
    const status =
      typeof req.query.status === 'string' &&
      (ITEM_STATUSES as readonly string[]).includes(req.query.status)
        ? req.query.status
        : undefined;

    const store = getStore();
    const { matches, total } = await store.listAdminMatches({ status, page, limit });
    const claims = await store.findClaimsByMatchIds(matches.map((m) => m.id));
    const claimMap = new Map(claims.map((c) => [c.matchId, c]));

    res.json({
      matches: matches.map((m) => {
        const claim = claimMap.get(m.id);
        return {
          id: m.id,
          similarityScore: m.similarityScore,
          confidenceBand: m.confidenceBand,
          scoreBreakdown: m.scoreBreakdown,
          matchStatus: m.matchStatus,
          studentResponses: m.studentResponses,
          adminDecision: m.adminDecision,
          lostReport: m.lostReport
            ? {
                id: m.lostReport.id,
                itemName: m.lostReport.itemName,
                category: m.lostReport.category,
                colour: m.lostReport.colour,
                location: m.lostReport.location,
                date: m.lostReport.date,
                reporterName: m.lostUser?.name,
              }
            : null,
          foundReport: m.foundReport
            ? {
                id: m.foundReport.id,
                itemName: m.foundReport.itemName,
                category: m.foundReport.category,
                colour: m.foundReport.colour,
                location: m.foundReport.location,
                date: m.foundReport.date,
                reporterName: m.foundUser?.name,
              }
            : null,
          claimSummary: claim
            ? {
                claimStatus: claim.claimStatus,
                verificationComparisonScore: claim.verificationComparisonScore,
              }
            : null,
          createdAt: m.createdAt,
        };
      }),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/matches/:id', async (req, res, next) => {
  try {
    const store = getStore();
    const match = await store.findMatchById(req.params.id, {
      populateReports: true,
      includePrivate: true,
      populateUsers: true,
    });

    if (!match) throw new HttpError(404, 'Match not found.');

    const claim = await store.findClaimByMatchId(match.id, true);

    await recordAuditLog({
      actorUserId: req.authUser!.id,
      actorRole: 'ADMIN',
      action: 'ADMIN_INSPECT_MATCH_VERIFICATION',
      targetType: 'MATCH',
      targetId: match.id,
    });

    res.json({
      match: {
        id: match.id,
        similarityScore: match.similarityScore,
        confidenceBand: match.confidenceBand,
        scoreBreakdown: match.scoreBreakdown,
        matchHighlights: match.matchHighlights,
        matchStatus: match.matchStatus,
        studentResponses: match.studentResponses,
        adminDecision: match.adminDecision,
        lostUser: match.lostUser,
        foundUser: match.foundUser,
        lostReport: match.lostReport
          ? {
              ...match.lostReport,
              imageUrl: match.lostReport.privateImageReference
                ? `/api/reports/${match.lostReport.id}/image`
                : null,
            }
          : null,
        foundReport: match.foundReport
          ? {
              ...match.foundReport,
              imageUrl: match.foundReport.privateImageReference
                ? `/api/reports/${match.foundReport.id}/image`
                : null,
            }
          : null,
        claim: claim
          ? {
              id: claim.id,
              claimStatus: claim.claimStatus,
              verificationResponse: claim.verificationResponse,
              finderAdditionalNote: claim.finderAdditionalNote,
              verificationComparisonScore: claim.verificationComparisonScore,
              adminNotes: claim.adminNotes,
              reviewedAt: claim.reviewedAt,
            }
          : null,
      },
    });
  } catch (err) {
    next(err);
  }
});

const adminDecisionSchema = z.object({
  decision: z.enum(['VERIFIED', 'REJECTED', 'RETURNED']),
  reason: z.string().trim().min(4, 'Provide a clear decision reason (min 4 characters).').max(800),
  markFalseClaim: z.boolean().optional(),
});

router.post('/matches/:id/decision', async (req, res, next) => {
  try {
    const parsed = adminDecisionSchema.parse(req.body);
    const store = getStore();
    const match = await store.findMatchById(req.params.id);
    if (!match) throw new HttpError(404, 'Match not found.');

    const decisionMapped =
      parsed.decision === 'VERIFIED'
        ? 'APPROVED'
        : parsed.decision === 'RETURNED'
          ? 'RETURNED'
          : 'REJECTED';

    const adminDecision = {
      decision: decisionMapped as 'APPROVED' | 'RETURNED' | 'REJECTED',
      reason: parsed.reason,
      decidedBy: req.authUser!.id,
      decidedAt: new Date(),
    };

    await store.updateMatchById(match.id, {
      matchStatus: parsed.decision,
      adminDecision,
    });

    await store.updateClaimByMatchId(match.id, {
      claimStatus: parsed.decision,
      adminNotes: parsed.reason,
      reviewedBy: req.authUser!.id,
      reviewedAt: new Date(),
    });

    const nextReportStatus = parsed.decision === 'REJECTED' ? 'PENDING' : parsed.decision;
    await store.updateReportsStatusMany(
      [match.lostReportId, match.foundReportId],
      nextReportStatus
    );

    if (parsed.decision === 'REJECTED' && parsed.markFalseClaim) {
      await store.incrementUserFalseClaimCount(match.lostUserId);
    }

    const statusMessage =
      parsed.decision === 'VERIFIED'
        ? 'An administrator has verified your ownership claim. Coordinate campus pickup through your Match Review page.'
        : parsed.decision === 'RETURNED'
          ? 'Your matched item case has been marked as RETURNED and completed.'
          : 'An administrator reviewed the potential match and declined the claim. Check your Match Review page for details.';

    await store.updateNotificationsByMatchId(match.id, {
      title: `Case Update: ${parsed.decision.replace('_', ' ')}`,
      message: statusMessage,
      isRead: false,
    });

    await recordAuditLog({
      actorUserId: req.authUser!.id,
      actorRole: 'ADMIN',
      action: `ADMIN_DECISION_${parsed.decision}`,
      targetType: 'MATCH',
      targetId: match.id,
      metadata: {
        reason: parsed.reason,
        markFalseClaim: Boolean(parsed.markFalseClaim),
      },
    });

    res.json({
      message: `Match decision recorded as ${parsed.decision}.`,
      matchStatus: parsed.decision,
      adminDecision,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/claims', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 15)));
    const status =
      typeof req.query.status === 'string' &&
      (ITEM_STATUSES as readonly string[]).includes(req.query.status)
        ? req.query.status
        : undefined;

    const { claims, total } = await getStore().listAdminClaims({ status, page, limit });

    res.json({
      claims: claims.map((c) => ({
        id: c.id,
        match: c.match
          ? {
              _id: c.match.id,
              similarityScore: c.match.similarityScore,
              confidenceBand: c.match.confidenceBand,
              matchStatus: c.match.matchStatus,
            }
          : null,
        claimingStudent: c.claimingStudent,
        verificationComparisonScore: c.verificationComparisonScore,
        claimStatus: c.claimStatus,
        adminNotes: c.adminNotes,
        reviewedAt: c.reviewedAt,
        createdAt: c.createdAt,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/users', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;

    const { users, total } = await getStore().listStudents({ search, page, limit });

    res.json({
      users: users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        studentId: u.studentId,
        department: u.department,
        emailVerified: u.emailVerified,
        accountStatus: u.accountStatus,
        falseClaimCount: u.falseClaimCount,
        createdAt: u.createdAt,
        lastLoginAt: u.lastLoginAt,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
});

const userStatusSchema = z.object({
  accountStatus: z.enum(['ACTIVE', 'SUSPENDED']),
  reason: z.string().trim().min(3).max(400).optional(),
});

router.patch('/users/:id/status', async (req, res, next) => {
  try {
    const parsed = userStatusSchema.parse(req.body);
    const store = getStore();
    const target = await store.findUserById(req.params.id);
    if (!target) throw new HttpError(404, 'User not found.');
    if (target.role === 'ADMIN') {
      throw new HttpError(403, 'Administrator accounts cannot be suspended via this endpoint.');
    }

    await store.updateUserById(target.id, {
      accountStatus: parsed.accountStatus,
      tokenVersion:
        parsed.accountStatus === 'SUSPENDED' ? target.tokenVersion + 1 : target.tokenVersion,
    });

    await recordAuditLog({
      actorUserId: req.authUser!.id,
      actorRole: 'ADMIN',
      action: `USER_${parsed.accountStatus}`,
      targetType: 'USER',
      targetId: target.id,
      metadata: { reason: parsed.reason || 'Administrative review' },
    });

    res.json({
      message: `Student account status set to ${parsed.accountStatus}.`,
      accountStatus: parsed.accountStatus,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/abuse-reports', async (_req, res, next) => {
  try {
    const reports = await getStore().listAbuseReports();
    res.json({
      abuseReports: reports.map((a) => ({
        id: a.id,
        reporter: a.reporter,
        matchId: a.matchId || null,
        reason: a.reason,
        details: a.details,
        status: a.status,
        adminResolutionNotes: a.adminResolutionNotes,
        createdAt: a.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/abuse-reports/:id', async (req, res, next) => {
  try {
    const parsed = z
      .object({
        status: z.enum(['REVIEWED', 'DISMISSED']),
        adminResolutionNotes: z.string().trim().min(3).max(800),
      })
      .parse(req.body);

    const updated = await getStore().updateAbuseReportById(req.params.id, {
      status: parsed.status,
      adminResolutionNotes: parsed.adminResolutionNotes,
      reviewedBy: req.authUser!.id,
    });
    if (!updated) throw new HttpError(404, 'Abuse report not found.');

    await recordAuditLog({
      actorUserId: req.authUser!.id,
      actorRole: 'ADMIN',
      action: `ABUSE_REPORT_${parsed.status}`,
      targetType: 'ABUSE_REPORT',
      targetId: updated.id,
    });

    res.json({ message: 'Abuse report updated.', status: updated.status });
  } catch (err) {
    next(err);
  }
});

router.get('/audit-logs', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 25)));

    const { logs, total } = await getStore().listAuditLogs({ page, limit });

    res.json({
      logs,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
