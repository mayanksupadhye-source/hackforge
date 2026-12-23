import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  recipientType: {
    type: String,
    enum: ['admin', 'member'],
    required: true,
    index: true,
  },
  recipientId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'TeamMember',
    default: null,
    index: true,
  },
  hackathonId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Hackathon',
    required: true,
    index: true,
  },
  type: { type: String, required: true, trim: true },
  title: { type: String, required: true, trim: true, maxlength: 180 },
  message: { type: String, required: true, trim: true, maxlength: 600 },
  relatedEntityType: {
    type: String,
    enum: ['hackathon', 'project', 'task', 'member', 'announcement', 'system'],
    default: 'system',
  },
  relatedEntityId: { type: mongoose.Schema.Types.ObjectId, default: null },
  dedupeKey: { type: String, default: null, index: true },
  isRead: { type: Boolean, default: false, index: true },
  clearedByRecipient: { type: Boolean, default: false, index: true },
  createdAt: { type: Date, default: Date.now, index: true },
});

notificationSchema.index({ recipientType: 1, recipientId: 1, clearedByRecipient: 1, createdAt: -1 });
notificationSchema.index({ dedupeKey: 1, recipientType: 1, recipientId: 1 });

export const Notification = mongoose.model('Notification', notificationSchema);
