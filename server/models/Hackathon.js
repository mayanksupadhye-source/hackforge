import mongoose from 'mongoose';

const hackathonSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    codePrefix: { type: String, required: true, uppercase: true, trim: true, maxlength: 6 },
    college: { type: String, required: true, trim: true, maxlength: 160 },
    city: { type: String, trim: true, default: '', maxlength: 100 },
    teamName: { type: String, required: true, trim: true, maxlength: 120 },
    ideaTitle: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, default: '', maxlength: 2000 },
    logoAssetId: { type: mongoose.Schema.Types.ObjectId, ref: 'MediaAsset', default: null },
    logoUrl: { type: String, trim: true, default: '' },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    mainDeadline: { type: Date, required: true },
    status: {
      type: String,
      enum: ['planning', 'active', 'completed', 'archived'],
      default: 'active',
      index: true,
    },
    publicSettings: {
      isPubliclyListed: { type: Boolean, default: true },
      showProgress: { type: Boolean, default: true },
      showTeamCount: { type: Boolean, default: true },
      showIdeaTitle: { type: Boolean, default: true },
    },
    lastDeadlineReminderKey: { type: String, default: '' },
  },
  { timestamps: true }
);

hackathonSchema.index({ status: 1, mainDeadline: 1 });

export const Hackathon = mongoose.model('Hackathon', hackathonSchema);
