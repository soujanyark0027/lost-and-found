import { Router } from 'express';
import { z } from 'zod';
import { getStore } from '../db/index.ts';
import type { ClaimRecord, MatchRecord } from '../db/types.ts';
import { requireAuth, requireRole } from '../middleware/auth.ts';
import { HttpError } from '../middleware/errorHandler.ts';
import { recordAuditLog } from '../services/audit.ts';
import { computeTfIdfCosineBatch, computeTokenJaccard } from '../services/tfidf.ts';

const router = Router();

function buildSanitizedParticipantMatch(
  match: MatchRecord,
  userId: string,
  claim?: ClaimRecord | null
) {
  const isLostReporter = match.lostUserId === userId;
  const ownReport = isLostReporter ? match.lostReport : match.foundReport;

  // NEVER expose the opposite student's name, email, full description, private features, or image
  return {
    id: match.id,
    ownRole: isLostReporter ? 'LOST_REPORTER' : 'FOUND_REPORTER',
    ownReport: ownReport
      ? {
          id: ownReport.id,
          reportType: ownReport.reportType,
          itemName: ownReport.itemName,
          category: ownReport.category,
          colour: ownReport.colour,
          location: ownReport.location,
          date: ownReport.date,
          status: ownReport.status,
        }
      : null,
    similarityScore: match.similarityScore,
    confidenceBand: match.confidenceBand,
    matchHighlights: match.matchHighlights,
    matchStatus: match.matchStatus,
    studentResponses: {
      ownResponse: isLostReporter
        ? match.studentResponses.lostReporter
        : match.studentResponses.foundReporter,
      otherPartyResponded: isLostReporter
        ? match.studentResponses.foundReporter.status !== 'PENDING'
        : match.studentResponses.lostReporter.status !== 'PENDING',
      otherPartyStatus: isLostReporter
        ? match.studentResponses.foundReporter.status
        : match.studentResponses.lostReporter.status,
    },
    claim: claim
      ? {
          claimStatus: claim.claimStatus,
          updatedAt: claim.updatedAt,
          adminNotes: claim.adminNotes,
        }
      : null,
    adminDecision: {
      decision: match.adminDecision.decision,
      reason: match.adminDecision.reason,
      decidedAt: match.adminDecision.decidedAt,
    },
    createdAt: match.createdAt,
    updatedAt: match.updatedAt,
  };
}

router.get('/', requireAuth, requireRole('STUDENT'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 12)));
    const store = getStore();

    const { matches, total } = await store.listParticipantMatches(req.authUser!.id, {
      page,
      limit,
    });
    const claims = await store.findClaimsByMatchIds(matches.map((m) => m.id));
    const claimByMatch = new Map(claims.map((c) => [c.matchId, c]));

    res.json({
      matches: matches.map((m) =>
        buildSanitizedParticipantMatch(m, req.authUser!.id, claimByMatch.get(m.id) || null)
      ),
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

router.get('/:id', requireAuth, requireRole('STUDENT'), async (req, res, next) => {
  try {
    const store = getStore();
    const match = await store.findMatchById(req.params.id, {
      populateReports: true,
      includePrivate: false,
    });

    if (!match) {
      throw new HttpError(404, 'Match record not found.');
    }

    const userId = req.authUser!.id;
    if (match.lostUserId !== userId && match.foundUserId !== userId) {
      throw new HttpError(403, 'You are not authorized to view this match.');
    }

    const claim = await store.findClaimByMatchId(match.id, false);
    res.json({
      match: buildSanitizedParticipantMatch(match, userId, claim),
    });
  } catch (err) {
    next(err);
  }
});

const respondSchema = z.object({
  decision: z.enum(['ACCEPTED', 'DECLINED']),
});

router.post('/:id/respond', requireAuth, requireRole('STUDENT'), async (req, res, next) => {
  try {
    const parsed = respondSchema.parse(req.body);
    const store = getStore();
    const match = await store.findMatchById(req.params.id);
    if (!match) throw new HttpError(404, 'Match record not found.');

    const userId = req.authUser!.id;
    const isLost = match.lostUserId === userId;
    const isFound = match.foundUserId === userId;

    if (!isLost && !isFound) {
      throw new HttpError(403, 'You are not a participant in this match.');
    }

    if (['VERIFIED', 'RETURNED', 'REJECTED', 'CLOSED'].includes(match.matchStatus)) {
      throw new HttpError(400, 'This match has already reached a final administrative status.');
    }

    const nextResponses = { ...match.studentResponses };
    if (isLost) {
      nextResponses.lostReporter = { status: parsed.decision, respondedAt: new Date() };
    } else {
      nextResponses.foundReporter = { status: parsed.decision, respondedAt: new Date() };
    }

    let nextStatus = match.matchStatus;
    if (parsed.decision === 'DECLINED') {
      nextStatus = 'CLOSED';
    } else if (match.matchStatus === 'MATCH_FOUND') {
      nextStatus = 'VERIFICATION_PENDING';
    }

    await store.updateMatchById(match.id, {
      studentResponses: nextResponses,
      matchStatus: nextStatus,
    });

    if (parsed.decision === 'ACCEPTED') {
      await store.updateReportsStatusMany(
        [match.lostReportId, match.foundReportId],
        'VERIFICATION_PENDING',
        ['PENDING', 'MATCH_FOUND']
      );
    }

    await recordAuditLog({
      actorUserId: userId,
      actorRole: 'STUDENT',
      action: `MATCH_PARTICIPATION_${parsed.decision}`,
      targetType: 'MATCH',
      targetId: match.id,
    });

    res.json({
      message:
        parsed.decision === 'ACCEPTED'
          ? 'Participation confirmed. Complete ownership verification to submit for administrator review.'
          : 'You declined this potential match.',
      matchStatus: nextStatus,
      studentResponses: nextResponses,
    });
  } catch (err) {
    next(err);
  }
});

const claimSchema = z.object({
  verificationResponse: z
    .string()
    .trim()
    .min(5, 'Please provide specific identifying details (minimum 5 characters).')
    .max(1500),
});

router.post('/:id/claim', requireAuth, requireRole('STUDENT'), async (req, res, next) => {
  try {
    const parsed = claimSchema.parse(req.body);
    const store = getStore();
    const match = await store.findMatchById(req.params.id);
    if (!match) throw new HttpError(404, 'Match record not found.');

    const userId = req.authUser!.id;
    if (match.lostUserId !== userId) {
      throw new HttpError(403, 'Only the lost-item reporter may submit an ownership claim.');
    }

    if (['VERIFIED', 'RETURNED', 'REJECTED', 'CLOSED'].includes(match.matchStatus)) {
      throw new HttpError(400, 'This match is closed or already decided by an administrator.');
    }

    const [lostReport, foundReport] = await Promise.all([
      store.findReportById(match.lostReportId, { includePrivate: true }),
      store.findReportById(match.foundReportId, { includePrivate: true }),
    ]);

    if (!lostReport || !foundReport) {
      throw new HttpError(404, 'Associated reports could not be located.');
    }

    const referenceTexts = [
      lostReport.privateDistinguishingFeatures || '',
      foundReport.privateDistinguishingFeatures || '',
    ].filter(Boolean);

    const cosineScores = computeTfIdfCosineBatch(parsed.verificationResponse, referenceTexts);
    const jaccardScores = referenceTexts.map((txt) =>
      computeTokenJaccard(parsed.verificationResponse, txt)
    );
    const combinedScores = referenceTexts.map(
      (_, idx) => 0.65 * (cosineScores[idx] || 0) + 0.35 * (jaccardScores[idx] || 0)
    );

    const comparisonScore = Math.round(
      Math.min(100, Math.max(0, Math.max(...combinedScores, 0) * 100))
    );

    const nextResponses = { ...match.studentResponses };
    if (nextResponses.lostReporter.status === 'PENDING') {
      nextResponses.lostReporter = { status: 'ACCEPTED', respondedAt: new Date() };
    }

    const claim = await store.upsertClaimByMatchId(match.id, {
      claimingStudentId: userId,
      verificationResponse: parsed.verificationResponse,
      verificationComparisonScore: comparisonScore,
      claimStatus: 'UNDER_ADMIN_REVIEW',
    });

    await store.updateMatchById(match.id, {
      studentResponses: nextResponses,
      matchStatus: 'UNDER_ADMIN_REVIEW',
    });

    await store.updateReportsStatusMany(
      [match.lostReportId, match.foundReportId],
      'UNDER_ADMIN_REVIEW'
    );

    await recordAuditLog({
      actorUserId: userId,
      actorRole: 'STUDENT',
      action: 'OWNERSHIP_CLAIM_SUBMITTED',
      targetType: 'CLAIM',
      targetId: claim.id,
      metadata: { matchId: match.id },
    });

    res.json({
      message:
        'Your ownership verification details have been securely submitted for campus administrator review.',
      claimStatus: claim.claimStatus,
      matchStatus: 'UNDER_ADMIN_REVIEW',
    });
  } catch (err) {
    next(err);
  }
});

const finderNoteSchema = z.object({
  finderAdditionalNote: z
    .string()
    .trim()
    .min(4, 'Please enter a brief confirmation note for the administrator.')
    .max(1000),
});

router.post('/:id/finder-confirm', requireAuth, requireRole('STUDENT'), async (req, res, next) => {
  try {
    const parsed = finderNoteSchema.parse(req.body);
    const store = getStore();
    const match = await store.findMatchById(req.params.id);
    if (!match) throw new HttpError(404, 'Match record not found.');

    const userId = req.authUser!.id;
    if (match.foundUserId !== userId) {
      throw new HttpError(403, 'Only the found-item reporter may submit a finder confirmation.');
    }

    const nextResponses = {
      ...match.studentResponses,
      foundReporter: { status: 'ACCEPTED' as const, respondedAt: new Date() },
    };
    const nextStatus =
      match.matchStatus === 'MATCH_FOUND' ? 'VERIFICATION_PENDING' : match.matchStatus;

    await store.updateMatchById(match.id, {
      studentResponses: nextResponses,
      matchStatus: nextStatus,
    });

    await store.updateClaimByMatchId(match.id, {
      finderAdditionalNote: parsed.finderAdditionalNote,
    });

    await recordAuditLog({
      actorUserId: userId,
      actorRole: 'STUDENT',
      action: 'FINDER_CONFIRMATION_SUBMITTED',
      targetType: 'MATCH',
      targetId: match.id,
    });

    res.json({
      message: 'Your finder confirmation has been recorded for administrator review.',
      matchStatus: nextStatus,
    });
  } catch (err) {
    next(err);
  }
});

const abuseSchema = z.object({
  reason: z.string().trim().min(3, 'Reason is required.').max(120),
  details: z.string().trim().min(10, 'Please describe the concern (min 10 characters).').max(1000),
});

router.post('/:id/report-abuse', requireAuth, requireRole('STUDENT'), async (req, res, next) => {
  try {
    const parsed = abuseSchema.parse(req.body);
    const store = getStore();
    const match = await store.findMatchById(req.params.id);
    if (!match) throw new HttpError(404, 'Match record not found.');

    const userId = req.authUser!.id;
    if (match.lostUserId !== userId && match.foundUserId !== userId) {
      throw new HttpError(403, 'Not authorized for this match.');
    }

    const abuse = await store.createAbuseReport({
      reporterUserId: userId,
      matchId: match.id,
      reason: parsed.reason,
      details: parsed.details,
    });

    await recordAuditLog({
      actorUserId: userId,
      actorRole: 'STUDENT',
      action: 'ABUSE_REPORT_FILED',
      targetType: 'ABUSE_REPORT',
      targetId: abuse.id,
      metadata: { matchId: match.id },
    });

    res.status(201).json({
      message: 'Your concern has been reported to the campus administrator team.',
    });
  } catch (err) {
    next(err);
  }
});

export default router;
