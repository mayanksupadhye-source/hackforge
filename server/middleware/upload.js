import multer from 'multer';
import { AppError } from '../utils/errors.js';

const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
]);

function hasValidImageMagicBytes(buffer, mimeType) {
  if (!buffer || buffer.length < 12) return false;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  // JPEG: FF D8 FF
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  // WEBP: RIFF....WEBP
  if (mimeType === 'image/webp') {
    return (
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP'
    );
  }
  return false;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 3 * 1024 * 1024, // 3 MB
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(
        new AppError(
          'Unsupported image format. Please upload PNG, JPG, JPEG, or WEBP.',
          400,
          'INVALID_IMAGE_TYPE'
        )
      );
    }
    cb(null, true);
  },
});

export function validateUploadedImageBuffer(file) {
  if (!file) return;
  if (!ALLOWED_MIME_TYPES.has(file.mimetype) || !hasValidImageMagicBytes(file.buffer, file.mimetype)) {
    throw new AppError(
      'Uploaded file is not a valid PNG, JPEG, or WEBP image.',
      400,
      'CORRUPT_OR_INVALID_IMAGE'
    );
  }
}

export const logoUploadMiddleware = upload.single('logo');
