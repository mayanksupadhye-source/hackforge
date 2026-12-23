import { computeDependencyMeta } from './dependencyService.js';

const PRIORITY_WEIGHTS = {
  critical: 40,
  high: 25,
  medium: 12,
  low: 4,
};

const MS_PER_HOUR = 3600 * 1000;
const MS_PER_DAY = 24 * MS_PER_HOUR;

export function analyzeDeadline(deadline, status, now = new Date()) {
  if (status === 'completed') {
    return {
      urgency: 'completed',
      label: 'Completed',
      isOverdue: false,
      isDueToday: false,
      isDueTomorrow: false,
      isDueWithin3Days: false,
      isDueWithin7Days: false,
      hasDeadline: Boolean(deadline),
      remainingMs: 0,
      daysRemaining: 0,
      hoursRemaining: 0,
    };
  }

  if (!deadline) {
    return {
      urgency: 'none',
      label: 'Flexible (No deadline)',
      isOverdue: false,
      isDueToday: false,
      isDueTomorrow: false,
      isDueWithin3Days: false,
      isDueWithin7Days: false,
      hasDeadline: false,
      remainingMs: null,
      daysRemaining: null,
      hoursRemaining: null,
    };
  }

  const dl = new Date(deadline);

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDeadlineDay = new Date(dl.getFullYear(), dl.getMonth(), dl.getDate());
  const dayDiff = Math.round((startOfDeadlineDay - startOfToday) / MS_PER_DAY);
  const remainingMs = dl.getTime() - now.getTime();
  const hoursRemaining = Math.ceil(remainingMs / MS_PER_HOUR);
  const daysRemaining = Math.ceil(remainingMs / MS_PER_DAY);

  if (remainingMs < 0) {
    const overdueDays = Math.max(1, Math.abs(dayDiff) || Math.ceil(Math.abs(remainingMs) / MS_PER_DAY));
    const overdueHours = Math.ceil(Math.abs(remainingMs) / MS_PER_HOUR);
    const label = overdueHours < 24 ? `Overdue by ${overdueHours}h` : `Overdue by ${overdueDays}d`;
    return {
      urgency: 'overdue',
      label,
      isOverdue: true,
      isDueToday: false,
      isDueTomorrow: false,
      isDueWithin3Days: false,
      isDueWithin7Days: false,
      remainingMs,
      daysRemaining: -overdueDays,
      hoursRemaining: -overdueHours,
      overdueDays,
    };
  }

  const isDueToday = dayDiff === 0;
  const isDueTomorrow = dayDiff === 1;
  const isDueWithin3Days = remainingMs <= 3 * MS_PER_DAY;
  const isDueWithin7Days = remainingMs <= 7 * MS_PER_DAY;

  let urgency = 'upcoming';
  let label = `Due in ${Math.max(1, dayDiff)}d`;

  if (isDueToday) {
    urgency = 'today';
    label = hoursRemaining <= 12 ? `Due today (${Math.max(1, hoursRemaining)}h left)` : 'Due today';
  } else if (isDueTomorrow) {
    urgency = 'soon';
    label = 'Due tomorrow';
  } else if (isDueWithin3Days) {
    urgency = 'soon';
    label = `Due in ${dayDiff}d`;
  } else if (isDueWithin7Days) {
    urgency = 'week';
    label = `Due in ${dayDiff}d`;
  }

  return {
    urgency,
    label,
    hasDeadline: true,
    isOverdue: false,
    isDueToday,
    isDueTomorrow,
    isDueWithin3Days,
    isDueWithin7Days,
    remainingMs,
    daysRemaining: dayDiff,
    hoursRemaining,
  };
}

export function computeMemberWorkloads(members, tasks, now = new Date()) {
  const memberStats = new Map();

  for (const m of members) {
    const id = String(m._id);
    memberStats.set(id, {
      memberId: id,
      hackathonId: String(m.hackathonId),
      firstName: m.firstName,
      fullName: m.fullName || m.firstName,
      role: m.role,
      specialization: m.specialization || '',
      isActive: m.isActive,
      totalAssigned: 0,
      pendingCount: 0,
      inProgressCount: 0,
      underReviewCount: 0,
      blockedCount: 0,
      completedCount: 0,
      overdueCount: 0,
      estimatedHoursRemaining: 0,
      actualHoursLogged: 0,
      isOverloaded: false,
      overloadReasons: [],
    });
  }

  for (const t of tasks) {
    const dlMeta = analyzeDeadline(t.deadline, t.status, now);
    const assignees = t.assignees || [];
    const remainingHrs =
      t.status === 'completed'
        ? 0
        : Math.max(0, Number(t.estimatedHours || 0) - Number(t.actualHours || 0)) ||
          Number(t.estimatedHours || 0);

    for (const a of assignees) {
      const aId = String(a._id || a);
      const stat = memberStats.get(aId);
      if (!stat) continue;

      stat.totalAssigned += 1;
      stat.actualHoursLogged += Number(t.actualHours || 0);

      if (t.status === 'completed') {
        stat.completedCount += 1;
      } else {
        stat.pendingCount += 1;
        stat.estimatedHoursRemaining += remainingHrs;
        if (t.status === 'in_progress') stat.inProgressCount += 1;
        if (t.status === 'under_review') stat.underReviewCount += 1;
        if (t.status === 'blocked') stat.blockedCount += 1;
        if (dlMeta.isOverdue) stat.overdueCount += 1;
      }
    }
  }

  const results = [];
  for (const stat of memberStats.values()) {
    const reasons = [];
    if (stat.pendingCount >= 5) reasons.push(`${stat.pendingCount} pending tasks`);
    if (stat.estimatedHoursRemaining >= 24) {
      reasons.push(`${Math.round(stat.estimatedHoursRemaining)}h remaining`);
    }
    if (stat.overdueCount >= 2) reasons.push(`${stat.overdueCount} overdue tasks`);

    stat.isOverloaded = reasons.length > 0;
    stat.overloadReasons = reasons;
    stat.estimatedHoursRemaining = Math.round(stat.estimatedHoursRemaining * 10) / 10;
    results.push(stat);
  }

  return results;
}

export function enrichTasksWithIntelligence(tasks, members = [], now = new Date()) {
  const withDeps = computeDependencyMeta(tasks);
  const workloads = computeMemberWorkloads(members, tasks, now);
  const workloadByMember = new Map(workloads.map((w) => [w.memberId, w]));

  return withDeps.map((task) => {
    const deadlineMeta = analyzeDeadline(task.deadline, task.status, now);
    const depMeta = task.dependencyMeta;
    const isCompleted = task.status === 'completed';

    let score = 0;
    const reasons = [];

    if (!isCompleted) {
      score += PRIORITY_WEIGHTS[task.priority] || 10;

      if (deadlineMeta.isOverdue) {
        score += 45 + Math.min((deadlineMeta.overdueDays || 1) * 5, 25);
        reasons.push(
          deadlineMeta.overdueDays === 1
            ? 'Overdue by 1 day.'
            : `Overdue by ${deadlineMeta.overdueDays} days.`
        );
      } else if (deadlineMeta.isDueToday) {
        score += 32;
        reasons.push(
          task.priority === 'critical'
            ? 'Critical priority — due today.'
            : 'Deadline is today.'
        );
      } else if (deadlineMeta.isDueTomorrow) {
        score += 24;
        reasons.push(
          task.priority === 'critical' || task.priority === 'high'
            ? `${task.priority[0].toUpperCase() + task.priority.slice(1)} priority — deadline approaching.`
            : 'Due tomorrow.'
        );
      } else if (deadlineMeta.isDueWithin3Days) {
        score += 15;
        if (task.priority === 'critical' || task.priority === 'high') {
          reasons.push(`${task.priority[0].toUpperCase() + task.priority.slice(1)} priority — deadline within 3 days.`);
        }
      } else if (deadlineMeta.isDueWithin7Days) {
        score += 7;
      }

      if (depMeta.activeBlockingCount > 0) {
        score += depMeta.activeBlockingCount * 14;
        reasons.push(
          depMeta.activeBlockingCount === 1
            ? 'Blocking 1 dependent task.'
            : `Blocking ${depMeta.activeBlockingCount} dependent tasks.`
        );
      }

      if (task.status === 'blocked' || depMeta.isBlockedByDependencies) {
        score -= 12;
        if (depMeta.unfinishedDependencyCount > 0) {
          reasons.push(
            `Blocked by ${depMeta.unfinishedDependencyCount} unfinished prerequisite${depMeta.unfinishedDependencyCount > 1 ? 's' : ''}.`
          );
        } else {
          reasons.push('Marked as blocked — requires unblocking.');
        }
      } else if (task.status === 'in_progress') {
        score += 5;
      }

      const assigneeIds = (task.assignees || []).map((a) => String(a._id || a));
      const busyAssignees = assigneeIds
        .map((id) => workloadByMember.get(id))
        .filter((w) => w && w.pendingCount >= 3);
      if (busyAssignees.length > 0) {
        const names = busyAssignees.map((w) => w.firstName).join(', ');
        reasons.push(`Assigned member (${names}) has multiple active responsibilities.`);
      }

      if (!reasons.length) {
        if (task.priority === 'critical') reasons.push('Critical priority feature.');
        else if (task.priority === 'high') reasons.push('High priority task.');
        else reasons.push('Scheduled upcoming work.');
      }
    }

    return {
      ...task,
      deadlineMeta,
      intelligence: {
        urgencyScore: Math.max(0, Math.round(score)),
        reasons,
        primaryReason: reasons[0] || '',
      },
    };
  });
}

export function computeProjectProgress(projectTasks) {
  const total = projectTasks.length;
  if (total === 0) {
    return {
      totalTasks: 0,
      completedTasks: 0,
      pendingTasks: 0,
      inProgressTasks: 0,
      blockedTasks: 0,
      overdueTasks: 0,
      completionPercentage: 0,
      weightedProgressPercentage: 0,
      totalEstimatedHours: 0,
      completedEstimatedHours: 0,
    };
  }

  let completedTasks = 0;
  let inProgressTasks = 0;
  let blockedTasks = 0;
  let overdueTasks = 0;
  let totalEstimatedHours = 0;
  let completedEstimatedHours = 0;

  for (const t of projectTasks) {
    const est = Number(t.estimatedHours || 0);
    totalEstimatedHours += est;
    if (t.status === 'completed') {
      completedTasks += 1;
      completedEstimatedHours += est;
    } else {
      if (t.status === 'in_progress') inProgressTasks += 1;
      if (t.status === 'blocked') blockedTasks += 1;
      if (t.deadlineMeta?.isOverdue) overdueTasks += 1;
    }
  }

  const completionPercentage = Math.round((completedTasks / total) * 100);
  const weightedProgressPercentage =
    totalEstimatedHours > 0
      ? Math.round((completedEstimatedHours / totalEstimatedHours) * 100)
      : completionPercentage;

  return {
    totalTasks: total,
    completedTasks,
    pendingTasks: total - completedTasks,
    inProgressTasks,
    blockedTasks,
    overdueTasks,
    completionPercentage,
    weightedProgressPercentage,
    totalEstimatedHours: Math.round(totalEstimatedHours * 10) / 10,
    completedEstimatedHours: Math.round(completedEstimatedHours * 10) / 10,
  };
}

export function computeHackathonHealth(hackathon, enrichedTasks, now = new Date()) {
  const stats = computeProjectProgress(enrichedTasks);
  if (hackathon.status === 'completed' || (stats.totalTasks > 0 && stats.completedTasks === stats.totalTasks)) {
    return {
      label: 'Completed',
      key: 'completed',
      reason: 'All planned tasks are completed.',
      stats,
    };
  }

  const criticalOverdue = enrichedTasks.filter(
    (t) => t.status !== 'completed' && t.priority === 'critical' && t.deadlineMeta?.isOverdue
  ).length;
  const blockedRatio = stats.totalTasks > 0 ? stats.blockedTasks / stats.totalTasks : 0;
  const daysToMainDeadline = hackathon.mainDeadline
    ? Math.ceil((new Date(hackathon.mainDeadline).getTime() - now.getTime()) / MS_PER_DAY)
    : 999;

  if (
    criticalOverdue >= 1 ||
    stats.overdueTasks >= 2 ||
    blockedRatio >= 0.35 ||
    (daysToMainDeadline <= 2 && stats.completionPercentage < 60 && stats.totalTasks > 0)
  ) {
    const reasons = [];
    if (criticalOverdue >= 1) reasons.push(`${criticalOverdue} critical overdue`);
    if (stats.overdueTasks >= 2) reasons.push(`${stats.overdueTasks} overdue tasks`);
    if (blockedRatio >= 0.35) reasons.push(`${stats.blockedTasks} blocked tasks`);
    if (daysToMainDeadline <= 2 && stats.completionPercentage < 60) {
      reasons.push('deadline imminent with low completion');
    }
    return {
      label: 'At Risk',
      key: 'at_risk',
      reason: reasons.join(' · ') || 'Critical delivery risks detected.',
      stats,
    };
  }

  if (
    stats.overdueTasks >= 1 ||
    stats.blockedTasks >= 1 ||
    (daysToMainDeadline <= 5 && stats.completionPercentage < 50 && stats.totalTasks > 0)
  ) {
    const reasons = [];
    if (stats.overdueTasks >= 1) reasons.push(`${stats.overdueTasks} overdue task`);
    if (stats.blockedTasks >= 1) reasons.push(`${stats.blockedTasks} blocked task`);
    if (daysToMainDeadline <= 5 && stats.completionPercentage < 50) {
      reasons.push('hackathon deadline approaching');
    }
    return {
      label: 'Needs Attention',
      key: 'needs_attention',
      reason: reasons.join(' · ') || 'Requires monitoring.',
      stats,
    };
  }

  return {
    label: 'On Track',
    key: 'on_track',
    reason:
      stats.totalTasks === 0
        ? 'Workspace ready — add projects and tasks.'
        : 'Progressing smoothly toward deadlines.',
    stats,
  };
}

export function buildAttentionAlerts({ hackathons, projects, enrichedTasks, workloads, now = new Date() }) {
  const alerts = [];
  const hackathonMap = new Map(hackathons.map((h) => [String(h._id), h]));
  const projectMap = new Map(projects.map((p) => [String(p._id), p]));

  // 1. Critical overdue tasks
  for (const t of enrichedTasks) {
    if (t.status !== 'completed' && t.priority === 'critical' && t.deadlineMeta?.isOverdue) {
      const h = hackathonMap.get(String(t.hackathonId));
      alerts.push({
        id: `crit-overdue-${t._id}`,
        severity: 'critical',
        title: `Critical task overdue: ${t.title}`,
        message: `${h?.name || 'Hackathon'} · ${t.deadlineMeta.label}`,
        hackathonId: String(t.hackathonId),
        hackathonName: h?.name || '',
        entityType: 'task',
        entityId: String(t._id),
      });
    }
  }

  // 2. Overloaded members
  for (const w of workloads) {
    if (w.isOverloaded) {
      const h = hackathonMap.get(String(w.hackathonId));
      alerts.push({
        id: `overload-${w.memberId}`,
        severity: 'warning',
        title: `${w.fullName || w.firstName} has excessive pending workload`,
        message: `${h?.name || 'Hackathon'} · ${w.overloadReasons.join(', ')}`,
        hackathonId: String(w.hackathonId),
        hackathonName: h?.name || '',
        entityType: 'team',
        entityId: w.memberId,
      });
    }
  }

  // 3. Projects with multiple blocked tasks
  const blockedByProject = new Map();
  for (const t of enrichedTasks) {
    if (t.status === 'blocked' || t.dependencyMeta?.isBlockedByDependencies) {
      const pId = String(t.projectId?._id || t.projectId);
      blockedByProject.set(pId, (blockedByProject.get(pId) || 0) + 1);
    }
  }
  for (const [pId, count] of blockedByProject.entries()) {
    if (count >= 2) {
      const p = projectMap.get(pId);
      if (!p) continue;
      const h = hackathonMap.get(String(p.hackathonId));
      alerts.push({
        id: `proj-blocked-${pId}`,
        severity: 'warning',
        title: `Project "${p.name}" has ${count} blocked tasks`,
        message: `${h?.name || 'Hackathon'} · Unblock prerequisite tasks to restore momentum.`,
        hackathonId: String(p.hackathonId),
        hackathonName: h?.name || '',
        entityType: 'project',
        entityId: pId,
      });
    }
  }

  // 4. Approaching hackathon major deadlines
  for (const h of hackathons) {
    if (h.status === 'archived' || h.status === 'completed') continue;
    const dl = analyzeDeadline(h.mainDeadline, h.status, now);
    if (dl.isOverdue || dl.isDueWithin3Days) {
      alerts.push({
        id: `hack-dl-${h._id}`,
        severity: dl.isOverdue ? 'critical' : 'warning',
        title: `Hackathon deadline ${dl.isOverdue ? 'passed' : 'approaching'}: ${h.name}`,
        message: `${h.teamName} · ${dl.label}`,
        hackathonId: String(h._id),
        hackathonName: h.name,
        entityType: 'hackathon',
        entityId: String(h._id),
      });
    }
  }

  // 5. Stale tasks (no update in 3+ days while unfinished & due within 7 days)
  const threeDaysMs = 3 * MS_PER_DAY;
  for (const t of enrichedTasks) {
    if (t.status === 'completed') continue;
    const ageMs = now.getTime() - new Date(t.updatedAt).getTime();
    if (ageMs >= threeDaysMs && (t.deadlineMeta?.isDueWithin7Days || t.deadlineMeta?.isOverdue)) {
      const h = hackathonMap.get(String(t.hackathonId));
      alerts.push({
        id: `stale-${t._id}`,
        severity: 'info',
        title: `Stale task nearing deadline: ${t.title}`,
        message: `${h?.name || 'Hackathon'} · No updates for ${Math.floor(ageMs / MS_PER_DAY)}d (${t.deadlineMeta.label})`,
        hackathonId: String(t.hackathonId),
        hackathonName: h?.name || '',
        entityType: 'task',
        entityId: String(t._id),
      });
    }
  }

  const severityOrder = { critical: 0, warning: 1, info: 2 };
  alerts.sort((a, b) => (severityOrder[a.severity] ?? 9) - (severityOrder[b.severity] ?? 9));
  return alerts;
}
