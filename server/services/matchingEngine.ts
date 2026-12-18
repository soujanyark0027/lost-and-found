import type { ItemStatus } from '../../shared/constants.ts';
import { env } from '../config/env.ts';
import { getStore, isDatabaseReady } from '../db/index.ts';
import type { ReportRecord } from '../db/types.ts';
import type { IImageMetadata } from '../models/Report.ts';
import {
  computeColourSimilarity,
  computeDateTimeSimilarity,
  computeLocationSimilarity,
  computeTfIdfCosineBatch,
  computeTokenJaccard,
} from './tfidf.ts';

function getConfidenceBand(score: number): 'HIGH' | 'MEDIUM' | 'LOW' {
  if (score >= 80) return 'HIGH';
  if (score >= 60) return 'MEDIUM';
  return 'LOW';
}

function computeImageMetadataSimilarity(
  metaA?: IImageMetadata,
  metaB?: IImageMetadata,
  fallbackTextA?: string,
  fallbackTextB?: string
): number | null {
  const hasA = Boolean(metaA?.analyzed);
  const hasB = Boolean(metaB?.analyzed);
  if (!hasA && !hasB) return null;

  const strA = hasA
    ? [
        metaA?.objectType,
        ...(metaA?.primaryColors || []),
        metaA?.brandOrModelHints !== 'unknown' ? metaA?.brandOrModelHints : '',
        metaA?.material,
        metaA?.distinctiveVisualPatterns,
      ]
        .filter(Boolean)
        .join(' ')
    : fallbackTextA || '';

  const strB = hasB
    ? [
        metaB?.objectType,
        ...(metaB?.primaryColors || []),
        metaB?.brandOrModelHints !== 'unknown' ? metaB?.brandOrModelHints : '',
        metaB?.material,
        metaB?.distinctiveVisualPatterns,
      ]
        .filter(Boolean)
        .join(' ')
    : fallbackTextB || '';

  if (!strA || !strB) return null;
  const [cosineScore] = computeTfIdfCosineBatch(strA, [strB]);
  const jaccard = computeTokenJaccard(strA, strB);
  return Math.min(1, 0.65 * cosineScore + 0.35 * jaccard);
}

const ACTIVE_MATCH_STATUSES: ItemStatus[] = ['PENDING', 'MATCH_FOUND', 'VERIFICATION_PENDING'];

export async function runMatchingForReport(reportId: string): Promise<{
  matchesCreated: number;
  evaluatedCandidates: number;
}> {
  if (!isDatabaseReady()) {
    return { matchesCreated: 0, evaluatedCandidates: 0 };
  }

  const store = getStore();
  const sourceReport = await store.findReportById(reportId);
  if (!sourceReport || !ACTIVE_MATCH_STATUSES.includes(sourceReport.status)) {
    return { matchesCreated: 0, evaluatedCandidates: 0 };
  }

  const oppositeType = sourceReport.reportType === 'LOST' ? 'FOUND' : 'LOST';
  const dayMs = 24 * 60 * 60 * 1000;
  const sourceTime = new Date(sourceReport.date).getTime();

  const dateMin =
    sourceReport.reportType === 'LOST'
      ? new Date(sourceTime - 2 * dayMs)
      : new Date(sourceTime - 45 * dayMs);
  const dateMax =
    sourceReport.reportType === 'LOST'
      ? new Date(sourceTime + 45 * dayMs)
      : new Date(sourceTime + 2 * dayMs);

  const candidates = await store.findCandidateOppositeReports({
    oppositeType,
    activeStatuses: ACTIVE_MATCH_STATUSES,
    category: sourceReport.category,
    excludeUserId: sourceReport.userId,
    dateMin,
    dateMax,
    limit: 120,
  });

  if (candidates.length === 0) {
    return { matchesCreated: 0, evaluatedCandidates: 0 };
  }

  const candidateDescScores = computeTfIdfCosineBatch(
    sourceReport.description,
    candidates.map((c) => c.description)
  );
  const candidateNameScores = computeTfIdfCosineBatch(
    sourceReport.itemName,
    candidates.map((c) => c.itemName)
  );

  let matchesCreated = 0;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    const lostReport: ReportRecord = sourceReport.reportType === 'LOST' ? sourceReport : candidate;
    const foundReport: ReportRecord = sourceReport.reportType === 'FOUND' ? sourceReport : candidate;

    // 1. Item name & category (25%)
    const categoryScore = lostReport.category === foundReport.category ? 1 : 0.25;
    const nameJaccard = computeTokenJaccard(lostReport.itemName, foundReport.itemName);
    const nameCosine = candidateNameScores[i] || 0;
    const nameMatch = Math.max(
      nameCosine,
      nameJaccard,
      lostReport.itemName.trim().toLowerCase() === foundReport.itemName.trim().toLowerCase() ? 1 : 0
    );
    const nameAndCategoryScore = 0.7 * nameMatch + 0.3 * categoryScore;

    // 2. Description TF-IDF cosine (25%)
    const descCosine = candidateDescScores[i] || 0;
    const descJaccard = computeTokenJaccard(lostReport.description, foundReport.description);
    const descriptionScore = Math.min(1, 0.75 * descCosine + 0.25 * descJaccard);

    // 3. Colour similarity (15%)
    const colourScore = computeColourSimilarity(lostReport.colour, foundReport.colour);

    // 4. Campus location similarity (15%)
    const locationScore = computeLocationSimilarity(lostReport.location, foundReport.location);

    // 5. Date & time similarity (10%)
    const dateTimeScore = computeDateTimeSimilarity(
      new Date(lostReport.date),
      new Date(foundReport.date),
      lostReport.approximateTime,
      foundReport.approximateTime
    );

    // 6. Optional Gemini image attribute similarity (10%)
    const imageScore = computeImageMetadataSimilarity(
      lostReport.imageMetadata,
      foundReport.imageMetadata,
      `${lostReport.itemName} ${lostReport.colour} ${lostReport.description}`,
      `${foundReport.itemName} ${foundReport.colour} ${foundReport.description}`
    );

    let weightedRaw = 0;
    if (imageScore !== null) {
      weightedRaw =
        0.25 * nameAndCategoryScore +
        0.25 * descriptionScore +
        0.15 * colourScore +
        0.15 * locationScore +
        0.1 * dateTimeScore +
        0.1 * imageScore;
    } else {
      const baseSum = 0.25 + 0.25 + 0.15 + 0.15 + 0.1;
      weightedRaw =
        (0.25 * nameAndCategoryScore +
          0.25 * descriptionScore +
          0.15 * colourScore +
          0.15 * locationScore +
          0.1 * dateTimeScore) /
        baseSum;
    }

    const similarityScore = Math.round(Math.min(100, Math.max(0, weightedRaw * 100)));

    if (
      similarityScore < env.matchThreshold ||
      (nameAndCategoryScore < 0.35 && descriptionScore < 0.2)
    ) {
      continue;
    }

    const confidenceBand = getConfidenceBand(similarityScore);

    const highlights: string[] = [];
    if (nameAndCategoryScore >= 0.65) {
      highlights.push(`Category & item type alignment (${lostReport.category})`);
    }
    if (descriptionScore >= 0.45) highlights.push('Strong physical description overlap');
    if (colourScore >= 0.75) highlights.push('Colour profile alignment');
    if (locationScore >= 0.7) highlights.push('Campus location zone proximity');
    if (dateTimeScore >= 0.7) highlights.push('Consistent incident timeframe');
    if (imageScore !== null && imageScore >= 0.5) {
      highlights.push('Visual object attribute alignment');
    }

    try {
      const existingMatch = await store.findMatchByPair(lostReport.id, foundReport.id);
      if (existingMatch) continue;

      const createdMatch = await store.createMatch({
        lostReportId: lostReport.id,
        foundReportId: foundReport.id,
        lostUserId: lostReport.userId,
        foundUserId: foundReport.userId,
        similarityScore,
        confidenceBand,
        scoreBreakdown: {
          nameAndCategory: Math.round(nameAndCategoryScore * 100),
          description: Math.round(descriptionScore * 100),
          colour: Math.round(colourScore * 100),
          location: Math.round(locationScore * 100),
          dateTime: Math.round(dateTimeScore * 100),
          imageAttributes: imageScore !== null ? Math.round(imageScore * 100) : null,
        },
        matchHighlights: highlights,
        matchStatus: 'MATCH_FOUND',
      });

      matchesCreated++;

      await store.updateReportsStatusMany(
        [lostReport.id, foundReport.id],
        'MATCH_FOUND',
        ['PENDING']
      );

      await store.upsertNotificationUnique({
        recipientUserId: lostReport.userId,
        matchId: createdMatch.id,
        title: 'Potential Match Detected for Your Lost Item',
        message:
          'A possible match has been detected for your lost item. Please review your notification and complete the verification process.',
      });

      await store.upsertNotificationUnique({
        recipientUserId: foundReport.userId,
        matchId: createdMatch.id,
        title: 'Potential Match for an Item You Found',
        message:
          "An item you reported may match another student's lost item. Please review the notification and participate in verification.",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('UNIQUE') || msg.includes('11000')) {
        continue;
      }
      throw err;
    }
  }

  return { matchesCreated, evaluatedCandidates: candidates.length };
}

export async function executeMatchJobSafely(reportId: string): Promise<void> {
  if (!isDatabaseReady()) return;
  const store = getStore();
  await store.enqueueMatchJob(reportId);

  const job = await store.claimMatchJob(reportId);
  if (!job) return;

  try {
    await runMatchingForReport(reportId);
    await store.updateMatchJob(reportId, { status: 'COMPLETED' });
  } catch (err) {
    const lastError = err instanceof Error ? err.message.slice(0, 280) : 'Matching job error';
    await store.updateMatchJob(reportId, {
      status: job.attempts >= 5 ? 'FAILED' : 'PENDING',
      lastError,
      nextRunAt: new Date(Date.now() + job.attempts * 30 * 1000),
    });
  }
}

export async function processRetryQueue(): Promise<void> {
  if (!isDatabaseReady()) return;
  const dueJobs = await getStore().findDueMatchJobs(10);
  for (const job of dueJobs) {
    await executeMatchJobSafely(job.reportId);
  }
}

export async function expireOldReports(): Promise<void> {
  if (!isDatabaseReady()) return;
  await getStore().expireReportsBefore(new Date());
}
