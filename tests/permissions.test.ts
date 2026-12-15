import { beforeEach, afterAll, describe, expect, it, vi } from 'vitest';
import type { School } from '@prisma/client';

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

const { prisma, resetDatabase, createSchool, seedUser } = await import('./helpers');
const { previewInvitation } = await import('../src/server/services/invitations');
const { POST: loginRoute } = await import('../src/app/api/v1/auth/login/route');
const rooms = await import('../src/app/api/v1/rooms/route');
const roomStudents = await import('../src/app/api/v1/rooms/[roomId]/students/route');
const roomDelete = await import('../src/app/api/v1/rooms/[roomId]/delete/route');
const cards = await import('../src/app/api/v1/cards/route');
const card = await import('../src/app/api/v1/cards/[id]/route');
const cardArchive = await import('../src/app/api/v1/cards/[id]/archive/route');
const invitations = await import('../src/app/api/v1/admin/invitations/route');
const resend = await import('../src/app/api/v1/admin/invitations/[id]/resend/route');

let school: School;

const request = (method: string, body?: unknown) =>
  new Request('http://localhost/api/v1/x', {
    method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.20' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

const params = <T extends Record<string, string>>(value: T) => ({ params: Promise.resolve(value) });

const read = async (response: Response) => ({
  status: response.status,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: ((await response.json().catch(() => ({}))) ?? {}) as any,
});

const signInAs = async (email: string) => {
  jar.clear();
  const result = await read(
    await loginRoute(request('POST', { identifier: email, password: 'correct-horse-battery' })),
  );
  expect(result.status).toBe(200);
};

beforeEach(async () => {
  jar.clear();
  await resetDatabase();
  school = await createSchool();
  await seedUser({
    schoolId: school.id,
    role: 'school_admin',
    email: 'admin@school.edu',
    password: 'correct-horse-battery',
  });
  await seedUser({
    schoolId: school.id,
    role: 'educator',
    email: 'lecturer@school.edu',
    password: 'correct-horse-battery',
  });
});

afterAll(async () => {
  await prisma.$disconnect();
});

/**
 * A lecturer runs their own classes and nothing school-wide. Each assertion is
 * against the API, not the interface: hiding a link is not access control.
 */
describe('a lecturer', () => {
  it('creates a room and adds students to it', async () => {
    await signInAs('lecturer@school.edu');

    const room = await read(await rooms.POST(request('POST', { name: 'Marketing 101' })));
    expect(room.status).toBe(201);
    const roomId = room.body.room.id as string;

    const student = await read(
      await roomStudents.POST(
        request('POST', { display_name: 'Aisha Tan' }),
        params({ roomId }),
      ),
    );
    expect(student.status).toBe(201);
  });

  it('sees only their own rooms, not the administrator’s', async () => {
    await signInAs('admin@school.edu');
    await rooms.POST(request('POST', { name: 'Admin room' }));

    await signInAs('lecturer@school.edu');
    await rooms.POST(request('POST', { name: 'My room' }));

    const listed = await read(await rooms.GET(request('GET')));
    const names = (listed.body.data as { name: string }[]).map((row) => row.name);
    expect(names).toEqual(['My room']);
  });

  it('can read the card catalog, to build a deck from it', async () => {
    await signInAs('lecturer@school.edu');
    expect((await cards.GET(request('GET'))).status).toBe(200);
  });

  it('cannot add, edit, archive or delete catalog cards', async () => {
    await signInAs('admin@school.edu');
    const created = await read(await cards.POST(request('POST', { name: 'Snack Rush', rarity: 'C' })));
    expect(created.status).toBe(201);
    const cardId = (created.body.card?.id ?? created.body.id) as string;

    await signInAs('lecturer@school.edu');
    expect(
      (await read(await cards.POST(request('POST', { name: 'Free Legendary', rarity: 'L' })))).status,
    ).toBe(403);
    expect(
      (await read(await card.PATCH(request('PATCH', { name: 'Renamed' }), params({ id: cardId }))))
        .status,
    ).toBe(403);
    expect(
      (await read(await cardArchive.POST(request('POST'), params({ id: cardId })))).status,
    ).toBe(403);
    expect(
      (await read(await card.DELETE(request('DELETE'), params({ id: cardId })))).status,
    ).toBe(403);

    expect(await prisma.card.count()).toBe(1);
    expect((await prisma.card.findUniqueOrThrow({ where: { id: cardId } })).name).toBe('Snack Rush');
  });

  it('cannot delete a room, even their own', async () => {
    await signInAs('lecturer@school.edu');
    const room = await read(await rooms.POST(request('POST', { name: 'Marketing 101' })));

    const attempt = await read(
      await roomDelete.POST(
        request('POST', { confirm: 'Marketing 101' }),
        params({ roomId: room.body.room.id as string }),
      ),
    );
    expect(attempt.status).toBe(403);
  });

  it('cannot invite other lecturers', async () => {
    await signInAs('lecturer@school.edu');
    const attempt = await read(
      await invitations.POST(request('POST', { email: 'friend@school.edu' })),
    );
    expect(attempt.status).toBe(403);
  });
});

/**
 * With no email transport the invite link would otherwise exist only in the
 * server log, so it is returned to the administrator who asked for it.
 */
describe('inviting a lecturer', () => {
  it('hands the administrator a working, single-purpose link', async () => {
    await signInAs('admin@school.edu');
    const created = await read(
      await invitations.POST(request('POST', { email: 'new@school.edu' })),
    );

    expect(created.status).toBe(201);
    const url = created.body.invite_url as string;
    expect(url).toMatch(/\/invite\/[A-Za-z0-9_-]+$/);

    const preview = await previewInvitation(url.split('/invite/')[1]!);
    expect(preview.email).toBe('new@school.edu');
    expect(preview.role).toBe('educator');
  });

  it('issues a new link on resend and kills the old one', async () => {
    await signInAs('admin@school.edu');
    const created = await read(
      await invitations.POST(request('POST', { email: 'new@school.edu' })),
    );
    const oldToken = (created.body.invite_url as string).split('/invite/')[1]!;

    const resent = await read(
      await resend.POST(request('POST'), params({ id: created.body.invitation.id as string })),
    );
    const newToken = (resent.body.invite_url as string).split('/invite/')[1]!;

    expect(newToken).not.toBe(oldToken);
    await expect(previewInvitation(newToken)).resolves.toBeTruthy();
    await expect(previewInvitation(oldToken)).rejects.toBeTruthy();
  });

  it('never lists the link afterwards', async () => {
    await signInAs('admin@school.edu');
    await invitations.POST(request('POST', { email: 'new@school.edu' }));

    const listed = await read(await invitations.GET(request('GET')));
    expect(JSON.stringify(listed.body)).not.toMatch(/invite\//);
  });
});
