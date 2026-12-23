import express from 'express';
import { Notification } from '../models/Notification.js';
import { Hackathon } from '../models/Hackathon.js';
import { requireAuthenticatedUser } from '../middleware/auth.js';
import { requireDatabase } from '../middleware/requireDb.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = express.Router();

router.use(requireAuthenticatedUser, requireDatabase);

function buildRecipientFilter(req) {
  if (req.auth.isAdmin) {
    return {
      recipientType: 'admin',
      recipientId: null,
      clearedByRecipient: false,
    };
  }
  return {
    recipientType: 'member',
    recipientId: req.auth.actorId,
    hackathonId: req.auth.hackathonId,
    clearedByRecipient: false,
  };
}

// Get notifications strictly belonging to the authenticated recipient
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const filter = buildRecipientFilter(req);
    if (req.query.hackathonId && req.auth.isAdmin) {
      filter.hackathonId = req.query.hackathonId;
    }

    const [notifications, unreadCount, hackathons] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).limit(60).lean(),
      Notification.countDocuments({ ...filter, isRead: false }),
      Hackathon.find().select('_id name slug').lean(),
    ]);

    const hMap = new Map(hackathons.map((h) => [String(h._id), h]));
    const enriched = notifications.map((n) => ({
      ...n,
      hackathonName: hMap.get(String(n.hackathonId))?.name || '',
      hackathonSlug: hMap.get(String(n.hackathonId))?.slug || '',
    }));

    res.json({
      success: true,
      data: {
        notifications: enriched,
        unreadCount,
      },
    });
  })
);

// Mark single notification as read
router.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const filter = buildRecipientFilter(req);
    const updated = await Notification.findOneAndUpdate(
      { _id: req.params.id, ...filter },
      { $set: { isRead: true } },
      { new: true }
    ).lean();

    if (!updated) {
      throw new AppError('Notification not found.', 404, 'NOTIFICATION_NOT_FOUND');
    }

    const unreadCount = await Notification.countDocuments({ ...filter, isRead: false });
    res.json({ success: true, data: { notification: updated, unreadCount } });
  })
);

// Mark all notifications as read for current user
router.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    const filter = buildRecipientFilter(req);
    if (req.body?.hackathonId && req.auth.isAdmin) {
      filter.hackathonId = req.body.hackathonId;
    }

    await Notification.updateMany({ ...filter, isRead: false }, { $set: { isRead: true } });
    res.json({ success: true, data: { unreadCount: 0 } });
  })
);

// Clear notification from personal view without deleting underlying task/activity
router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const filter = buildRecipientFilter(req);
    const updated = await Notification.findOneAndUpdate(
      { _id: req.params.id, ...filter },
      { $set: { clearedByRecipient: true, isRead: true } },
      { new: true }
    ).lean();

    if (!updated) {
      throw new AppError('Notification not found.', 404, 'NOTIFICATION_NOT_FOUND');
    }

    const unreadCount = await Notification.countDocuments({ ...filter, isRead: false });
    res.json({ success: true, data: { unreadCount } });
  })
);

export default router;
