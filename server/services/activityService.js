import { Activity } from '../models/Activity.js';

export async function recordActivity({
  hackathonId,
  actorType = 'system',
  actorId = null,
  actorName = 'System',
  action,
  entityType,
  entityId = null,
  entityTitle = '',
  description,
}) {
  try {
    return await Activity.create({
      hackathonId,
      actorType,
      actorId,
      actorName,
      action,
      entityType,
      entityId,
      entityTitle,
      description,
      timestamp: new Date(),
    });
  } catch (err) {
    console.error('[ActivityService] Failed to record activity:', err.message);
    return null;
  }
}
