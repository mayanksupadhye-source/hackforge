import { Hackathon } from '../models/Hackathon.js';
import { Task } from '../models/Task.js';
import { createNotification, notifyHackathonTeam } from './notificationService.js';
import { analyzeDeadline } from './intelligenceService.js';

export async function runDeadlineReminderSweep(now = new Date()) {
  const activeHackathons = await Hackathon.find({
    status: { $in: ['planning', 'active'] },
  }).lean();

  const hackathonMap = new Map(activeHackathons.map((h) => [String(h._id), h]));
  const activeIds = activeHackathons.map((h) => h._id);
  if (!activeIds.length) return { checkedTasks: 0, notificationsCreated: 0 };

  let notificationsCreated = 0;

  // Check hackathon main deadlines
  for (const h of activeHackathons) {
    const dl = analyzeDeadline(h.mainDeadline, h.status, now);
    let bucket = '';
    if (dl.isOverdue) bucket = 'hack_overdue';
    else if (dl.isDueToday) bucket = 'hack_due_today';
    else if (dl.isDueWithin3Days) bucket = 'hack_due_3d';

    if (bucket) {
      const dedupePrefix = `${bucket}:${h._id}:${new Date(h.mainDeadline).toISOString().slice(0, 10)}`;
      const created = await notifyHackathonTeam({
        hackathonId: h._id,
        type: 'hackathon_deadline',
        title: `${h.name}: Main deadline ${dl.label.toLowerCase()}`,
        message: `Team ${h.teamName}'s main development deadline is ${dl.label.toLowerCase()}.`,
        relatedEntityType: 'hackathon',
        relatedEntityId: h._id,
        includeAdmin: true,
        dedupePrefix,
      });
      notificationsCreated += created.length;
    }
  }

  // Check unfinished task deadlines (skip flexible tasks without deadlines)
  const tasks = await Task.find({
    hackathonId: { $in: activeIds },
    status: { $ne: 'completed' },
    deadline: { $ne: null },
  }).lean();

  for (const task of tasks) {
    if (!task.deadline) continue;
    const dl = analyzeDeadline(task.deadline, task.status, now);
    const h = hackathonMap.get(String(task.hackathonId));
    if (!h) continue;

    let bucket = '';
    let type = '';
    let title = '';
    let message = '';

    if (dl.isOverdue) {
      bucket = 'task_overdue';
      type = 'task_overdue';
      title = `Overdue task: ${task.title}`;
      message = `"${task.title}" in ${h.name} is ${dl.label.toLowerCase()}.`;
    } else if (dl.isDueToday || dl.isDueTomorrow) {
      bucket = dl.isDueToday ? 'task_due_today' : 'task_due_tomorrow';
      type = 'task_deadline_approaching';
      title = `Deadline approaching: ${task.title}`;
      message = `"${task.title}" in ${h.name} is ${dl.label.toLowerCase()}.`;
    }

    if (!bucket) continue;

    const dlKey = new Date(task.deadline).toISOString().slice(0, 10);
    const baseKey = `${bucket}:${task._id}:${dlKey}`;

    for (const memberId of task.assignees || []) {
      await createNotification({
        recipientType: 'member',
        recipientId: memberId,
        hackathonId: task.hackathonId,
        type,
        title,
        message,
        relatedEntityType: 'task',
        relatedEntityId: task._id,
        dedupeKey: `${baseKey}:member:${memberId}`,
      });
      notificationsCreated += 1;
    }

    if (dl.isOverdue) {
      await createNotification({
        recipientType: 'admin',
        recipientId: null,
        hackathonId: task.hackathonId,
        type,
        title,
        message,
        relatedEntityType: 'task',
        relatedEntityId: task._id,
        dedupeKey: `${baseKey}:admin`,
      });
      notificationsCreated += 1;
    }
  }

  return { checkedTasks: tasks.length, notificationsCreated };
}

export function startDeadlineScheduler(intervalMinutes = 30) {
  const intervalMs = Math.max(5, intervalMinutes) * 60 * 1000;
  const timer = setInterval(() => {
    runDeadlineReminderSweep().catch((err) => {
      console.error('[DeadlineScheduler] Error during sweep:', err.message);
    });
  }, intervalMs);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }
  return timer;
}
