import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import type { User, UserRole } from '@prisma/client';
import { prisma } from '../db';

export const SESSION_COOKIE = process.env.SESSION_COOKIE_NAME ?? 'bb_session';

/**
 * How long a session lasts without "Keep me signed in". Student devices are
 * often shared — a Chromebook cart, a lab desktop — so a student session dies
 * far sooner than an educator's. The cookie for these also ends when the
 * browser closes, whichever comes first.
 */
const SESSION_TTL_MS: Record<UserRole, number> = {
  student: 2 * 60 * 60 * 1000, // 2 hours
  educator: 12 * 60 * 60 * 1000, // 12 hours
  school_admin: 12 * 60 * 60 * 1000,
  super_admin: 12 * 60 * 60 * 1000,
};

/**
 * "Keep me signed in": 30 days, rolling, so someone who opens the app at least
 * once a month never sees the sign-in page again on that device. Signing out,
 * a password change or a reset still ends it at once.
 */
export const REMEMBER_ME_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * The remembered cookie outlives the session on purpose. Pages cannot rewrite
 * cookies, so the cookie cannot slide forward with each visit — the database
 * expiry does that, and it is what decides. A cookie for a dead session is
 * simply ignored. (Browsers cap cookies at about 400 days.)
 */
const REMEMBER_ME_COOKIE_MAX_AGE_S = 365 * 24 * 60 * 60;

const ttlFor = (role: UserRole, persistent: boolean): number =>
  persistent ? REMEMBER_ME_TTL_MS : SESSION_TTL_MS[role];

/** Only extend a rolling session once it is 10% through its window. */
const REFRESH_AFTER_FRACTION = 0.1;

export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

const constantTimeEquals = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
};

export interface CreateSessionOptions {
  userId: string;
  role: UserRole;
  userAgent?: string | null;
  ip?: string | null;
  /** "Keep me signed in" was ticked. */
  remember?: boolean;
}

/**
 * Returns the raw token exactly once. Only its SHA-256 hash is stored, so a
 * database leak does not hand out live sessions.
 */
export async function createSession({
  userId,
  role,
  userAgent,
  ip,
  remember = false,
}: CreateSessionOptions): Promise<{ token: string; expiresAt: Date; persistent: boolean }> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + ttlFor(role, remember));

  await prisma.session.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt,
      userAgent: userAgent?.slice(0, 500) ?? null,
      ip: ip ?? null,
      persistent: remember,
    },
  });

  return { token, expiresAt, persistent: remember };
}

export interface ResolvedSession {
  sessionId: string;
  user: User;
}

/**
 * Resolves the cookie to a live session, sliding its expiry forward on
 * activity. Returns null for absent, unknown, revoked, expired, or
 * deactivated-user sessions — the caller cannot tell these apart, and should
 * not be able to.
 */
export async function resolveSession(token: string | undefined): Promise<ResolvedSession | null> {
  if (!token) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });

  if (!session) return null;
  if (!constantTimeEquals(session.tokenHash, hashToken(token))) return null;
  if (session.revokedAt) return null;
  if (session.expiresAt.getTime() <= Date.now()) return null;
  if (!session.user.isActive) return null;

  const ttl = ttlFor(session.user.role, session.persistent);
  const elapsed = Date.now() - session.lastUsedAt.getTime();
  if (elapsed > ttl * REFRESH_AFTER_FRACTION) {
    await prisma.session.update({
      where: { id: session.id },
      data: { lastUsedAt: new Date(), expiresAt: new Date(Date.now() + ttl) },
    });
  }

  return { sessionId: session.id, user: session.user };
}

export async function revokeSession(sessionId: string): Promise<void> {
  await prisma.session.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/**
 * Used on password change and educator-initiated reset: any session opened on
 * another device stops working immediately.
 */
export async function revokeAllSessionsForUser(
  userId: string,
  options: { exceptSessionId?: string } = {},
): Promise<number> {
  const { count } = await prisma.session.updateMany({
    where: {
      userId,
      revokedAt: null,
      ...(options.exceptSessionId ? { id: { not: options.exceptSessionId } } : {}),
    },
    data: { revokedAt: new Date() },
  });
  return count;
}

/**
 * A remembered session gets a long-lived cookie that survives closing the
 * browser. Any other gets a browser-session cookie — no expiry, so the browser
 * drops it on close — and the server's shorter expiry still applies while open.
 */
export async function setSessionCookie(
  token: string,
  options: { persistent: boolean },
): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    ...(options.persistent ? { maxAge: REMEMBER_ME_COOKIE_MAX_AGE_S } : {}),
  });
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function readSessionCookie(): Promise<string | undefined> {
  const store = await cookies();
  return store.get(SESSION_COOKIE)?.value;
}
