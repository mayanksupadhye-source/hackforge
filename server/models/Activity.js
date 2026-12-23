import mongoose from 'mongoose';

const activitySchema = new mongoose.Schema({
  hackathonId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Hackathon',
    required: true,
    index: true,
  },
  actorType: {
    type: String,
    enum: ['admin', 'member', 'system'],
    required: true,
  },
  actorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'TeamMember',
    default: null,
  },
  actorName: { type: String, required: true, trim: true },
  action: { type: String, required: true, trim: true },
  entityType: {
    type: String,
    enum: ['hackathon', 'project', 'task', 'member', 'announcement', 'credential'],
    required: true,
  },
  entityId: { type: mongoose.Schema.Types.ObjectId, default: null },
  entityTitle: { type: String, trim: true, default: '' },
  description: { type: String, required: true, trim: true },
  timestamp: { type: Date, default: Date.now, index: true },
});

activitySchema.index({ hackathonId: 1, timestamp: -1 });

export const Activity = mongoose.model('Activity', activitySchema);
