import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { getEnv } from '../config/env.js';
import { TeamMember } from '../models/TeamMember.js';
import { Hackathon } from '../models/Hackathon.js';
import { AppError } from '../utils/errors.js';

export const ADMIN_COOKIE_NAME = 'hf_admin_token';
export const MEMBER_COOKIE_NAME = 'hf_member_token';

function buildCookieOptions(maxAgeMs) {
  const env = getEnv();
  return {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: '/',
    maxAge: maxAgeMs,
  };
}

export function setAdminSessionCookie(res, payload) {
  const env = getEnv();
  const token = jwt.sign(
    { ...payload, role: 'admin', type: 'admin_session' },
    env.jwtSecret,
    { expiresIn: env.adminJwtExpiresIn }
  );
  res.cookie(ADMIN_COOKIE_NAME, token, buildCookieOptions(12 * 60 * 60 * 1000));
}

export function setMemberSessionCookie(res, payload) {
  const env = getEnv();
  const token = jwt.sign(
    { ...payload, role: 'member', type: 'member_session' },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
  res.cookie(MEMBER_COOKIE_NAME, token, buildCookieOptions(7 * 24 * 60 * 60 * 1000));
}

export function clearAdminSessionCookie(res) {
  const env = getEnv();
  res.clearCookie(ADMIN_COOKIE_NAME, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: '/',
  });
}

export function clearMemberSessionCookie(res) {
  const env = getEnv();
  res.clearCookie(MEMBER_COOKIE_NAME, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: '/',
  });
}

function verifyToken(token) {
  if (!token) return null;
  const env = getEnv();
  if (!env.jwtSecret) return null;
  try {
    return jwt.verify(token, env.jwtSecret);
  } catch {
    return null;
  }
}

export async function resolveAuthContext(req) {
  const adminToken = req.cookies?.[ADMIN_COOKIE_NAME];
  const memberToken = req.cookies?.[MEMBER_COOKIE_NAME];

  let admin = null;
  if (adminToken) {
    const decoded = verifyToken(adminToken);
    if (decoded && decoded.role === 'admin' && decoded.type === 'admin_session') {
      admin = {
        role: 'admin',
        username: decoded.username,
        displayName: decoded.displayName || 'Administrator',
      };
    }
  }

  let member = null;
  if (memberToken && mongoose.connection.readyState === 1) {
    const decoded = verifyToken(memberToken);
    if (decoded && decoded.role === 'member' && decoded.type === 'member_session' && decoded.memberId) {
      const dbMember = await TeamMember.findById(decoded.memberId).lean();
      if (
        dbMember &&
        dbMember.isActive &&
        String(dbMember.hackathonId) === String(decoded.hackathonId)
      ) {
        const hackathon = await Hackathon.findById(dbMember.hackathonId).select('status name slug').lean();
        if (hackathon && hackathon.status !== 'archived') {
          member = {
            role: 'member',
            memberId: String(dbMember._id),
            hackathonId: String(dbMember.hackathonId),
            firstName: dbMember.firstName,
            fullName: dbMember.fullName || dbMember.firstName,
            memberRole: dbMember.role,
            hackathonSlug: hackathon.slug,
            hackathonName: hackathon.name,
          };
        }
      }
    }
  }

  return { admin, member };
}

export async function requireAdmin(req, res, next) {
  try {
    const ctx = await resolveAuthContext(req);
    if (!ctx.admin) {
      throw new AppError('Administrator authentication required.', 401, 'ADMIN_UNAUTHORIZED');
    }
    req.auth = {
      isAdmin: true,
      role: 'admin',
      actorName: ctx.admin.displayName || ctx.admin.username,
      actorId: null,
      admin: ctx.admin,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireAuthenticatedUser(req, res, next) {
  try {
    const ctx = await resolveAuthContext(req);
    if (ctx.admin) {
      req.auth = {
        isAdmin: true,
        role: 'admin',
        actorName: ctx.admin.displayName || ctx.admin.username,
        actorId: null,
        admin: ctx.admin,
        member: ctx.member,
      };
      return next();
    }
    if (ctx.member) {
      req.auth = {
        isAdmin: false,
        role: 'member',
        actorName: ctx.member.fullName || ctx.member.firstName,
        actorId: ctx.member.memberId,
        hackathonId: ctx.member.hackathonId,
        member: ctx.member,
      };
      return next();
    }
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  } catch (err) {
    next(err);
  }
}

/**
 * Enforces strict hackathon-level isolation.
 * Admins may access any hackathon.
 * Members may ONLY access their own authenticated hackathonId.
 * Also supports ?asMember=false vs ?mode=member if needed, never allowing member impersonation.
 */
export async function requireHackathonAccess(req, res, next) {
  try {
    const hackathonId = req.params.hackathonId || req.params.id;
    if (!hackathonId) {
      throw new AppError('Hackathon ID is required.', 400, 'MISSING_HACKATHON_ID');
    }

    const hackathon = await Hackathon.findById(hackathonId).lean();
    if (!hackathon) {
      throw new AppError('Hackathon not found.', 404, 'HACKATHON_NOT_FOUND');
    }

    const ctx = await resolveAuthContext(req);

    // Check if an authenticated admin is accessing this workspace
    if (ctx.admin) {
      req.hackathon = hackathon;
      req.auth = {
        isAdmin: true,
        role: 'admin',
        actorName: ctx.admin.displayName || ctx.admin.username,
        actorId: null,
        hackathonId: String(hackathon._id),
        admin: ctx.admin,
      };
      return next();
    }

    // Otherwise require valid active member session belonging strictly to THIS hackathon
    if (!ctx.member) {
      throw new AppError('Please sign in to access this hackathon workspace.', 401, 'UNAUTHORIZED');
    }

    if (String(ctx.member.hackathonId) !== String(hackathon._id)) {
      throw new AppError(
        'Access denied: Your credentials belong to a different hackathon workspace.',
        403,
        'HACKATHON_ISOLATION_FORBIDDEN'
      );
    }

    if (hackathon.status === 'archived') {
      throw new AppError('This hackathon has been archived.', 403, 'HACKATHON_ARCHIVED');
    }

    req.hackathon = hackathon;
    req.auth = {
      isAdmin: false,
      role: 'member',
      actorName: ctx.member.fullName || ctx.member.firstName,
      actorId: ctx.member.memberId,
      hackathonId: String(hackathon._id),
      member: ctx.member,
    };
    next();
  } catch (err) {
    next(err);
  }
}
