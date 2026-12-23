import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // Unambiguous alphanumeric characters

/**
 * Generates a cryptographically secure, unpredictable access code
 * formatted as `<PREFIX>-<6_RANDOM_CHARS>` (e.g., `TF-8XK92Q`).
 */
export function generateAccessCode(prefix = 'HF') {
  const cleanPrefix = String(prefix || 'HF')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4) || 'HF';

  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `${cleanPrefix}-${suffix}`;
}

export function maskAccessCode(code) {
  const trimmed = String(code || '').trim();
  const dashIdx = trimmed.indexOf('-');
  if (dashIdx > 0 && trimmed.length >= dashIdx + 3) {
    const prefix = trimmed.slice(0, dashIdx);
    const tail = trimmed.slice(-2);
    return `${prefix}-••••${tail}`;
  }
  return '••••••';
}

export async function hashSecret(plain) {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(String(plain), salt);
}

export async function verifySecret(plain, hash) {
  if (!plain || !hash) return false;
  return bcrypt.compare(String(plain), String(hash));
}

export function normalizeFirstName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function deriveCodePrefix(name) {
  const words = String(name || '')
    .trim()
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  if (words.length === 1 && words[0].length >= 2) {
    return words[0].slice(0, 2).toUpperCase();
  }
  return 'HF';
}

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}
