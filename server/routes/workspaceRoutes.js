import express from 'express';
import { Project } from '../models/Project.js';
import { Task, TASK_PRIORITIES, TASK_STATUSES } from '../models/Task.js';
import { TeamMember } from '../models/TeamMember.js';
import { Activity } from '../models/Activity.js';
import { Announcement } from '../models/Announcement.js';
import { MediaAsset } from '../models/MediaAsset.js';
import { requireHackathonAccess } from '../middleware/auth.js';
import { requireDatabase } from '../middleware/requireDb.js';
import { logoUploadMiddleware, validateUploadedImageBuffer } from '../middleware/upload.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import { recordActivity } from '../services/activityService.js';
import { createNotification, notifyHackathonTeam } from '../services/notificationService.js';
import { validateTaskDependencies } from '../services/dependencyService.js';
import {
  analyzeDeadline,
  computeHackathonHealth,
  computeMemberWorkloads,
  computeProjectProgress,
  enrichTasksWithIntelligence,
} from '../services/intelligenceService.js';

const router = express.Router();

// Enforce strict hackathon isolation on all workspace routes
router.use('/:hackathonId', requireDatabase, requireHackathonAccess);

async function buildWorkspaceSnapshot(hackathon) {
  const now = new Date();
  const hackathonId = hackathon._id;

  const [members, projects, tasks, activities, announcements] = await Promise.all([
    TeamMember.find({ hackathonId }).sort({ createdAt: 1 }).lean(),
    Project.find({ hackathonId }).sort({ createdAt: -1 }).lean(),
    Task.find({ hackathonId }).sort({ deadline: 1, createdAt: -1 }).lean(),
    Activity.find({ hackathonId }).sort({ timestamp: -1 }).limit(50).lean(),
    Announcement.find({ hackathonId }).sort({ isPinned: -1, createdAt: -1 }).lean(),
  ]);

  const safeMembers = members.map((m) => ({
    _id: String(m._id),
    hackathonId: String(m.hackathonId),
    firstName: m.firstName,
    fullName: m.fullName,
    role: m.role,
    specialization: m.specialization,
    isActive: m.isActive,
  }));
  const memberMap = new Map(safeMembers.map((m) => [m._id, m]));
  const projectMap = new Map(projects.map((p) => [String(p._id), p]));

  const enrichedTasks = enrichTasksWithIntelligence(tasks, members, now).map((t) => {
    const proj = projectMap.get(String(t.projectId));
    return {
      ...t,
      projectName: proj?.name || 'Project',
      projectLogoUrl: proj?.logoUrl || hackathon.logoUrl || '',
      assigneeDetails: (t.assignees || [])
        .map((aId) => memberMap.get(String(aId)))
        .filter(Boolean),
    };
  });

  const projectsWithProgress = projects.map((p) => {
    const pTasks = enrichedTasks.filter((t) => String(t.projectId) === String(p._id));
    const progress = computeProjectProgress(pTasks);
    return {
      ...p,
      progress,
      deadlineMeta: analyzeDeadline(p.deadline, p.status === 'completed' ? 'completed' : 'active', now),
      assignedMemberDetails: (p.assignedMembers || [])
        .map((mId) => memberMap.get(String(mId)))
        .filter(Boolean),
    };
  });

  const workloads = computeMemberWorkloads(members, tasks, now);
  const health = computeHackathonHealth(hackathon, enrichedTasks, now);

  const unfinished = enrichedTasks.filter((t) => t.status !== 'completed');
  const priorityQueue = [...unfinished]
    .sort((a, b) => (b.intelligence?.urgencyScore || 0) - (a.intelligence?.urgencyScore || 0))
    .slice(0, 8);

  const upcomingDeadlines = [...unfinished]
    .filter((t) => Boolean(t.deadline))
    .sort((a, b) => new Date(a.deadline) - new Date(b.deadline))
    .slice(0, 10);

  return {
    hackathon: {
      ...hackathon,
      deadlineMeta: analyzeDeadline(hackathon.mainDeadline, hackathon.status, now),
    },
    health,
    stats: health.stats,
    projects: projectsWithProgress,
    tasks: enrichedTasks,
    members: safeMembers,
    workloads,
    priorityQueue,
    upcomingDeadlines,
    activities,
    announcements,
  };
}

// Workspace Overview Snapshot
router.get(
  '/:hackathonId/overview',
  asyncHandler(async (req, res) => {
    const snapshot = await buildWorkspaceSnapshot(req.hackathon);
    res.json({ success: true, data: snapshot });
  })
);

// =========================================================================
// PROJECTS
// =========================================================================
router.get(
  '/:hackathonId/projects',
  asyncHandler(async (req, res) => {
    const snapshot = await buildWorkspaceSnapshot(req.hackathon);
    res.json({ success: true, data: snapshot.projects });
  })
);

router.post(
  '/:hackathonId/projects',
  asyncHandler(async (req, res) => {
    if (!req.auth.isAdmin) {
      throw new AppError('Only the administrator can create projects.', 403, 'ADMIN_ONLY');
    }

    const { name, description = '', category = 'Core System', assignedMembers = [], startDate, deadline, status = 'active' } = req.body || {};
    if (!name || !deadline) {
      throw new AppError('Project name and deadline are required.', 400, 'MISSING_PROJECT_FIELDS');
    }

    const validMembers = await TeamMember.find({
      _id: { $in: assignedMembers },
      hackathonId: req.hackathon._id,
    })
      .select('_id')
      .lean();

    const project = await Project.create({
      hackathonId: req.hackathon._id,
      name: String(name).trim(),
      description: String(description).trim(),
      category: String(category).trim(),
      assignedMembers: validMembers.map((m) => m._id),
      startDate: startDate ? new Date(startDate) : new Date(),
      deadline: new Date(deadline),
      status,
    });

    await recordActivity({
      hackathonId: req.hackathon._id,
      actorType: 'admin',
      actorName: req.auth.actorName,
      action: 'project_created',
      entityType: 'project',
      entityId: project._id,
      entityTitle: project.name,
      description: `Created project "${project.name}".`,
    });

    await notifyHackathonTeam({
      hackathonId: req.hackathon._id,
      type: 'project_created',
      title: `New project: ${project.name}`,
      message: `${req.auth.actorName} created project "${project.name}" in ${req.hackathon.name}.`,
      relatedEntityType: 'project',
      relatedEntityId: project._id,
    });

    res.status(201).json({ success: true, data: project });
  })
);

router.patch(
  '/:hackathonId/projects/:projectId',
  asyncHandler(async (req, res) => {
    if (!req.auth.isAdmin) {
      throw new AppError('Only the administrator can modify projects.', 403, 'ADMIN_ONLY');
    }

    const project = await Project.findOne({
      _id: req.params.projectId,
      hackathonId: req.hackathon._id,
    });
    if (!project) {
      throw new AppError('Project not found in this hackathon.', 404, 'PROJECT_NOT_FOUND');
    }

    const fields = ['name', 'description', 'category', 'startDate', 'deadline', 'status'];
    for (const f of fields) {
      if (req.body[f] !== undefined) project[f] = req.body[f];
    }
    if (Array.isArray(req.body.assignedMembers)) {
      const validMembers = await TeamMember.find({
        _id: { $in: req.body.assignedMembers },
        hackathonId: req.hackathon._id,
      })
        .select('_id')
        .lean();
      project.assignedMembers = validMembers.map((m) => m._id);
    }

    await project.save();

    await recordActivity({
      hackathonId: req.hackathon._id,
      actorType: 'admin',
      actorName: req.auth.actorName,
      action: 'project_updated',
      entityType: 'project',
      entityId: project._id,
      entityTitle: project.name,
      description: `Updated project "${project.name}".`,
    });

    res.json({ success: true, data: project });
  })
);

router.post(
  '/:hackathonId/projects/:projectId/logo',
  logoUploadMiddleware,
  asyncHandler(async (req, res) => {
    if (!req.auth.isAdmin) {
      throw new AppError('Only the administrator can update project logos.', 403, 'ADMIN_ONLY');
    }
    if (!req.file) {
      throw new AppError('Please select a logo image file.', 400, 'MISSING_FILE');
    }
    validateUploadedImageBuffer(req.file);

    const project = await Project.findOne({
      _id: req.params.projectId,
      hackathonId: req.hackathon._id,
    });
    if (!project) {
      throw new AppError('Project not found in this hackathon.', 404, 'PROJECT_NOT_FOUND');
    }

    const prevAsset = project.logoAssetId;
    const asset = await MediaAsset.create({
      data: req.file.buffer,
      mimeType: req.file.mimetype,
      originalName: req.file.originalname,
      size: req.file.size,
    });

    project.logoAssetId = asset._id;
    project.logoUrl = `/api/public/assets/${asset._id}`;
    await project.save();

    if (prevAsset) {
      await MediaAsset.findByIdAndDelete(prevAsset).catch(() => {});
    }

    res.json({ success: true, data: { logoUrl: project.logoUrl } });
  })
);

router.delete(
  '/:hackathonId/projects/:projectId',
  asyncHandler(async (req, res) => {
    if (!req.auth.isAdmin) {
      throw new AppError('Only the administrator can delete projects.', 403, 'ADMIN_ONLY');
    }

    const project = await Project.findOne({
      _id: req.params.projectId,
      hackathonId: req.hackathon._id,
    });
    if (!project) {
      throw new AppError('Project not found.', 404, 'PROJECT_NOT_FOUND');
    }

    const taskIds = await Task.find({ projectId: project._id }).distinct('_id');
    await Promise.all([
      Task.updateMany(
        { hackathonId: req.hackathon._id, dependencies: { $in: taskIds } },
        { $pull: { dependencies: { $in: taskIds } } }
      ),
      Task.deleteMany({ projectId: project._id }),
      Project.findByIdAndDelete(project._id),
    ]);

    await recordActivity({
      hackathonId: req.hackathon._id,
      actorType: 'admin',
      actorName: req.auth.actorName,
      action: 'project_deleted',
      entityType: 'project',
      entityId: project._id,
      entityTitle: project.name,
      description: `Deleted project "${project.name}" and its tasks.`,
    });

    res.json({ success: true, message: 'Project deleted.' });
  })
);

// =========================================================================
// TASKS & FEATURES
// =========================================================================
router.get(
  '/:hackathonId/tasks',
  asyncHandler(async (req, res) => {
    const snapshot = await buildWorkspaceSnapshot(req.hackathon);
    let tasks = snapshot.tasks;

    if (req.query.projectId) {
      tasks = tasks.filter((t) => String(t.projectId) === String(req.query.projectId));
    }
    if (req.query.status) {
      tasks = tasks.filter((t) => t.status === req.query.status);
    }
    if (req.query.priority) {
      tasks = tasks.filter((t) => t.priority === req.query.priority);
    }
    if (req.query.assigneeId) {
      tasks = tasks.filter((t) =>
        (t.assignees || []).some((id) => String(id) === String(req.query.assigneeId))
      );
    }
    if (req.query.mine === 'true' && req.auth.actorId) {
      tasks = tasks.filter((t) =>
        (t.assignees || []).some((id) => String(id) === String(req.auth.actorId))
      );
    }

    res.json({ success: true, data: tasks });
  })
);

function resolveTaskSchedule({ deadline, targetDays }) {
  const hasExplicitTargetDays =
    targetDays !== undefined && targetDays !== null && String(targetDays).trim() !== '';
  const parsedTargetDays = hasExplicitTargetDays ? Math.max(0, Number(targetDays)) : null;

  if (deadline) {
    const dl = new Date(deadline);
    if (!Number.isNaN(dl.getTime())) {
      const computedDays =
        parsedTargetDays !== null
          ? parsedTargetDays
          : Math.max(0, Math.ceil((dl.getTime() - Date.now()) / 86400000));
      return { deadline: dl, targetDays: computedDays };
    }
  }

  if (parsedTargetDays !== null && !Number.isNaN(parsedTargetDays)) {
    const dl = new Date();
    dl.setDate(dl.getDate() + parsedTargetDays);
    dl.setHours(23, 59, 0, 0);
    return { deadline: dl, targetDays: parsedTargetDays };
  }

  return { deadline: null, targetDays: null };
}

function formatRoleAssignmentMessage({ taskTitle, projectName, memberRole, roleGuidance, deadline, targetDays }) {
  const parts = [`You were assigned "${taskTitle}" in ${projectName}`];
  if (memberRole) parts.push(`Role: ${memberRole}`);
  if (targetDays !== null && targetDays !== undefined) {
    parts.push(targetDays === 0 ? 'Target: Today' : `Target: Over in ${targetDays} day(s)`);
  } else if (deadline) {
    parts.push(`Due: ${new Date(deadline).toDateString()}`);
  } else {
    parts.push('Flexible deadline');
  }
  if (roleGuidance) parts.push(`Scope: ${roleGuidance}`);
  return parts.join(' · ');
}

router.post(
  '/:hackathonId/tasks',
  asyncHandler(async (req, res) => {
    const {
      projectId,
      title,
      description = '',
      assignees = [],
      priority = 'medium',
      status = 'not_started',
      estimatedHours = 4,
      actualHours = 0,
      startDate,
      deadline = null,
      targetDays = null,
      roleGuidance = '',
      dependencies = [],
      notes = '',
    } = req.body || {};

    if (!projectId || !title) {
      throw new AppError('Project and task title are required.', 400, 'MISSING_TASK_FIELDS');
    }

    const project = await Project.findOne({ _id: projectId, hackathonId: req.hackathon._id }).lean();
    if (!project) {
      throw new AppError('Selected project does not belong to this hackathon.', 400, 'INVALID_PROJECT');
    }

    if (!TASK_PRIORITIES.includes(priority)) {
      throw new AppError('Invalid task priority.', 400, 'INVALID_PRIORITY');
    }
    if (!TASK_STATUSES.includes(status)) {
      throw new AppError('Invalid task status.', 400, 'INVALID_STATUS');
    }

    const assigneeList = Array.isArray(assignees) ? assignees : [assignees].filter(Boolean);
    const validMembers = await TeamMember.find({
      _id: { $in: assigneeList },
      hackathonId: req.hackathon._id,
      isActive: true,
    })
      .select('_id firstName fullName role')
      .lean();

    if (validMembers.length !== assigneeList.length) {
      throw new AppError('One or more assignees do not belong to this hackathon.', 400, 'INVALID_ASSIGNEES');
    }

    const validDeps = await validateTaskDependencies({
      hackathonId: req.hackathon._id,
      dependencyIds: dependencies,
    });

    const schedule = resolveTaskSchedule({ deadline, targetDays });

    const task = await Task.create({
      hackathonId: req.hackathon._id,
      projectId: project._id,
      title: String(title).trim(),
      description: String(description).trim(),
      assignees: validMembers.map((m) => m._id),
      priority,
      status,
      estimatedHours: Number(estimatedHours || 0),
      actualHours: Number(actualHours || 0),
      startDate: startDate ? new Date(startDate) : new Date(),
      deadline: schedule.deadline,
      targetDays: schedule.targetDays,
      roleGuidance: String(roleGuidance || '').trim(),
      dependencies: validDeps,
      notes: String(notes).trim(),
      createdBy: req.auth.actorName,
      completedAt: status === 'completed' ? new Date() : null,
    });

    await recordActivity({
      hackathonId: req.hackathon._id,
      actorType: req.auth.isAdmin ? 'admin' : 'member',
      actorId: req.auth.actorId,
      actorName: req.auth.actorName,
      action: 'task_created',
      entityType: 'task',
      entityId: task._id,
      entityTitle: task.title,
      description: `${req.auth.actorName} created task "${task.title}" in ${project.name}.`,
    });

    for (const m of validMembers) {
      if (String(m._id) !== String(req.auth.actorId)) {
        await createNotification({
          recipientType: 'member',
          recipientId: m._id,
          hackathonId: req.hackathon._id,
          type: 'task_assigned',
          title: `New task (${m.role}): ${task.title}`,
          message: formatRoleAssignmentMessage({
            taskTitle: task.title,
            projectName: project.name,
            memberRole: m.role,
            roleGuidance: task.roleGuidance,
            deadline: task.deadline,
            targetDays: task.targetDays,
          }),
          relatedEntityType: 'task',
          relatedEntityId: task._id,
        });
      }
    }

    res.status(201).json({ success: true, data: task });
  })
);

// Dynamic multi-task / sprint batch creation
router.post(
  '/:hackathonId/tasks/batch',
  asyncHandler(async (req, res) => {
    const items = Array.isArray(req.body?.tasks) ? req.body.tasks : [];
    if (!items.length || items.length > 40) {
      throw new AppError('Provide between 1 and 40 tasks in a batch.', 400, 'INVALID_BATCH');
    }

    const [projects, activeMembers] = await Promise.all([
      Project.find({ hackathonId: req.hackathon._id }).lean(),
      TeamMember.find({ hackathonId: req.hackathon._id, isActive: true })
        .select('_id firstName fullName role')
        .lean(),
    ]);
    const projectMap = new Map(projects.map((p) => [String(p._id), p]));
    const memberMap = new Map(activeMembers.map((m) => [String(m._id), m]));

    const createdTasks = [];
    for (const raw of items) {
      const title = String(raw?.title || '').trim();
      const projectId = String(raw?.projectId || req.body?.defaultProjectId || '');
      const project = projectMap.get(projectId);
      if (!title || !project) {
        throw new AppError('Every task in a batch must have a title and valid project.', 400, 'INVALID_BATCH_ITEM');
      }

      const priority = TASK_PRIORITIES.includes(raw.priority) ? raw.priority : 'medium';
      const status = TASK_STATUSES.includes(raw.status) ? raw.status : 'not_started';
      const rawAssignees = Array.isArray(raw.assignees) ? raw.assignees : [];
      const validAssignees = rawAssignees.map((id) => memberMap.get(String(id))).filter(Boolean);
      const schedule = resolveTaskSchedule({
        deadline: raw.deadline || null,
        targetDays: raw.targetDays ?? null,
      });

      const task = await Task.create({
        hackathonId: req.hackathon._id,
        projectId: project._id,
        title,
        description: String(raw.description || '').trim(),
        assignees: validAssignees.map((m) => m._id),
        priority,
        status,
        estimatedHours: Number(raw.estimatedHours ?? 4),
        actualHours: 0,
        startDate: new Date(),
        deadline: schedule.deadline,
        targetDays: schedule.targetDays,
        roleGuidance: String(raw.roleGuidance || '').trim(),
        dependencies: [],
        notes: String(raw.notes || '').trim(),
        createdBy: req.auth.actorName,
        completedAt: status === 'completed' ? new Date() : null,
      });
      createdTasks.push({ task, project, validAssignees });
    }

    await recordActivity({
      hackathonId: req.hackathon._id,
      actorType: req.auth.isAdmin ? 'admin' : 'member',
      actorId: req.auth.actorId,
      actorName: req.auth.actorName,
      action: 'tasks_batch_created',
      entityType: 'task',
      entityTitle: `${createdTasks.length} tasks`,
      description: `${req.auth.actorName} launched ${createdTasks.length} sprint tasks in ${req.hackathon.name}.`,
    });

    for (const { task, project, validAssignees } of createdTasks) {
      for (const m of validAssignees) {
        if (String(m._id) !== String(req.auth.actorId)) {
          await createNotification({
            recipientType: 'member',
            recipientId: m._id,
            hackathonId: req.hackathon._id,
            type: 'task_assigned',
            title: `New task (${m.role}): ${task.title}`,
            message: formatRoleAssignmentMessage({
              taskTitle: task.title,
              projectName: project.name,
              memberRole: m.role,
              roleGuidance: task.roleGuidance,
              deadline: task.deadline,
              targetDays: task.targetDays,
            }),
            relatedEntityType: 'task',
            relatedEntityId: task._id,
          });
        }
      }
    }

    res.status(201).json({
      success: true,
      data: createdTasks.map((c) => c.task),
    });
  })
);

router.patch(
  '/:hackathonId/tasks/:taskId',
  asyncHandler(async (req, res) => {
    const task = await Task.findOne({
      _id: req.params.taskId,
      hackathonId: req.hackathon._id,
    });
    if (!task) {
      throw new AppError('Task not found in this hackathon.', 404, 'TASK_NOT_FOUND');
    }

    // Role-based field permissions:
    // Admin can edit all fields.
    // Team members can update status, actualHours, and notes on tasks assigned to them.
    if (!req.auth.isAdmin) {
      const isAssigned = task.assignees.some(
        (id) => String(id) === String(req.auth.actorId)
      );
      if (!isAssigned) {
        throw new AppError(
          'You can only update progress and status on tasks assigned to you.',
          403,
          'TASK_UPDATE_FORBIDDEN'
        );
      }

      const forbiddenKeys = [
        'title',
        'description',
        'projectId',
        'assignees',
        'priority',
        'estimatedHours',
        'startDate',
        'deadline',
        'targetDays',
        'roleGuidance',
        'dependencies',
      ].filter((k) => req.body[k] !== undefined);

      if (forbiddenKeys.length > 0) {
        throw new AppError(
          `Only the administrator can edit: ${forbiddenKeys.join(', ')}.`,
          403,
          'ADMIN_FIELD_RESTRICTED'
        );
      }
    }

    const prevStatus = task.status;
    const prevPriority = task.priority;
    const prevDeadline = task.deadline ? task.deadline.toISOString() : '';
    const prevAssignees = new Set(task.assignees.map((id) => String(id)));

    if (req.body.title !== undefined) task.title = String(req.body.title).trim();
    if (req.body.description !== undefined) task.description = String(req.body.description).trim();
    if (req.body.roleGuidance !== undefined) task.roleGuidance = String(req.body.roleGuidance).trim();
    if (req.body.notes !== undefined) task.notes = String(req.body.notes).trim();
    if (req.body.actualHours !== undefined) task.actualHours = Math.max(0, Number(req.body.actualHours));
    if (req.body.estimatedHours !== undefined) task.estimatedHours = Math.max(0, Number(req.body.estimatedHours));
    if (req.body.startDate !== undefined) task.startDate = new Date(req.body.startDate);
    if (req.body.deadline !== undefined || req.body.targetDays !== undefined) {
      const schedule = resolveTaskSchedule({
        deadline: req.body.deadline === '' ? null : (req.body.deadline ?? task.deadline),
        targetDays: req.body.targetDays,
      });
      task.deadline = schedule.deadline;
      task.targetDays = schedule.targetDays;
    }

    if (req.body.projectId !== undefined) {
      const proj = await Project.findOne({
        _id: req.body.projectId,
        hackathonId: req.hackathon._id,
      }).lean();
      if (!proj) throw new AppError('Invalid project for this hackathon.', 400, 'INVALID_PROJECT');
      task.projectId = proj._id;
    }

    if (req.body.priority !== undefined) {
      if (!TASK_PRIORITIES.includes(req.body.priority)) {
        throw new AppError('Invalid task priority.', 400, 'INVALID_PRIORITY');
      }
      task.priority = req.body.priority;
    }

    if (req.body.status !== undefined) {
      if (!TASK_STATUSES.includes(req.body.status)) {
        throw new AppError('Invalid task status.', 400, 'INVALID_STATUS');
      }
      task.status = req.body.status;
      task.completedAt = req.body.status === 'completed' ? new Date() : null;
    }

    let newlyAssignedMembers = [];
    if (req.body.assignees !== undefined) {
      const assigneeIds = Array.isArray(req.body.assignees) ? req.body.assignees : [];
      const validMembers = await TeamMember.find({
        _id: { $in: assigneeIds },
        hackathonId: req.hackathon._id,
        isActive: true,
      })
        .select('_id firstName fullName')
        .lean();

      if (validMembers.length !== assigneeIds.length) {
        throw new AppError('One or more assignees are invalid.', 400, 'INVALID_ASSIGNEES');
      }
      task.assignees = validMembers.map((m) => m._id);
      newlyAssignedMembers = validMembers.filter((m) => !prevAssignees.has(String(m._id)));
    }

    if (req.body.dependencies !== undefined) {
      task.dependencies = await validateTaskDependencies({
        hackathonId: req.hackathon._id,
        taskId: task._id,
        dependencyIds: req.body.dependencies,
      });
    }

    await task.save();

    const actorMeta = {
      hackathonId: req.hackathon._id,
      actorType: req.auth.isAdmin ? 'admin' : 'member',
      actorId: req.auth.actorId,
      actorName: req.auth.actorName,
      entityType: 'task',
      entityId: task._id,
      entityTitle: task.title,
    };

    // Record accurate activity events & emit notifications
    if (task.status !== prevStatus) {
      const isCompleted = task.status === 'completed';
      const isBlocked = task.status === 'blocked';
      await recordActivity({
        ...actorMeta,
        action: isCompleted ? 'task_completed' : 'task_status_updated',
        description: isCompleted
          ? `${req.auth.actorName} completed "${task.title}".`
          : `${req.auth.actorName} moved "${task.title}" to ${task.status.replace('_', ' ')}.`,
      });

      if (isCompleted) {
        // Notify admin and team
        await notifyHackathonTeam({
          hackathonId: req.hackathon._id,
          type: 'task_completed',
          title: `Task completed: ${task.title}`,
          message: `${req.auth.actorName} completed "${task.title}" in ${req.hackathon.name}.`,
          relatedEntityType: 'task',
          relatedEntityId: task._id,
          excludeMemberId: req.auth.actorId,
          includeAdmin: true,
        });

        // Check if any dependent tasks are now completely unblocked
        const waitingTasks = await Task.find({
          hackathonId: req.hackathon._id,
          dependencies: task._id,
          status: { $ne: 'completed' },
        })
          .populate('dependencies', 'status')
          .lean();

        for (const wt of waitingTasks) {
          const stillPendingDeps = (wt.dependencies || []).some((d) => d.status !== 'completed');
          if (!stillPendingDeps) {
            for (const mId of wt.assignees || []) {
              await createNotification({
                recipientType: 'member',
                recipientId: mId,
                hackathonId: req.hackathon._id,
                type: 'dependency_unblocked',
                title: `Dependency completed: ${wt.title}`,
                message: `Prerequisite "${task.title}" is done — "${wt.title}" is ready to proceed.`,
                relatedEntityType: 'task',
                relatedEntityId: wt._id,
              });
            }
          }
        }
      } else if (isBlocked) {
        await createNotification({
          recipientType: 'admin',
          recipientId: null,
          hackathonId: req.hackathon._id,
          type: 'task_blocked',
          title: `Task blocked: ${task.title}`,
          message: `${req.auth.actorName} marked "${task.title}" as blocked.`,
          relatedEntityType: 'task',
          relatedEntityId: task._id,
        });
      }
    }

    if (task.priority !== prevPriority) {
      await recordActivity({
        ...actorMeta,
        action: 'priority_changed',
        description: `${req.auth.actorName} changed priority of "${task.title}" to ${task.priority}.`,
      });
    }

    if (task.deadline && task.deadline.toISOString() !== prevDeadline) {
      await recordActivity({
        ...actorMeta,
        action: 'deadline_changed',
        description: `${req.auth.actorName} updated deadline for "${task.title}".`,
      });
      for (const mId of task.assignees || []) {
        await createNotification({
          recipientType: 'member',
          recipientId: mId,
          hackathonId: req.hackathon._id,
          type: 'deadline_changed',
          title: `Deadline updated: ${task.title}`,
          message: `The deadline for "${task.title}" was updated to ${task.deadline.toDateString()}.`,
          relatedEntityType: 'task',
          relatedEntityId: task._id,
        });
      }
    }

    if (newlyAssignedMembers.length > 0) {
      const names = newlyAssignedMembers.map((m) => m.fullName || m.firstName).join(', ');
      await recordActivity({
        ...actorMeta,
        action: 'task_assigned',
        description: `${req.auth.actorName} assigned "${task.title}" to ${names}.`,
      });
      for (const m of newlyAssignedMembers) {
        await createNotification({
          recipientType: 'member',
          recipientId: m._id,
          hackathonId: req.hackathon._id,
          type: 'task_assigned',
          title: `Task assigned: ${task.title}`,
          message: `You were assigned "${task.title}" in ${req.hackathon.name}.`,
          relatedEntityType: 'task',
          relatedEntityId: task._id,
        });
      }
    }

    res.json({ success: true, data: task });
  })
);

router.delete(
  '/:hackathonId/tasks/:taskId',
  asyncHandler(async (req, res) => {
    if (!req.auth.isAdmin) {
      throw new AppError('Only the administrator can delete tasks.', 403, 'ADMIN_ONLY');
    }

    const task = await Task.findOne({
      _id: req.params.taskId,
      hackathonId: req.hackathon._id,
    });
    if (!task) {
      throw new AppError('Task not found.', 404, 'TASK_NOT_FOUND');
    }

    await Promise.all([
      Task.updateMany(
        { hackathonId: req.hackathon._id, dependencies: task._id },
        { $pull: { dependencies: task._id } }
      ),
      Task.findByIdAndDelete(task._id),
    ]);

    await recordActivity({
      hackathonId: req.hackathon._id,
      actorType: 'admin',
      actorName: req.auth.actorName,
      action: 'task_deleted',
      entityType: 'task',
      entityId: task._id,
      entityTitle: task.title,
      description: `Deleted task "${task.title}".`,
    });

    res.json({ success: true, message: 'Task deleted.' });
  })
);

// =========================================================================
// TEAM, ACTIVITIES & ANNOUNCEMENTS
// =========================================================================
router.get(
  '/:hackathonId/team',
  asyncHandler(async (req, res) => {
    const snapshot = await buildWorkspaceSnapshot(req.hackathon);
    res.json({
      success: true,
      data: {
        members: snapshot.members,
        workloads: snapshot.workloads,
      },
    });
  })
);

router.get(
  '/:hackathonId/activities',
  asyncHandler(async (req, res) => {
    const activities = await Activity.find({ hackathonId: req.hackathon._id })
      .sort({ timestamp: -1 })
      .limit(100)
      .lean();
    res.json({ success: true, data: activities });
  })
);

router.get(
  '/:hackathonId/announcements',
  asyncHandler(async (req, res) => {
    const announcements = await Announcement.find({ hackathonId: req.hackathon._id })
      .sort({ isPinned: -1, createdAt: -1 })
      .lean();
    res.json({ success: true, data: announcements });
  })
);

router.post(
  '/:hackathonId/announcements',
  asyncHandler(async (req, res) => {
    if (!req.auth.isAdmin) {
      throw new AppError('Only the administrator can post announcements.', 403, 'ADMIN_ONLY');
    }

    const { title, message, priority = 'normal', isPinned = false } = req.body || {};
    if (!title || !message) {
      throw new AppError('Announcement title and message are required.', 400, 'MISSING_ANNOUNCEMENT_FIELDS');
    }

    const announcement = await Announcement.create({
      hackathonId: req.hackathon._id,
      title: String(title).trim(),
      message: String(message).trim(),
      priority: ['normal', 'important', 'urgent'].includes(priority) ? priority : 'normal',
      isPinned: Boolean(isPinned),
      createdBy: req.auth.actorName,
    });

    await recordActivity({
      hackathonId: req.hackathon._id,
      actorType: 'admin',
      actorName: req.auth.actorName,
      action: 'announcement_created',
      entityType: 'announcement',
      entityId: announcement._id,
      entityTitle: announcement.title,
      description: `Posted announcement: "${announcement.title}".`,
    });

    await notifyHackathonTeam({
      hackathonId: req.hackathon._id,
      type: 'announcement',
      title: `Announcement: ${announcement.title}`,
      message: announcement.message.slice(0, 200),
      relatedEntityType: 'announcement',
      relatedEntityId: announcement._id,
    });

    res.status(201).json({ success: true, data: announcement });
  })
);

router.patch(
  '/:hackathonId/announcements/:announcementId',
  asyncHandler(async (req, res) => {
    if (!req.auth.isAdmin) {
      throw new AppError('Only the administrator can update announcements.', 403, 'ADMIN_ONLY');
    }
    const announcement = await Announcement.findOneAndUpdate(
      { _id: req.params.announcementId, hackathonId: req.hackathon._id },
      {
        $set: {
          ...(req.body.title !== undefined ? { title: String(req.body.title).trim() } : {}),
          ...(req.body.message !== undefined ? { message: String(req.body.message).trim() } : {}),
          ...(req.body.priority !== undefined ? { priority: req.body.priority } : {}),
          ...(req.body.isPinned !== undefined ? { isPinned: Boolean(req.body.isPinned) } : {}),
        },
      },
      { new: true }
    );
    if (!announcement) {
      throw new AppError('Announcement not found.', 404, 'ANNOUNCEMENT_NOT_FOUND');
    }
    res.json({ success: true, data: announcement });
  })
);

router.delete(
  '/:hackathonId/announcements/:announcementId',
  asyncHandler(async (req, res) => {
    if (!req.auth.isAdmin) {
      throw new AppError('Only the administrator can delete announcements.', 403, 'ADMIN_ONLY');
    }
    const deleted = await Announcement.findOneAndDelete({
      _id: req.params.announcementId,
      hackathonId: req.hackathon._id,
    });
    if (!deleted) {
      throw new AppError('Announcement not found.', 404, 'ANNOUNCEMENT_NOT_FOUND');
    }
    res.json({ success: true, message: 'Announcement deleted.' });
  })
);

export default router;
