import { beforeEach, afterAll, describe, expect, it, vi } from 'vitest';
import type { School } from '@prisma/client';

/** The cookie jar, keeping the options each cookie was set with. */
const jar = new Map<string, { value: string; options: Record<string, unknown> }>();

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => {
      const entry = jar.get(name);
      return entry === undefined ? undefined : { name, value: entry.value };
    },
    set: (name: string, value: string, options: Record<string, unknown> = {}) => {
      if (value === '') jar.delete(name);
      else jar.set(name, { value, options });
    },
    delete: (name: string) => jar.delete(name),
  }),
}));

const { prisma, resetDatabase, createSchool, seedUser } = await import('./helpers');
const { POST: loginRoute } = await import('../src/app/api/v1/auth/login/route');
const { POST: logoutRoute } = await import('../src/app/api/v1/auth/logout/route');
const { GET: meRoute } = await import('../src/app/api/v1/auth/me/route');
const { REMEMBER_ME_TTL_MS, SESSION_COOKIE, resolveSession, revokeAllSessionsForUser } =
  await import('../src/server/auth/session');

let school: School;
const DAY = 24 * 60 * 60 * 1000;

const request = (body?: unknown) =>
  new Request('http://localhost/api/v1/x', {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.40' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const signIn = async (identifier: string, remember?: boolean) => {
  jar.clear();
  const response = await loginRoute(
    request({
      identifier,
      password: 'correct-horse-battery',
      ...(remember === undefined ? {} : { remember }),
    }),
  );
  expect(response.status).toBe(200);
  return jar.get(SESSION_COOKIE)!;
};

const onlySession = () => prisma.session.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });

beforeEach(async () => {
  jar.clear();
  await resetDatabase();
  school = await createSchool();
  await seedUser({
    schoolId: school.id,
    role: 'student',
    loginId: 'aisha',
    password: 'correct-horse-battery',
  });
  await seedUser({
    schoolId: school.id,
    role: 'educator',
    email: 'priya@school.edu',
    password: 'correct-horse-battery',
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Keep me signed in', () => {
  it('when ticked, gives a 30-day session and a cookie that survives closing the browser', async () => {
    const cookie = await signIn('aisha', true);

    expect(cookie.options.maxAge).toBeGreaterThan(30 * 24 * 60 * 60);
    expect(cookie.options.expires).toBeUndefined();
    expect(cookie.options.httpOnly).toBe(true);

    const session = await onlySession();
    expect(session.persistent).toBe(true);
    const lifetime = session.expiresAt.getTime() - Date.now();
    expect(lifetime).toBeGreaterThan(29 * DAY);
    expect(lifetime).toBeLessThanOrEqual(REMEMBER_ME_TTL_MS);
  });

  it('when not ticked, gives a cookie that ends with the browser, and the usual short session', async () => {
    for (const remember of [undefined, false]) {
      const cookie = await signIn('aisha', remember);
      expect(cookie.options.maxAge).toBeUndefined();
      expect(cookie.options.expires).toBeUndefined();

      const session = await onlySession();
      expect(session.persistent).toBe(false);
      expect(session.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(2 * 60 * 60 * 1000);
    }
  });

  it('keeps a remembered session alive for someone who comes back within the month', async () => {
    const cookie = await signIn('priya@school.edu', true);
    const session = await onlySession();

    // Last seen 20 days ago: well past a normal session, inside a remembered one.
    const twentyDaysAgo = new Date(Date.now() - 20 * DAY);
    await prisma.session.update({
      where: { id: session.id },
      data: { lastUsedAt: twentyDaysAgo, expiresAt: new Date(Date.now() + 10 * DAY) },
    });

    expect(await resolveSession(cookie.value)).not.toBeNull();
    // ...and the visit pushes the expiry back out to a full 30 days.
    const refreshed = await prisma.session.findUniqueOrThrow({ where: { id: session.id } });
    expect(refreshed.expiresAt.getTime() - Date.now()).toBeGreaterThan(29 * DAY);
  });

  it('signs out after 30 days away', async () => {
    const cookie = await signIn('aisha', true);
    const session = await onlySession();
    await prisma.session.update({
      where: { id: session.id },
      data: { lastUsedAt: new Date(Date.now() - 31 * DAY), expiresAt: new Date(Date.now() - DAY) },
    });

    expect(await resolveSession(cookie.value)).toBeNull();
  });

  it('ends when they sign out', async () => {
    const cookie = await signIn('aisha', true);
    expect((await logoutRoute(request({}))).status).toBe(200);

    jar.set(SESSION_COOKIE, cookie);
    expect((await meRoute(request())).status).toBe(401);
  });

  it('ends when the password is reset', async () => {
    const cookie = await signIn('aisha', true);
    const session = await onlySession();
    await revokeAllSessionsForUser(session.userId);

    expect(await resolveSession(cookie.value)).toBeNull();
  });
});
