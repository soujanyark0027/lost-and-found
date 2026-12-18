import { Router } from 'express';
import { z } from 'zod';
import { getStore } from '../db/index.ts';
import { requireAuth, requireRole } from '../middleware/auth.ts';
import { HttpError } from '../middleware/errorHandler.ts';
import { recordAuditLog } from '../services/audit.ts';

const router = Router();
const messageSchema = z.object({
  body: z.string().trim()
    .min(1, 'Write a message first.')
    .max(2000, 'Messages must be 2,000 characters or fewer.')
    .refine(
      (value) => !/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(value) &&
        !/(?:\+?\d[\d\s().-]{8,}\d)/.test(value),
      'For privacy, do not share email addresses or phone numbers in chat.'
    ),
});

async function getAuthorizedMatch(matchId: string, userId: string) {
  const match = await getStore().findMatchById(matchId);
  if (!match) throw new HttpError(404, 'Match not found.');
  if (match.lostUserId !== userId && match.foundUserId !== userId) {
    throw new HttpError(403, 'You are not a participant in this conversation.');
  }
  if (match.adminDecision.decision !== 'APPROVED') {
    throw new HttpError(403, 'Private messaging opens only after an administrator approves the match.');
  }
  return match;
}

router.get('/:matchId/messages', requireAuth, requireRole('STUDENT'), async (req, res, next) => {
  try {
    await getAuthorizedMatch(req.params.matchId, req.authUser!.id);
    const messages = await getStore().listChatMessages(req.params.matchId, 200);
    res.json({ messages: messages.map((m) => ({
      id: m.id, senderUserId: m.senderUserId,
      body: m.body, createdAt: m.createdAt,
    })) });
  } catch (err) { next(err); }
});

router.post('/:matchId/messages', requireAuth, requireRole('STUDENT'), async (req, res, next) => {
  try {
    const parsed = messageSchema.parse(req.body);
    await getAuthorizedMatch(req.params.matchId, req.authUser!.id);
    const message = await getStore().createChatMessage({
      matchId: req.params.matchId, senderUserId: req.authUser!.id, body: parsed.body,
    });
    await recordAuditLog({
      actorUserId: req.authUser!.id, actorRole: 'STUDENT',
      action: 'MATCH_MESSAGE_SENT', targetType: 'MATCH', targetId: req.params.matchId,
    });
    res.status(201).json({ message: {
      id: message.id, senderUserId: message.senderUserId,
      body: message.body, createdAt: message.createdAt,
    } });
  } catch (err) { next(err); }
});

export default router;
