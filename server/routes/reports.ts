import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { ITEM_CATEGORIES, ITEM_STATUSES, REPORT_TYPES } from '../../shared/constants.ts';
import { getStore } from '../db/index.ts';
import { requireAuth, requireRole } from '../middleware/auth.ts';
import { HttpError } from '../middleware/errorHandler.ts';
import { recordAuditLog } from '../services/audit.ts';
import { extractImageAttributes } from '../services/geminiVision.ts';
import { executeMatchJobSafely } from '../services/matchingEngine.ts';
import {
  readPrivateImageBuffer,
  savePrivateImage,
  uploadReportImageMiddleware,
} from '../services/storage.ts';

const router = Router();

const createReportSchema = z.object({
  reportType: z.enum(REPORT_TYPES),
  itemName: z.string().trim().min(2, 'Item name must be at least 2 characters.').max(140),
  category: z.enum(ITEM_CATEGORIES),
  description: z
    .string()
    .trim()
    .min(10, 'Description must be at least 10 characters.')
    .max(2000),
  colour: z.string().trim().min(2, 'Primary colour is required.').max(60),
  location: z.string().trim().min(2, 'Campus location is required.').max(140),
  date: z.string().refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Enter a valid date.',
  }),
  approximateTime: z.string().trim().max(40).optional(),
  privateDistinguishingFeatures: z
    .string()
    .trim()
    .min(4, 'Private distinguishing features or observations are required (min 4 characters).')
    .max(1200),
});

function buildDuplicateSignature(
  userId: string,
  reportType: string,
  itemName: string,
  category: string,
  colour: string,
  dateIso: string
): string {
  const normalized = [
    userId,
    reportType,
    itemName.trim().toLowerCase(),
    category.toLowerCase(),
    colour.trim().toLowerCase(),
    dateIso.slice(0, 10),
  ].join('|');
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

router.post(
  '/',
  requireAuth,
  requireRole('STUDENT'),
  uploadReportImageMiddleware.single('image'),
  async (req, res, next) => {
    try {
      const parsed = createReportSchema.parse(req.body);
      const incidentDate = new Date(parsed.date);

      if (incidentDate.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
        throw new HttpError(400, 'Incident date cannot be in the future.');
      }

      const duplicateSignature = buildDuplicateSignature(
        req.authUser!.id,
        parsed.reportType,
        parsed.itemName,
        parsed.category,
        parsed.colour,
        incidentDate.toISOString()
      );

      const store = getStore();
      const recentDuplicate = await store.findActiveDuplicateReport(
        req.authUser!.id,
        duplicateSignature,
        new Date(Date.now() - 24 * 60 * 60 * 1000)
      );

      if (recentDuplicate) {
        throw new HttpError(
          409,
          'A nearly identical active report was already submitted within the last 24 hours. Please view it in My Reports.'
        );
      }

      let privateImageReference: string | null = null;
      let savedImageBuffer: Buffer | null = null;
      let savedMimeType = 'image/jpeg';

      if (req.file) {
        const stored = await savePrivateImage(req.file);
        privateImageReference = stored.reference;
        savedImageBuffer = stored.optimizedBuffer;
        savedMimeType = stored.mimeType;
      }

      const report = await store.createReport({
        userId: req.authUser!.id,
        reportType: parsed.reportType,
        itemName: parsed.itemName,
        category: parsed.category,
        description: parsed.description,
        colour: parsed.colour,
        location: parsed.location,
        date: incidentDate,
        approximateTime: parsed.approximateTime || undefined,
        privateImageReference,
        privateDistinguishingFeatures: parsed.privateDistinguishingFeatures,
        status: 'PENDING',
        duplicateSignature,
        expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
      });

      await recordAuditLog({
        actorUserId: req.authUser!.id,
        actorRole: 'STUDENT',
        action: `REPORT_${parsed.reportType}_SUBMITTED`,
        targetType: 'REPORT',
        targetId: report.id,
        metadata: { category: report.category, hasImage: Boolean(privateImageReference) },
      });

      if (savedImageBuffer) {
        try {
          const meta = await extractImageAttributes(savedImageBuffer, savedMimeType);
          await store.updateReportById(report.id, { imageMetadata: meta });
        } catch {
          // Non-fatal fallback
        }
      }

      try {
        await executeMatchJobSafely(report.id);
      } catch {
        // Retry job queue recovers cleanly
      }

      const refreshed = await store.findReportById(report.id);

      res.status(201).json({
        message: `${parsed.reportType === 'LOST' ? 'Lost' : 'Found'} item report submitted privately. Automatic background matching is active.`,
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
          status: refreshed?.status || report.status,
          createdAt: report.createdAt,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get('/', requireAuth, requireRole('STUDENT'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 12)));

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

    const { reports, total } = await getStore().listStudentReports(req.authUser!.id, {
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
        description: r.description,
        colour: r.colour,
        location: r.location,
        date: r.date,
        approximateTime: r.approximateTime,
        hasImage: Boolean(r.privateImageReference),
        imageMetadata: r.imageMetadata?.analyzed ? r.imageMetadata : undefined,
        status: r.status,
        expiresAt: r.expiresAt,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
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

router.get('/:id', requireAuth, requireRole('STUDENT'), async (req, res, next) => {
  try {
    const report = await getStore().findReportById(req.params.id, { includePrivate: true });
    if (!report || report.userId !== req.authUser!.id) {
      throw new HttpError(404, 'Report not found or access denied.');
    }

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
        imageMetadata: report.imageMetadata?.analyzed ? report.imageMetadata : undefined,
        privateDistinguishingFeatures: report.privateDistinguishingFeatures,
        status: report.status,
        expiresAt: report.expiresAt,
        createdAt: report.createdAt,
        updatedAt: report.updatedAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/close', requireAuth, requireRole('STUDENT'), async (req, res, next) => {
  try {
    const store = getStore();
    const report = await store.findReportById(req.params.id);
    if (!report || report.userId !== req.authUser!.id) {
      throw new HttpError(404, 'Report not found or access denied.');
    }

    if (['RETURNED', 'VERIFIED'].includes(report.status)) {
      throw new HttpError(400, 'Verified or returned reports cannot be closed manually.');
    }

    await store.updateReportById(report.id, { status: 'CLOSED' });
    res.json({ message: 'Report marked as closed.', status: 'CLOSED' });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/image', requireAuth, async (req, res, next) => {
  try {
    const report = await getStore().findReportById(req.params.id);
    if (!report || !report.privateImageReference) {
      throw new HttpError(404, 'Private image not found.');
    }

    const isOwner = report.userId === req.authUser!.id;
    const isAdmin = req.authUser!.role === 'ADMIN';

    if (!isOwner && !isAdmin) {
      throw new HttpError(403, 'You are not authorized to access this private photograph.');
    }

    if (isAdmin && !isOwner) {
      await recordAuditLog({
        actorUserId: req.authUser!.id,
        actorRole: 'ADMIN',
        action: 'ADMIN_VIEW_PRIVATE_IMAGE',
        targetType: 'REPORT',
        targetId: report.id,
      });
    }

    const buffer = await readPrivateImageBuffer(report.privateImageReference);
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(buffer);
  } catch (err) {
    next(err);
  }
});

export default router;
