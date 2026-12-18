import { Router } from 'express';
import { getStore } from '../db/index.ts';
import { requireAuth, requireRole } from '../middleware/auth.ts';

const router = Router();

router.get('/dashboard', requireAuth, requireRole('STUDENT'), async (req, res, next) => {
  try {
    const userId = req.authUser!.id;
    const store = getStore();

    const [
      totalReports,
      lostReports,
      foundReports,
      potentialMatches,
      pendingNotifications,
      resolvedReports,
      notifPage,
    ] = await Promise.all([
      store.countReports({ userId }),
      store.countReports({ userId, reportType: 'LOST' }),
      store.countReports({ userId, reportType: 'FOUND' }),
      store.countMatches({
        participantUserId: userId,
        statuses: ['MATCH_FOUND', 'VERIFICATION_PENDING', 'UNDER_ADMIN_REVIEW'],
      }),
      store.countUnreadNotifications(userId),
      store.countReports({
        userId,
        statuses: ['VERIFIED', 'RETURNED', 'CLOSED'],
      }),
      store.listUserNotifications(userId, { page: 1, limit: 5 }),
    ]);

    res.json({
      stats: {
        totalReports,
        lostReports,
        foundReports,
        potentialMatches,
        pendingNotifications,
        resolvedReports,
      },
      recentNotifications: notifPage.notifications.map((n) => ({
        id: n.id,
        matchId: n.matchId,
        title: n.title,
        message: n.message,
        isRead: n.isRead,
        createdAt: n.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
