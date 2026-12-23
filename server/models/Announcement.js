import mongoose from 'mongoose';

const announcementSchema = new mongoose.Schema(
  {
    hackathonId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hackathon',
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    priority: {
      type: String,
      enum: ['normal', 'important', 'urgent'],
      default: 'normal',
    },
    isPinned: { type: Boolean, default: false },
    createdBy: { type: String, trim: true, default: 'Administrator' },
  },
  { timestamps: true }
);

announcementSchema.index({ hackathonId: 1, isPinned: -1, createdAt: -1 });

export const Announcement = mongoose.model('Announcement', announcementSchema);
