import { Task } from '../models/Task.js';
import { AppError } from '../utils/errors.js';

/**
 * Validates that setting `dependencies` on `taskId` (or a new task)
 * belongs to the same hackathon and does not introduce a circular dependency.
 */
export async function validateTaskDependencies({ hackathonId, taskId = null, dependencyIds = [] }) {
  const cleanIds = [...new Set((dependencyIds || []).map((id) => String(id)).filter(Boolean))];
  if (!cleanIds.length) return [];

  if (taskId && cleanIds.includes(String(taskId))) {
    throw new AppError('A task cannot depend on itself.', 400, 'CIRCULAR_DEPENDENCY');
  }

  const allTasks = await Task.find({ hackathonId }).select('_id title dependencies status').lean();
  const taskMap = new Map(allTasks.map((t) => [String(t._id), t]));

  for (const depId of cleanIds) {
    if (!taskMap.has(depId)) {
      throw new AppError(
        'One or more dependency tasks do not exist in this hackathon.',
        400,
        'INVALID_DEPENDENCY'
      );
    }
  }

  if (taskId) {
    // Check if any dependency transitively depends on `taskId`
    const visited = new Set();
    const stack = [...cleanIds];

    while (stack.length > 0) {
      const currentId = stack.pop();
      if (currentId === String(taskId)) {
        throw new AppError(
          'Circular dependency detected: one of the selected dependencies already depends on this task.',
          400,
          'CIRCULAR_DEPENDENCY'
        );
      }
      if (visited.has(currentId)) continue;
      visited.add(currentId);

      const node = taskMap.get(currentId);
      if (node && Array.isArray(node.dependencies)) {
        for (const nextDep of node.dependencies) {
          stack.push(String(nextDep));
        }
      }
    }
  }

  return cleanIds;
}

/**
 * Enriches tasks with dependency readiness & reverse-blocking info.
 */
export function computeDependencyMeta(tasks) {
  const byId = new Map(tasks.map((t) => [String(t._id), t]));
  const dependentsMap = new Map();

  for (const task of tasks) {
    const tId = String(task._id);
    for (const dep of task.dependencies || []) {
      const depId = String(dep._id || dep);
      if (!dependentsMap.has(depId)) dependentsMap.set(depId, []);
      dependentsMap.get(depId).push({
        _id: tId,
        title: task.title,
        status: task.status,
      });
    }
  }

  return tasks.map((task) => {
    const tId = String(task._id);
    const deps = (task.dependencies || []).map((dep) => {
      const depId = String(dep._id || dep);
      const target = byId.get(depId);
      return {
        _id: depId,
        title: target?.title || dep.title || 'Unknown Task',
        status: target?.status || dep.status || 'not_started',
        isCompleted: (target?.status || dep.status) === 'completed',
      };
    });

    const unfinishedDependencies = deps.filter((d) => !d.isCompleted);
    const waitingTasks = dependentsMap.get(tId) || [];
    const unfinishedWaitingTasks = waitingTasks.filter((w) => w.status !== 'completed');

    return {
      ...task,
      dependencyMeta: {
        dependencies: deps,
        hasUnfinishedDependencies: unfinishedDependencies.length > 0,
        unfinishedDependencyCount: unfinishedDependencies.length,
        isBlockedByDependencies: task.status !== 'completed' && unfinishedDependencies.length > 0,
        blockingTasks: waitingTasks,
        activeBlockingCount: task.status !== 'completed' ? unfinishedWaitingTasks.length : 0,
      },
    };
  });
}
