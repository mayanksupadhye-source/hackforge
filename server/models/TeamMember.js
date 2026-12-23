import mongoose from 'mongoose';

const teamMemberSchema = new mongoose.Schema(
  {
    hackathonId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hackathon',
      required: true,
      index: true,
    },
    firstName: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 60,
    },
    fullName: { type: String, trim: true, default: '', maxlength: 120 },
    role: { type: String, trim: true, default: 'Developer', maxlength: 80 },
    specialization: { type: String, trim: true, default: '', maxlength: 120 },
    accessCodeHash: { type: String, required: true, select: false },
    accessCodeHint: { type: String, default: '' },
    isActive: { type: Boolean, default: true, index: true },
    lastLoginAt: { type: Date, default: null },
    credentialCreatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

teamMemberSchema.index({ hackathonId: 1, firstName: 1 }, { unique: true });

teamMemberSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    _id: this._id,
    hackathonId: this.hackathonId,
    firstName: this.firstName,
    fullName: this.fullName,
    role: this.role,
    specialization: this.specialization,
    accessCodeHint: this.accessCodeHint,
    isActive: this.isActive,
    lastLoginAt: this.lastLoginAt,
    credentialCreatedAt: this.credentialCreatedAt,
    createdAt: this.createdAt,
  };
};

export const TeamMember = mongoose.model('TeamMember', teamMemberSchema);
