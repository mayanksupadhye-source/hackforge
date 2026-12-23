import mongoose from 'mongoose';

const mediaAssetSchema = new mongoose.Schema(
  {
    data: { type: Buffer, required: true },
    mimeType: {
      type: String,
      required: true,
      enum: ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'],
    },
    originalName: { type: String, default: 'logo' },
    size: { type: Number, required: true },
  },
  { timestamps: true }
);

export const MediaAsset = mongoose.model('MediaAsset', mediaAssetSchema);
