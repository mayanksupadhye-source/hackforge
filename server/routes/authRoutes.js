import express from 'express';
import { getEnv } from '../config/env.js';
import { Hackathon } from '../models/Hackathon.js';
import { TeamMember } from '../models/TeamMember.js';
import { adminLoginLimiter, memberLoginLimiter } from '../middleware/rateLimit.js';
import { requireDatabase } from '../middleware/requireDb.js';
import {
  clearAdminSessionCookie,
  clearMemberSessionCookie,
  resolveAuthContext,
  setAdminSessionCookie,
  setMemberSessionCookie,
} from '../middleware/auth.js';
import { normalizeFirstName, verifySecret } from '../utils/crypto.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = express.Router();

// Inspect current active sessions (never returns secrets or password hashes)
router.get(
  '/session',
  asyncHandler(async (req, res) => {
    const ctx = await resolveAuthContext(req);
    res.json({
      success: true,
      data: {
        isAdmin: Boolean(ctx.admin),
        admin: ctx.admin,
        isMember: Boolean(ctx.member),
        member: ctx.member,
      },
    });
  })
);

// Private single-administrator login
router.post(
  '/admin/login',
  adminLoginLimiter,
  asyncHandler(async (req, res) => {
    const env = getEnv();
    const { username, password } = req.body || {};

    if (!env.adminPasswordHash) {
      throw new AppError(
        'Administrator authentication is not configured on the server.',
        503,
        'ADMIN_NOT_CONFIGURED'
      );
    }

    const cleanUsername = String(username || '').trim().toLowerCase();
    const plainPassword = String(password || '');

    if (!cleanUsername || !plainPassword) {
      throw new AppError('Administrator identity and password are required.', 400, 'MISSING_CREDENTIALS');
    }

    const usernameMatch = cleanUsername === env.adminUsername;
    const passwordMatch = await verifySecret(plainPassword, env.adminPasswordHash);

    if (!usernameMatch || !passwordMatch) {
      throw new AppError('Invalid administrator credentials.', 401, 'INVALID_ADMIN_CREDENTIALS');
    }

    setAdminSessionCookie(res, {
      username: env.adminUsername,
      displayName: env.adminUsername.charAt(0).toUpperCase() + env.adminUsername.slice(1),
    });

    res.json({
      success: true,
      data: {
        role: 'admin',
        username: env.adminUsername,
        displayName: env.adminUsername.charAt(0).toUpperCase() + env.adminUsername.slice(1),
      },
    });
  })
);

router.post(
  '/admin/logout',
  asyncHandler(async (_req, res) => {
    clearAdminSessionCookie(res);
    res.json({ success: true, message: 'Administrator logged out successfully.' });
  })
);

// Hackathon-scoped team member login (no registration, permanent pre-issued code)
router.post(
  '/member/login',
  memberLoginLimiter,
  requireDatabase,
  asyncHandler(async (req, res) => {
    const { hackathonId, firstName, accessCode } = req.body || {};

    if (!hackathonId || !firstName || !accessCode) {
      throw new AppError(
        'Hackathon, first name, and access code are required.',
        400,
        'MISSING_CREDENTIALS'
      );
    }

    const hackathon = await Hackathon.findById(hackathonId).lean();
    if (!hackathon || hackathon.status === 'archived') {
      throw new AppError('This hackathon workspace is unavailable.', 404, 'HACKATHON_UNAVAILABLE');
    }

    const normalizedName = normalizeFirstName(firstName);
    const cleanCode = String(accessCode).trim().toUpperCase();

    const member = await TeamMember.findOne({
      hackathonId: hackathon._id,
      firstName: normalizedName,
    }).select('+accessCodeHash');

    if (!member) {
      throw new AppError('Invalid first name or access code for this hackathon.', 401, 'INVALID_MEMBER_CREDENTIALS');
    }

    if (!member.isActive) {
      throw new AppError(
        'Your access for this hackathon has been revoked by the administrator.',
        403,
        'ACCESS_REVOKED'
      );
    }

    const codeMatches = await verifySecret(cleanCode, member.accessCodeHash);
    if (!codeMatches) {
      throw new AppError('Invalid first name or access code for this hackathon.', 401, 'INVALID_MEMBER_CREDENTIALS');
    }

    member.lastLoginAt = new Date();
    await member.save();

    setMemberSessionCookie(res, {
      memberId: String(member._id),
      hackathonId: String(hackathon._id),
      firstName: member.firstName,
    });

    res.json({
      success: true,
      data: {
        role: 'member',
        memberId: String(member._id),
        hackathonId: String(hackathon._id),
        hackathonSlug: hackathon.slug,
        hackathonName: hackathon.name,
        firstName: member.firstName,
        fullName: member.fullName || member.firstName,
        memberRole: member.role,
      },
    });
  })
);

router.post(
  '/member/logout',
  asyncHandler(async (_req, res) => {
    clearMemberSessionCookie(res);
    res.json({ success: true, message: 'Signed out of workspace.' });
  })
);

export default router;
