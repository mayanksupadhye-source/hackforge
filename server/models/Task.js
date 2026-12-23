import mongoose from 'mongoose';

export const TASK_PRIORITIES = ['critical', 'high', 'medium', 'low'];
export const TASK_STATUSES = [
  'backlog',
  'not_started',
  'in_progress',
  'under_review',
  'blocked',
  'completed',
];

const taskSchema = new mongoose.Schema(
  {
    hackathonId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hackathon',
      required: true,
      index: true,
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, default: '', maxlength: 4000 },
    assignees: [{ type: mongoose.Schema.Types.ObjectId, ref: 'TeamMember', index: true }],
    priority: {
      type: String,
      enum: TASK_PRIORITIES,
      default: 'medium',
      index: true,
    },
    status: {
      type: String,
      enum: TASK_STATUSES,
      default: 'not_started',
      index: true,
    },
    estimatedHours: { type: Number, min: 0, max: 1000, default: 4 },
    actualHours: { type: Number, min: 0, max: 2000, default: 0 },
    startDate: { type: Date, default: Date.now },
    deadline: { type: Date, default: null, index: true },
    targetDays: { type: Number, min: 0, max: 365, default: null },
    roleGuidance: { type: String, trim: true, default: '', maxlength: 1500 },
    dependencies: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Task' }],
    notes: { type: String, trim: true, default: '', maxlength: 3000 },
    createdBy: { type: String, required: true, trim: true },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

taskSchema.index({ hackathonId: 1, status: 1, deadline: 1 });
taskSchema.index({ hackathonId: 1, projectId: 1 });

export const Task = mongoose.model('Task', taskSchema);
