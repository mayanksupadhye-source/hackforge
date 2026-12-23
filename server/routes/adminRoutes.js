import express from 'express';
import { Hackathon } from '../models/Hackathon.js';
import { TeamMember } from '../models/TeamMember.js';
import { Project } from '../models/Project.js';
import { Task } from '../models/Task.js';
import { Activity } from '../models/Activity.js';
import { Notification } from '../models/Notification.js';
import { Announcement } from '../models/Announcement.js';
import { MediaAsset } from '../models/MediaAsset.js';
import { requireAdmin } from '../middleware/auth.js';
import { requireDatabase } from '../middleware/requireDb.js';
import { logoUploadMiddleware, validateUploadedImageBuffer } from '../middleware/upload.js';
import {
  deriveCodePrefix,
  generateAccessCode,
  hashSecret,
  maskAccessCode,
  normalizeFirstName,
  slugify,
} from '../utils/crypto.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { recordActivity } from '../services/activityService.js';
import { createNotification, notifyHackathonTeam } from '../services/notificationService.js';
import {
  analyzeDeadline,
  buildAttentionAlerts,
  computeHackathonHealth,
  computeMemberWorkloads,
  computeProjectProgress,
  enrichTasksWithIntelligence,
} from '../services/intelligenceService.js';
import { runDeadlineReminderSweep } from '../services/deadlineScheduler.js';

const router = express.Router();

router.use(requireAdmin, requireDatabase);

async function createUniqueSlug(name) {
  const base = slugify(name) || 'hackathon';
  let candidate = base;
  let counter = 2;
  while (await Hackathon.exists({ slug: candidate })) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }
  return candidate;
}

async function generateUniqueHackathonCode(prefix, existingCodesSet = new Set()) {
  for (let i = 0; i < 15; i += 1) {
    const code = generateAccessCode(prefix);
    if (!existingCodesSet.has(code)) {
      existingCodesSet.add(code);
      return code;
    }
  }
  return generateAccessCode(prefix);
}

// =========================================================================
// GLOBAL ADMINISTRATOR COMMAND CENTER
// =========================================================================
router.get(
  '/command-center',
  asyncHandler(async (_req, res) => {
    const now = new Date();
    const [hackathons, members, projects, tasks] = await Promise.all([
      Hackathon.find().sort({ createdAt: -1 }).lean(),
      TeamMember.find().lean(),
      Project.find().lean(),
      Task.find().lean(),
    ]);

    const hackathonMap = new Map(hackathons.map((h) => [String(h._id), h]));
    const projectMap = new Map(projects.map((p) => [String(p._id), p]));
    const memberMap = new Map(members.map((m) => [String(m._id), m]));

    // Group tasks and members by hackathon for intelligence & health calculation
    const tasksByHackathon = new Map();
    const membersByHackathon = new Map();
    const projectsByHackathon = new Map();

    for (const h of hackathons) {
      const id = String(h._id);
      tasksByHackathon.set(id, []);
      membersByHackathon.set(id, []);
      projectsByHackathon.set(id, []);
    }

    for (const m of members) {
      const list = membersByHackathon.get(String(m.hackathonId));
      if (list) list.push(m);
    }
    for (const p of projects) {
      const list = projectsByHackathon.get(String(p.hackathonId));
      if (list) list.push(p);
    }
    for (const t of tasks) {
      const list = tasksByHackathon.get(String(t.hackathonId));
      if (list) list.push(t);
    }

    const allEnrichedTasks = [];
    const allWorkloads = [];
    const hackathonSummaries = [];

    for (const h of hackathons) {
      const id = String(h._id);
      const hTasks = tasksByHackathon.get(id) || [];
      const hMembers = membersByHackathon.get(id) || [];
      const hProjects = projectsByHackathon.get(id) || [];

      const enriched = enrichTasksWithIntelligence(hTasks, hMembers, now);
      const workloads = computeMemberWorkloads(hMembers, hTasks, now);
      const health = computeHackathonHealth(h, enriched, now);

      for (const et of enriched) {
        const proj = projectMap.get(String(et.projectId));
        allEnrichedTasks.push({
          ...et,
          hackathonName: h.name,
          hackathonSlug: h.slug,
          hackathonLogoUrl: h.logoUrl || '',
          hackathonStatus: h.status,
          projectName: proj?.name || 'Unknown Project',
          projectLogoUrl: proj?.logoUrl || h.logoUrl || '',
          assigneeDetails: (et.assignees || [])
            .map((aId) => memberMap.get(String(aId)))
            .filter(Boolean)
            .map((m) => ({
              _id: String(m._id),
              firstName: m.firstName,
              fullName: m.fullName || m.firstName,
              role: m.role,
            })),
        });
      }

      for (const w of workloads) {
        allWorkloads.push({
          ...w,
          hackathonName: h.name,
          hackathonSlug: h.slug,
        });
      }

      hackathonSummaries.push({
        ...h,
        memberCount: hMembers.filter((m) => m.isActive).length,
        totalMembers: hMembers.length,
        projectCount: hProjects.length,
        health,
        stats: health.stats,
        deadlineMeta: analyzeDeadline(h.mainDeadline, h.status, now),
      });
    }

    // Global statistics (exclude archived hackathons from active operational totals if desired, or track explicitly)
    const activeHackathonsCount = hackathons.filter((h) => h.status === 'active').length;
    const completedHackathonsCount = hackathons.filter((h) => h.status === 'completed').length;

    const globalTaskStats = computeProjectProgress(allEnrichedTasks);
    const criticalTasksCount = allEnrichedTasks.filter(
      (t) => t.status !== 'completed' && t.priority === 'critical'
    ).length;
    const dueThisWeekCount = allEnrichedTasks.filter(
      (t) => t.status !== 'completed' && (t.deadlineMeta?.isDueWithin7Days || t.deadlineMeta?.isOverdue)
    ).length;
    const activeWorkingMembersCount = allWorkloads.filter((w) => w.inProgressCount > 0).length;

    // Pending work across hackathons (unfinished tasks from non-archived hackathons)
    const pendingWork = allEnrichedTasks
      .filter((t) => t.status !== 'completed' && t.hackathonStatus !== 'archived')
      .sort((a, b) => (b.intelligence?.urgencyScore || 0) - (a.intelligence?.urgencyScore || 0));

    // Recommended Next Actions
    const recommendedActions = pendingWork.slice(0, 12);

    // Global Deadline Monitoring
    const deadlineMonitor = {
      overdue: [],
      dueToday: [],
      dueTomorrow: [],
      dueIn3Days: [],
      dueIn7Days: [],
      upcomingHackathonDeadlines: [],
    };

    for (const t of pendingWork) {
      const dm = t.deadlineMeta;
      if (dm.isOverdue) deadlineMonitor.overdue.push(t);
      else if (dm.isDueToday) deadlineMonitor.dueToday.push(t);
      else if (dm.isDueTomorrow) deadlineMonitor.dueTomorrow.push(t);
      else if (dm.isDueWithin3Days) deadlineMonitor.dueIn3Days.push(t);
      else if (dm.isDueWithin7Days) deadlineMonitor.dueIn7Days.push(t);
    }

    for (const hs of hackathonSummaries) {
      if (hs.status !== 'archived' && hs.status !== 'completed') {
        deadlineMonitor.upcomingHackathonDeadlines.push({
          _id: hs._id,
          name: hs.name,
          slug: hs.slug,
          teamName: hs.teamName,
          mainDeadline: hs.mainDeadline,
          deadlineMeta: hs.deadlineMeta,
          health: hs.health,
        });
      }
    }
    deadlineMonitor.upcomingHackathonDeadlines.sort(
      (a, b) => new Date(a.mainDeadline) - new Date(b.mainDeadline)
    );

    const attentionAlerts = buildAttentionAlerts({
      hackathons: hackathons.filter((h) => h.status !== 'archived'),
      projects,
      enrichedTasks: allEnrichedTasks.filter((t) => t.hackathonStatus !== 'archived'),
      workloads: allWorkloads,
      now,
    });

    res.json({
      success: true,
      data: {
        globalStats: {
          totalHackathons: hackathons.length,
          activeHackathons: activeHackathonsCount,
          completedHackathons: completedHackathonsCount,
          totalMembers: members.filter((m) => m.isActive).length,
          totalProjects: projects.length,
          totalTasks: globalTaskStats.totalTasks,
          completedTasks: globalTaskStats.completedTasks,
          pendingTasks: globalTaskStats.pendingTasks,
          inProgressTasks: globalTaskStats.inProgressTasks,
          blockedTasks: globalTaskStats.blockedTasks,
          overdueTasks: globalTaskStats.overdueTasks,
          criticalTasks: criticalTasksCount,
          dueThisWeek: dueThisWeekCount,
          activeWorkingMembers: activeWorkingMembersCount,
        },
        hackathons: hackathonSummaries,
        projects: projects.map((p) => {
          const h = hackathonMap.get(String(p.hackathonId));
          const pTasks = allEnrichedTasks.filter((t) => String(t.projectId) === String(p._id));
          return {
            ...p,
            logoUrl: p.logoUrl || h?.logoUrl || '',
            hackathonName: h?.name || 'Hackathon',
            hackathonSlug: h?.slug || '',
            hackathonLogoUrl: h?.logoUrl || '',
            progress: computeProjectProgress(pTasks),
            deadlineMeta: analyzeDeadline(
              p.deadline,
              p.status === 'completed' ? 'completed' : 'active',
              now
            ),
          };
        }),
        allTasks: allEnrichedTasks,
        pendingWork,
        recommendedActions,
        deadlineMonitor,
        workloads: allWorkloads,
        attentionAlerts,
      },
    });
  })
);

// =========================================================================
// HACKATHON MANAGEMENT & CREATION
// =========================================================================
router.get(
  '/hackathons',
  asyncHandler(async (_req, res) => {
    const hackathons = await Hackathon.find().sort({ createdAt: -1 }).lean();
    res.json({ success: true, data: hackathons });
  })
);

router.post(
  '/hackathons',
  logoUploadMiddleware,
  asyncHandler(async (req, res) => {
    if (req.file) {
      validateUploadedImageBuffer(req.file);
    }

    const body = req.body || {};
    const {
      name,
      college,
      city = '',
      teamName,
      ideaTitle,
      description = '',
      startDate,
      endDate,
      mainDeadline,
      status = 'active',
      codePrefix,
    } = body;

    if (!name || !college || !teamName || !ideaTitle || !startDate || !endDate || !mainDeadline) {
      throw new AppError(
        'Hackathon name, college, team name, idea title, start date, end date, and main deadline are required.',
        400,
        'MISSING_REQUIRED_FIELDS'
      );
    }

    let parsedMembers = body.members || [];
    if (typeof parsedMembers === 'string') {
      try {
        parsedMembers = JSON.parse(parsedMembers);
      } catch {
        throw new AppError('Invalid team members payload.', 400, 'INVALID_MEMBERS_PAYLOAD');
      }
    }

    if (!Array.isArray(parsedMembers)) {
      throw new AppError('Team members must be an array.', 400, 'INVALID_MEMBERS_PAYLOAD');
    }

    let parsedPublicSettings = body.publicSettings || {};
    if (typeof parsedPublicSettings === 'string') {
      try {
        parsedPublicSettings = JSON.parse(parsedPublicSettings);
      } catch {
        parsedPublicSettings = {};
      }
    }

    const slug = await createUniqueSlug(name);
    const prefix = (codePrefix || deriveCodePrefix(name)).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'HF';

    let logoAssetId = null;
    let logoUrl = body.logoUrl || '';
    if (req.file) {
      const asset = await MediaAsset.create({
        data: req.file.buffer,
        mimeType: req.file.mimetype,
        originalName: req.file.originalname,
        size: req.file.size,
      });
      logoAssetId = asset._id;
      logoUrl = `/api/public/assets/${asset._id}`;
    }

    const hackathon = await Hackathon.create({
      name: String(name).trim(),
      slug,
      codePrefix: prefix,
      college: String(college).trim(),
      city: String(city).trim(),
      teamName: String(teamName).trim(),
      ideaTitle: String(ideaTitle).trim(),
      description: String(description).trim(),
      logoAssetId,
      logoUrl,
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      mainDeadline: new Date(mainDeadline),
      status: ['planning', 'active', 'completed', 'archived'].includes(status) ? status : 'active',
      publicSettings: {
        isPubliclyListed: parsedPublicSettings.isPubliclyListed !== false,
        showProgress: parsedPublicSettings.showProgress !== false,
        showTeamCount: parsedPublicSettings.showTeamCount !== false,
        showIdeaTitle: parsedPublicSettings.showIdeaTitle !== false,
      },
    });

    // Provision members with cryptographically random unique access codes
    const seenFirstNames = new Set();
    const generatedCodesSet = new Set();
    const issuedCredentials = [];

    for (const rawMember of parsedMembers) {
      const firstName = normalizeFirstName(rawMember?.firstName);
      if (!firstName) continue;
      if (seenFirstNames.has(firstName)) {
        throw new AppError(
          `Duplicate team member first name "${firstName}" within the same hackathon.`,
          400,
          'DUPLICATE_MEMBER_NAME'
        );
      }
      seenFirstNames.add(firstName);

      const plainCode = await generateUniqueHackathonCode(prefix, generatedCodesSet);
      const accessCodeHash = await hashSecret(plainCode);
      const accessCodeHint = maskAccessCode(plainCode);

      const memberDoc = await TeamMember.create({
        hackathonId: hackathon._id,
        firstName,
        fullName: String(rawMember.fullName || '').trim(),
        role: String(rawMember.role || 'Developer').trim(),
        specialization: String(rawMember.specialization || '').trim(),
        accessCodeHash,
        accessCodeHint,
        isActive: true,
        credentialCreatedAt: new Date(),
      });

      issuedCredentials.push({
        memberId: String(memberDoc._id),
        firstName: memberDoc.firstName,
        fullName: memberDoc.fullName || memberDoc.firstName,
        role: memberDoc.role,
        specialization: memberDoc.specialization,
        accessCode: plainCode, // Shown ONCE upon creation
        accessCodeHint,
      });
    }

    // Automatically initialize primary project from ideaTitle so projects & tasks work immediately
    let initialProject = null;
    if (hackathon.ideaTitle) {
      initialProject = await Project.create({
        hackathonId: hackathon._id,
        name: hackathon.ideaTitle,
        description: hackathon.description || `${hackathon.ideaTitle} core deliverables`,
        category: 'Primary Build',
        assignedMembers: issuedCredentials.map((c) => c.memberId),
        startDate: hackathon.startDate,
        deadline: hackathon.mainDeadline,
        status: 'active',
      });
    }

    await recordActivity({
      hackathonId: hackathon._id,
      actorType: 'admin',
      actorName: req.auth.actorName,
      action: 'hackathon_created',
      entityType: 'hackathon',
      entityId: hackathon._id,
      entityTitle: hackathon.name,
      description: `Created hackathon "${hackathon.name}" with ${issuedCredentials.length} team member(s)${initialProject ? ` and initial project "${initialProject.name}"` : ''}.`,
    });

    res.status(201).json({
      success: true,
      data: {
        hackathon,
        initialProject,
        issuedCredentials,
      },
    });
  })
);

router.patch(
  '/hackathons/:id',
  asyncHandler(async (req, res) => {
    const hackathon = await Hackathon.findById(req.params.id);
    if (!hackathon) {
      throw new AppError('Hackathon not found.', 404, 'HACKATHON_NOT_FOUND');
    }

    const allowed = [
      'name',
      'college',
      'city',
      'teamName',
      'ideaTitle',
      'description',
      'startDate',
      'endDate',
      'mainDeadline',
      'status',
    ];
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        hackathon[key] = req.body[key];
      }
    }
    if (req.body.publicSettings && typeof req.body.publicSettings === 'object') {
      hackathon.publicSettings = {
        ...hackathon.publicSettings.toObject?.(),
        ...hackathon.publicSettings,
        ...req.body.publicSettings,
      };
    }

    await hackathon.save();

    await recordActivity({
      hackathonId: hackathon._id,
      actorType: 'admin',
      actorName: req.auth.actorName,
      action: 'hackathon_updated',
      entityType: 'hackathon',
      entityId: hackathon._id,
      entityTitle: hackathon.name,
      description: `Updated hackathon settings for "${hackathon.name}".`,
    });

    res.json({ success: true, data: hackathon });
  })
);

router.post(
  '/hackathons/:id/logo',
  logoUploadMiddleware,
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError('Please select a logo image file.', 400, 'MISSING_FILE');
    }
    validateUploadedImageBuffer(req.file);

    const hackathon = await Hackathon.findById(req.params.id);
    if (!hackathon) {
      throw new AppError('Hackathon not found.', 404, 'HACKATHON_NOT_FOUND');
    }

    const previousAssetId = hackathon.logoAssetId;
    const asset = await MediaAsset.create({
      data: req.file.buffer,
      mimeType: req.file.mimetype,
      originalName: req.file.originalname,
      size: req.file.size,
    });

    hackathon.logoAssetId = asset._id;
    hackathon.logoUrl = `/api/public/assets/${asset._id}`;
    await hackathon.save();

    if (previousAssetId) {
      await MediaAsset.findByIdAndDelete(previousAssetId).catch(() => {});
    }

    await recordActivity({
      hackathonId: hackathon._id,
      actorType: 'admin',
      actorName: req.auth.actorName,
      action: 'hackathon_updated',
      entityType: 'hackathon',
      entityId: hackathon._id,
      entityTitle: hackathon.name,
      description: `Updated hackathon logo for "${hackathon.name}".`,
    });

    res.json({ success: true, data: { logoUrl: hackathon.logoUrl } });
  })
);

router.post(
  '/hackathons/:id/archive',
  asyncHandler(async (req, res) => {
    const hackathon = await Hackathon.findByIdAndUpdate(
      req.params.id,
      { $set: { status: 'archived' } },
      { new: true }
    );
    if (!hackathon) {
      throw new AppError('Hackathon not found.', 404, 'HACKATHON_NOT_FOUND');
    }

    await recordActivity({
      hackathonId: hackathon._id,
      actorType: 'admin',
      actorName: req.auth.actorName,
      action: 'hackathon_archived',
      entityType: 'hackathon',
      entityId: hackathon._id,
      entityTitle: hackathon.name,
      description: `Archived hackathon "${hackathon.name}".`,
    });

    res.json({ success: true, data: hackathon });
  })
);

router.delete(
  '/hackathons/:id',
  asyncHandler(async (req, res) => {
    const hackathon = await Hackathon.findById(req.params.id);
    if (!hackathon) {
      throw new AppError('Hackathon not found.', 404, 'HACKATHON_NOT_FOUND');
    }

    const confirmName = String(req.body?.confirmName || '').trim();
    if (confirmName !== hackathon.name) {
      throw new AppError(
        `Confirmation mismatch. Type "${hackathon.name}" exactly to permanently delete this hackathon.`,
        400,
        'DELETE_CONFIRMATION_REQUIRED'
      );
    }

    const id = hackathon._id;
    await Promise.all([
      TeamMember.deleteMany({ hackathonId: id }),
      Project.deleteMany({ hackathonId: id }),
      Task.deleteMany({ hackathonId: id }),
      Activity.deleteMany({ hackathonId: id }),
      Notification.deleteMany({ hackathonId: id }),
      Announcement.deleteMany({ hackathonId: id }),
      hackathon.logoAssetId ? MediaAsset.findByIdAndDelete(hackathon.logoAssetId) : Promise.resolve(),
      Hackathon.findByIdAndDelete(id),
    ]);

    res.json({ success: true, message: `Hackathon "${hackathon.name}" permanently deleted.` });
  })
);

// =========================================================================
// CREDENTIAL & TEAM MEMBER MANAGEMENT
// =========================================================================
router.get(
  '/credentials',
  asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.hackathonId) {
      filter.hackathonId = req.query.hackathonId;
    }

    const [members, hackathons] = await Promise.all([
      TeamMember.find(filter).sort({ createdAt: -1 }).lean(),
      Hackathon.find().select('_id name slug codePrefix status').lean(),
    ]);

    const hMap = new Map(hackathons.map((h) => [String(h._id), h]));
    const data = members.map((m) => {
      const h = hMap.get(String(m.hackathonId));
      return {
        _id: m._id,
        hackathonId: m.hackathonId,
        hackathonName: h?.name || 'Unknown',
        hackathonSlug: h?.slug || '',
        firstName: m.firstName,
        fullName: m.fullName,
        role: m.role,
        specialization: m.specialization,
        accessCodeHint: m.accessCodeHint,
        isActive: m.isActive,
        credentialCreatedAt: m.credentialCreatedAt || m.createdAt,
        lastLoginAt: m.lastLoginAt,
      };
    });

    res.json({ success: true, data });
  })
);

router.post(
  '/hackathons/:id/members',
  asyncHandler(async (req, res) => {
    const hackathon = await Hackathon.findById(req.params.id);
    if (!hackathon) {
      throw new AppError('Hackathon not found.', 404, 'HACKATHON_NOT_FOUND');
    }

    const firstName = normalizeFirstName(req.body?.firstName);
    if (!firstName) {
      throw new AppError('Member first name is required.', 400, 'MISSING_FIRST_NAME');
    }

    const plainCode = generateAccessCode(hackathon.codePrefix);
    const accessCodeHash = await hashSecret(plainCode);
    const accessCodeHint = maskAccessCode(plainCode);

    const member = await TeamMember.create({
      hackathonId: hackathon._id,
      firstName,
      fullName: String(req.body?.fullName || '').trim(),
      role: String(req.body?.role || 'Developer').trim(),
      specialization: String(req.body?.specialization || '').trim(),
      accessCodeHash,
      accessCodeHint,
      isActive: true,
      credentialCreatedAt: new Date(),
    });

    await recordActivity({
      hackathonId: hackathon._id,
      actorType: 'admin',
      actorName: req.auth.actorName,
      action: 'member_added',
      entityType: 'member',
      entityId: member._id,
      entityTitle: member.fullName || member.firstName,
      description: `Added team member ${member.fullName || member.firstName} (${member.role}).`,
    });

    await notifyHackathonTeam({
      hackathonId: hackathon._id,
      type: 'member_added',
      title: 'New team member joined',
      message: `${member.fullName || member.firstName} joined ${hackathon.teamName} as ${member.role}.`,
      relatedEntityType: 'member',
      relatedEntityId: member._id,
      excludeMemberId: member._id,
    });

    res.status(201).json({
      success: true,
      data: {
        member: member.toSafeJSON(),
        accessCode: plainCode, // Revealed once to administrator
      },
    });
  })
);

router.patch(
  '/members/:memberId',
  asyncHandler(async (req, res) => {
    const member = await TeamMember.findById(req.params.memberId);
    if (!member) {
      throw new AppError('Team member not found.', 404, 'MEMBER_NOT_FOUND');
    }

    if (req.body.fullName !== undefined) member.fullName = String(req.body.fullName).trim();
    if (req.body.role !== undefined) member.role = String(req.body.role).trim();
    if (req.body.specialization !== undefined) {
      member.specialization = String(req.body.specialization).trim();
    }

    await member.save();

    await recordActivity({
      hackathonId: member.hackathonId,
      actorType: 'admin',
      actorName: req.auth.actorName,
      action: 'member_updated',
      entityType: 'member',
      entityId: member._id,
      entityTitle: member.fullName || member.firstName,
      description: `Updated profile/role for ${member.fullName || member.firstName} (${member.role}).`,
    });

    res.json({ success: true, data: member.toSafeJSON() });
  })
);

router.post(
  '/members/:memberId/regenerate-code',
  asyncHandler(async (req, res) => {
    const member = await TeamMember.findById(req.params.memberId);
    if (!member) {
      throw new AppError('Team member not found.', 404, 'MEMBER_NOT_FOUND');
    }

    const hackathon = await Hackathon.findById(member.hackathonId).lean();
    const plainCode = generateAccessCode(hackathon?.codePrefix || 'HF');
    member.accessCodeHash = await hashSecret(plainCode);
    member.accessCodeHint = maskAccessCode(plainCode);
    member.credentialCreatedAt = new Date();
    member.isActive = true;
    await member.save();

    await recordActivity({
      hackathonId: member.hackathonId,
      actorType: 'admin',
      actorName: req.auth.actorName,
      action: 'credential_regenerated',
      entityType: 'credential',
      entityId: member._id,
      entityTitle: member.fullName || member.firstName,
      description: `Regenerated access credential for ${member.fullName || member.firstName}.`,
    });

    res.json({
      success: true,
      data: {
        member: member.toSafeJSON(),
        accessCode: plainCode, // Revealed once
      },
    });
  })
);

router.post(
  '/members/:memberId/revoke',
  asyncHandler(async (req, res) => {
    const member = await TeamMember.findByIdAndUpdate(
      req.params.memberId,
      { $set: { isActive: false } },
      { new: true }
    );
    if (!member) {
      throw new AppError('Team member not found.', 404, 'MEMBER_NOT_FOUND');
    }

    await recordActivity({
      hackathonId: member.hackathonId,
      actorType: 'admin',
      actorName: req.auth.actorName,
      action: 'credential_revoked',
      entityType: 'credential',
      entityId: member._id,
      entityTitle: member.fullName || member.firstName,
      description: `Revoked workspace access for ${member.fullName || member.firstName}.`,
    });

    res.json({ success: true, data: member.toSafeJSON() });
  })
);

router.post(
  '/members/:memberId/reactivate',
  asyncHandler(async (req, res) => {
    const member = await TeamMember.findById(req.params.memberId);
    if (!member) {
      throw new AppError('Team member not found.', 404, 'MEMBER_NOT_FOUND');
    }

    const hackathon = await Hackathon.findById(member.hackathonId).lean();
    const plainCode = generateAccessCode(hackathon?.codePrefix || 'HF');
    member.isActive = true;
    member.accessCodeHash = await hashSecret(plainCode);
    member.accessCodeHint = maskAccessCode(plainCode);
    member.credentialCreatedAt = new Date();
    await member.save();

    await recordActivity({
      hackathonId: member.hackathonId,
      actorType: 'admin',
      actorName: req.auth.actorName,
      action: 'credential_reactivated',
      entityType: 'credential',
      entityId: member._id,
      entityTitle: member.fullName || member.firstName,
      description: `Reactivated access with a fresh credential for ${member.fullName || member.firstName}.`,
    });

    res.json({
      success: true,
      data: {
        member: member.toSafeJSON(),
        accessCode: plainCode, // Revealed once on controlled reactivation
      },
    });
  })
);

router.delete(
  '/members/:memberId',
  asyncHandler(async (req, res) => {
    const member = await TeamMember.findById(req.params.memberId);
    if (!member) {
      throw new AppError('Team member not found.', 404, 'MEMBER_NOT_FOUND');
    }

    await Promise.all([
      Task.updateMany(
        { hackathonId: member.hackathonId, assignees: member._id },
        { $pull: { assignees: member._id } }
      ),
      Project.updateMany(
        { hackathonId: member.hackathonId, assignedMembers: member._id },
        { $pull: { assignedMembers: member._id } }
      ),
      Notification.deleteMany({ recipientType: 'member', recipientId: member._id }),
      TeamMember.findByIdAndDelete(member._id),
    ]);

    await recordActivity({
      hackathonId: member.hackathonId,
      actorType: 'admin',
      actorName: req.auth.actorName,
      action: 'member_removed',
      entityType: 'member',
      entityId: member._id,
      entityTitle: member.fullName || member.firstName,
      description: `Removed team member ${member.fullName || member.firstName}.`,
    });

    res.json({ success: true, message: 'Team member removed.' });
  })
);

// Quick task reassignment from Global Workload view
router.post(
  '/tasks/:taskId/reassign',
  asyncHandler(async (req, res) => {
    const task = await Task.findById(req.params.taskId);
    if (!task) {
      throw new AppError('Task not found.', 404, 'TASK_NOT_FOUND');
    }

    const assigneeIds = Array.isArray(req.body?.assignees) ? req.body.assignees : [];
    const validMembers = await TeamMember.find({
      _id: { $in: assigneeIds },
      hackathonId: task.hackathonId,
      isActive: true,
    })
      .select('_id firstName fullName')
      .lean();

    if (validMembers.length !== assigneeIds.length) {
      throw new AppError(
        'All assignees must be active members of the task’s hackathon.',
        400,
        'INVALID_ASSIGNEES'
      );
    }

    const prevSet = new Set(task.assignees.map((id) => String(id)));
    task.assignees = validMembers.map((m) => m._id);
    await task.save();

    const names = validMembers.map((m) => m.fullName || m.firstName).join(', ') || 'Unassigned';
    await recordActivity({
      hackathonId: task.hackathonId,
      actorType: 'admin',
      actorName: req.auth.actorName,
      action: 'task_assigned',
      entityType: 'task',
      entityId: task._id,
      entityTitle: task.title,
      description: `Reassigned "${task.title}" to ${names}.`,
    });

    for (const m of validMembers) {
      if (!prevSet.has(String(m._id))) {
        await createNotification({
          recipientType: 'member',
          recipientId: m._id,
          hackathonId: task.hackathonId,
          type: 'task_reassigned',
          title: `Task assigned: ${task.title}`,
          message: `You were assigned "${task.title}".`,
          relatedEntityType: 'task',
          relatedEntityId: task._id,
        });
      }
    }

    res.json({ success: true, data: task });
  })
);

router.post(
  '/deadline-sweep',
  asyncHandler(async (_req, res) => {
    const result = await runDeadlineReminderSweep();
    res.json({ success: true, data: result });
  })
);

export default router;
