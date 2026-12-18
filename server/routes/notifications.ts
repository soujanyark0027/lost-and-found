import { Router } from 'express';
import { getStore } from '../db/index.ts';
import { requireAuth, requireRole } from '../middleware/auth.ts';
import { HttpError } from '../middleware/errorHandler.ts';

const router = Router();

router.get('/', requireAuth, requireRole('STUDENT'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(50, Math.max(1, Number(req.query.limit || 20)));

    const { notifications, total, unreadCount } = await getStore().listUserNotifications(
      req.authUser!.id,
      { page, limit }
    );

    res.json({
      notifications: notifications.map((n) => ({
        id: n.id,
        matchId: n.matchId,
        title: n.title,
        message: n.message,
        isRead: n.isRead,
        createdAt: n.createdAt,
      })),
      unreadCount,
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

router.patch('/:id/read', requireAuth, requireRole('STUDENT'), async (req, res, next) => {
  try {
    const updated = await getStore().markNotificationRead(req.params.id, req.authUser!.id);
    if (!updated) {
      throw new HttpError(404, 'Notification not found or access denied.');
    }

    res.json({
      id: updated.id,
      isRead: updated.isRead,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/read-all', requireAuth, requireRole('STUDENT'), async (req, res, next) => {
  try {
    await getStore().markAllNotificationsRead(req.authUser!.id);
    res.json({ message: 'All notifications marked as read.' });
  } catch (err) {
    next(err);
  }
});

export default router;
