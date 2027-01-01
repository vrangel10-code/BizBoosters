import { beforeEach, afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import type { Room, School, User } from '@prisma/client';

const jar = new Map<string, string>();

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = jar.get(name);
      return value === undefined ? undefined : { name, value };
    },
    set: (name: string, value: string) => {
      if (value === '') jar.delete(name);
      else jar.set(name, value);
    },
    delete: (name: string) => jar.delete(name),
  }),
}));

// Nothing leaves the test: every "send" is recorded here instead.
const sent: { endpoint: string; payload: Record<string, string> }[] = [];
const failFor = new Map<string, number>();
vi.mock('web-push', () => ({
  default: {
    sendNotification: vi.fn(async (target: { endpoint: string }, payload: string) => {
      const status = failFor.get(target.endpoint);
      if (status) throw Object.assign(new Error('push failed'), { statusCode: status });
      sent.push({ endpoint: target.endpoint, payload: JSON.parse(payload) });
      return { statusCode: 201 };
    }),
  },
}));

const { prisma, resetDatabase, createSchool, seedUser } = await import('./helpers');
const { createRoom } = await import('../src/server/services/rooms');
const { createCard } = await import('../src/server/services/cards');
const { setDeck } = await import('../src/server/services/decks');
const { grantCard } = await import('../src/server/services/card-actions');
const { notifyCardUsed, saveSubscription } = await import('../src/server/services/push');
const { POST: loginRoute } = await import('../src/app/api/v1/auth/login/route');
const subscriptionRoute = await import('../src/app/api/v1/push/subscription/route');
const useRoute = await import('../src/app/api/v1/inventory/[itemId]/use/route');

let school: School;
let lecturer: User;
let otherLecturer: User;
let admin: User;
let student: User;
let room: Room;
let otherRoom: Room;

const request = (method: string, body?: unknown) =>
  new Request('http://localhost/api/v1/x', {
    method,
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': '203.0.113.30',
      'user-agent': 'Test Phone',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const params = <T extends Record<string, string>>(value: T) => ({ params: Promise.resolve(value) });

const signInAs = async (identifier: string) => {
  jar.clear();
  const response = await loginRoute(
    request('POST', { identifier, password: 'correct-horse-battery' }),
  );
  expect(response.status).toBe(200);
};

const device = (name: string) => ({
  endpoint: `https://push.example.com/${name}`,
  keys: { p256dh: `p256dh-${name}`, auth: `auth-${name}` },
});

beforeEach(async () => {
  process.env.VAPID_PUBLIC_KEY = 'test-public-key';
  process.env.VAPID_PRIVATE_KEY = 'test-private-key';
  process.env.VAPID_SUBJECT = 'mailto:test@example.com';
  sent.length = 0;
  failFor.clear();
  jar.clear();

  await resetDatabase();
  school = await createSchool();
  const seed = (role: 'educator' | 'school_admin', email: string, displayName: string) =>
    seedUser({ schoolId: school.id, role, email, displayName, password: 'correct-horse-battery' });
  lecturer = await seed('educator', 'priya@school.edu', 'Priya Nair');
  otherLecturer = await seed('educator', 'omar@school.edu', 'Omar Haddad');
  admin = await seed('school_admin', 'head@school.edu', 'Vincent Rangel');
  student = await seedUser({
    schoolId: school.id,
    role: 'student',
    displayName: 'Aisha Tan',
    loginId: 'aisha',
    password: 'correct-horse-battery',
  });

  room = await createRoom({ actor: lecturer, schoolId: school.id, name: 'Finance 201' });
  otherRoom = await createRoom({ actor: otherLecturer, schoolId: school.id, name: 'Marketing 101' });
});

afterEach(() => {
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
  delete process.env.VAPID_SUBJECT;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('notifyCardUsed', () => {
  const event = () => ({
    roomId: room.id,
    roomName: 'Finance 201',
    studentName: 'Aisha Tan',
    cardName: 'Snack Rush',
    itemId: '00000000-0000-0000-0000-000000000001',
  });

  it('reaches only the lecturers of that room, on every device they turned on', async () => {
    await saveSubscription(lecturer, device('priya-phone'), null);
    await saveSubscription(lecturer, device('priya-laptop'), null);
    await saveSubscription(otherLecturer, device('omar-phone'), null);
    await saveSubscription(admin, device('admin-phone'), null);

    const outcome = await notifyCardUsed(event());

    expect(outcome).toEqual({ sent: 2, removed: 0, failed: 0 });
    expect(sent.map((s) => s.endpoint).sort()).toEqual([
      'https://push.example.com/priya-laptop',
      'https://push.example.com/priya-phone',
    ]);
    expect(sent[0]!.payload).toMatchObject({
      title: 'Aisha Tan used Snack Rush',
      body: 'Finance 201 · tap to check',
      url: `/rooms/${room.id}`,
    });
  });

  it('includes the student’s note when they left one', async () => {
    await saveSubscription(lecturer, device('priya-phone'), null);
    await notifyCardUsed({ ...event(), note: 'For Friday’s quiz' });
    expect(sent[0]!.payload.body).toBe('Finance 201 · “For Friday’s quiz”');
  });

  it('forgets a device its push service says is gone, and keeps one that merely failed', async () => {
    await saveSubscription(lecturer, device('gone'), null);
    await saveSubscription(lecturer, device('flaky'), null);
    await saveSubscription(lecturer, device('fine'), null);
    failFor.set('https://push.example.com/gone', 410);
    failFor.set('https://push.example.com/flaky', 500);

    const outcome = await notifyCardUsed(event());

    expect(outcome).toEqual({ sent: 1, removed: 1, failed: 1 });
    const left = await prisma.pushSubscription.findMany({ select: { endpoint: true } });
    expect(left.map((row) => row.endpoint).sort()).toEqual([
      'https://push.example.com/fine',
      'https://push.example.com/flaky',
    ]);
  });

  it('skips a deactivated lecturer', async () => {
    await saveSubscription(lecturer, device('priya-phone'), null);
    await prisma.user.update({ where: { id: lecturer.id }, data: { isActive: false } });
    expect((await notifyCardUsed(event())).sent).toBe(0);
  });

  it('does nothing until the keys are set up', async () => {
    await saveSubscription(lecturer, device('priya-phone'), null);
    delete process.env.VAPID_PRIVATE_KEY;
    expect(await notifyCardUsed(event())).toEqual({ sent: 0, removed: 0, failed: 0 });
    expect(sent).toHaveLength(0);
  });
});

describe('the subscription route', () => {
  it('lets a lecturer turn a device on and off', async () => {
    await signInAs('priya@school.edu');

    const key = await subscriptionRoute.GET();
    expect(await key.json()).toEqual({ public_key: 'test-public-key' });

    expect((await subscriptionRoute.POST(request('POST', device('phone')))).status).toBe(200);
    const saved = await prisma.pushSubscription.findFirstOrThrow();
    expect(saved).toMatchObject({ userId: lecturer.id, userAgent: 'Test Phone' });

    const off = await subscriptionRoute.DELETE(
      request('DELETE', { endpoint: device('phone').endpoint }),
    );
    expect(off.status).toBe(200);
    expect(await prisma.pushSubscription.count()).toBe(0);
  });

  it('moves a shared device to whoever turned it on last', async () => {
    await saveSubscription(lecturer, device('staffroom'), null);
    await signInAs('omar@school.edu');
    await subscriptionRoute.POST(request('POST', device('staffroom')));

    const rows = await prisma.pushSubscription.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.userId).toBe(otherLecturer.id);
  });

  it('will not let one lecturer remove another’s device', async () => {
    await saveSubscription(lecturer, device('priya-phone'), null);
    await signInAs('omar@school.edu');
    await subscriptionRoute.DELETE(request('DELETE', { endpoint: device('priya-phone').endpoint }));
    expect(await prisma.pushSubscription.count()).toBe(1);
  });

  it('refuses students', async () => {
    await signInAs('aisha');
    expect((await subscriptionRoute.POST(request('POST', device('phone')))).status).toBe(403);
    expect(await prisma.pushSubscription.count()).toBe(0);
  });

  it('reports no key when phone notifications are not set up', async () => {
    delete process.env.VAPID_PUBLIC_KEY;
    await signInAs('priya@school.edu');
    expect(await (await subscriptionRoute.GET()).json()).toEqual({
      public_key: null,
      missing: ['VAPID_PUBLIC_KEY'],
    });
  });

  it('names every key the site cannot see, and never a value', async () => {
    delete process.env.VAPID_PUBLIC_KEY;
    process.env.VAPID_PRIVATE_KEY = '   ';
    await signInAs('priya@school.edu');
    expect(await (await subscriptionRoute.GET()).json()).toEqual({
      public_key: null,
      missing: ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY'],
    });
  });
});

describe('using a card', () => {
  it('notifies the room’s lecturer’s phone with the student and card', async () => {
    const card = await createCard({ actor: admin, schoolId: school.id, name: 'Snack Rush', rarity: 'C' });
    await setDeck(lecturer, room, [{ card_id: card.id, copies_total: 3 }]);
    const enrollment = await prisma.enrollment.create({
      data: { roomId: room.id, studentId: student.id },
    });
    const fresh = await prisma.room.findUniqueOrThrow({ where: { id: room.id } });
    const granted = await grantCard(lecturer, fresh, enrollment.id, card.id);

    await saveSubscription(lecturer, device('priya-phone'), null);
    await saveSubscription(otherLecturer, device('omar-phone'), null);

    await signInAs('aisha');
    const response = await useRoute.POST(
      request('POST', { note: 'Using it now' }),
      params({ itemId: granted.itemId }),
    );
    expect(response.status).toBe(200);

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      endpoint: 'https://push.example.com/priya-phone',
      payload: { title: 'Aisha Tan used Snack Rush', body: 'Finance 201 · “Using it now”' },
    });
    expect(otherRoom.id).toBeTruthy();
  });

  it('still spends the card when the push service is down', async () => {
    const card = await createCard({ actor: admin, schoolId: school.id, name: 'Snack Rush', rarity: 'C' });
    await setDeck(lecturer, room, [{ card_id: card.id, copies_total: 3 }]);
    const enrollment = await prisma.enrollment.create({
      data: { roomId: room.id, studentId: student.id },
    });
    const fresh = await prisma.room.findUniqueOrThrow({ where: { id: room.id } });
    const granted = await grantCard(lecturer, fresh, enrollment.id, card.id);

    await saveSubscription(lecturer, device('priya-phone'), null);
    failFor.set('https://push.example.com/priya-phone', 503);

    await signInAs('aisha');
    const response = await useRoute.POST(request('POST', {}), params({ itemId: granted.itemId }));
    expect(response.status).toBe(200);
    expect(
      (await prisma.inventoryItem.findUniqueOrThrow({ where: { id: granted.itemId } })).state,
    ).toBe('used');
  });
});
