import mongoose from 'mongoose';

const projectSchema = new mongoose.Schema(
  {
    hackathonId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hackathon',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, default: '', maxlength: 2000 },
    category: { type: String, trim: true, default: 'Core System', maxlength: 80 },
    assignedMembers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'TeamMember' }],
    startDate: { type: Date, default: Date.now },
    deadline: { type: Date, required: true },
    status: {
      type: String,
      enum: ['planning', 'active', 'on_hold', 'completed', 'archived'],
      default: 'active',
      index: true,
    },
    logoAssetId: { type: mongoose.Schema.Types.ObjectId, ref: 'MediaAsset', default: null },
    logoUrl: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

projectSchema.index({ hackathonId: 1, status: 1 });

export const Project = mongoose.model('Project', projectSchema);
