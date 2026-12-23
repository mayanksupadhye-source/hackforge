import express from 'express';
import { Hackathon } from '../models/Hackathon.js';
import { TeamMember } from '../models/TeamMember.js';
import { Task } from '../models/Task.js';
import { MediaAsset } from '../models/MediaAsset.js';
import { requireDatabase } from '../middleware/requireDb.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = express.Router();
router.use(requireDatabase);

// Public Hackathon Discovery (never exposes admin secrets, member credentials, or private data)
router.get(
  '/hackathons',
  asyncHandler(async (_req, res) => {
    const hackathons = await Hackathon.find({
      'publicSettings.isPubliclyListed': true,
      status: { $ne: 'archived' },
    })
      .sort({ status: 1, mainDeadline: 1, createdAt: -1 })
      .lean();

    const hackathonIds = hackathons.map((h) => h._id);
    const [memberCounts, taskStats] = await Promise.all([
      TeamMember.aggregate([
        { $match: { hackathonId: { $in: hackathonIds }, isActive: true } },
        { $group: { _id: '$hackathonId', count: { $sum: 1 } } },
      ]),
      Task.aggregate([
        { $match: { hackathonId: { $in: hackathonIds } } },
        {
          $group: {
            _id: '$hackathonId',
            total: { $sum: 1 },
            completed: {
              $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] },
            },
          },
        },
      ]),
    ]);

    const memberMap = new Map(memberCounts.map((m) => [String(m._id), m.count]));
    const taskMap = new Map(taskStats.map((t) => [String(t._id), t]));

    const payload = hackathons.map((h) => {
      const id = String(h._id);
      const settings = h.publicSettings || {};
      const stats = taskMap.get(id) || { total: 0, completed: 0 };
      const progress =
        stats.total > 0 ? Math.round((stats.completed / stats.total) * 100) : 0;

      return {
        _id: h._id,
        name: h.name,
        slug: h.slug,
        college: h.college,
        city: h.city,
        teamName: h.teamName,
        ideaTitle: settings.showIdeaTitle !== false ? h.ideaTitle : null,
        description: h.description,
        logoUrl: h.logoUrl,
        startDate: h.startDate,
        endDate: h.endDate,
        mainDeadline: h.mainDeadline,
        status: h.status,
        memberCount: settings.showTeamCount !== false ? memberMap.get(id) || 0 : null,
        progress: settings.showProgress !== false ? progress : null,
      };
    });

    res.json({ success: true, data: payload });
  })
);

// Public metadata for dedicated hackathon login screen
router.get(
  '/hackathons/:slugOrId',
  asyncHandler(async (req, res) => {
    const { slugOrId } = req.params;
    const isObjectId = /^[a-f\d]{24}$/i.test(slugOrId);
    const query = isObjectId ? { _id: slugOrId } : { slug: slugOrId.toLowerCase() };

    const hackathon = await Hackathon.findOne(query).lean();
    if (!hackathon || hackathon.status === 'archived') {
      throw new AppError('Hackathon not found or no longer active.', 404, 'HACKATHON_NOT_FOUND');
    }

    res.json({
      success: true,
      data: {
        _id: hackathon._id,
        name: hackathon.name,
        slug: hackathon.slug,
        college: hackathon.college,
        city: hackathon.city,
        teamName: hackathon.teamName,
        ideaTitle:
          hackathon.publicSettings?.showIdeaTitle !== false ? hackathon.ideaTitle : null,
        logoUrl: hackathon.logoUrl,
        status: hackathon.status,
        mainDeadline: hackathon.mainDeadline,
      },
    });
  })
);

// Serve uploaded hackathon/project logo images stored in MongoDB
router.get(
  '/assets/:id',
  asyncHandler(async (req, res) => {
    const asset = await MediaAsset.findById(req.params.id);
    if (!asset) {
      throw new AppError('Image asset not found.', 404, 'ASSET_NOT_FOUND');
    }
    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(asset.data);
  })
);

export default router;
