import { Notification } from '../models/Notification.js';
import { TeamMember } from '../models/TeamMember.js';

export async function createNotification({
  recipientType,
  recipientId = null,
  hackathonId,
  type,
  title,
  message,
  relatedEntityType = 'system',
  relatedEntityId = null,
  dedupeKey = null,
}) {
  if (dedupeKey) {
    const existing = await Notification.findOne({
      dedupeKey,
      recipientType,
      recipientId: recipientId || null,
    }).lean();
    if (existing) return existing;
  }

  return Notification.create({
    recipientType,
    recipientId: recipientType === 'admin' ? null : recipientId,
    hackathonId,
    type,
    title,
    message,
    relatedEntityType,
    relatedEntityId,
    dedupeKey,
  });
}

export async function notifyHackathonTeam({
  hackathonId,
  type,
  title,
  message,
  relatedEntityType = 'system',
  relatedEntityId = null,
  excludeMemberId = null,
  includeAdmin = false,
  dedupePrefix = null,
}) {
  const members = await TeamMember.find({ hackathonId, isActive: true }).select('_id').lean();
  const docs = [];

  for (const m of members) {
    if (excludeMemberId && String(m._id) === String(excludeMemberId)) continue;
    const dedupeKey = dedupePrefix ? `${dedupePrefix}:member:${m._id}` : null;
    docs.push({
      recipientType: 'member',
      recipientId: m._id,
      hackathonId,
      type,
      title,
      message,
      relatedEntityType,
      relatedEntityId,
      dedupeKey,
    });
  }

  if (includeAdmin) {
    docs.push({
      recipientType: 'admin',
      recipientId: null,
      hackathonId,
      type,
      title,
      message,
      relatedEntityType,
      relatedEntityId,
      dedupeKey: dedupePrefix ? `${dedupePrefix}:admin` : null,
    });
  }

  if (!docs.length) return [];

  if (dedupePrefix) {
    const results = [];
    for (const doc of docs) {
      results.push(await createNotification(doc));
    }
    return results;
  }

  return Notification.insertMany(docs);
}
