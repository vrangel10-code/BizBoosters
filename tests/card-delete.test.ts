import { randomUUID } from 'node:crypto';
import { beforeEach, afterAll, describe, expect, it } from 'vitest';
import type { Card, Room, School, User } from '@prisma/client';
import { prisma, resetDatabase, createSchool, seedUser, testIp } from './helpers';
import { createRoom } from '../src/server/services/rooms';
import { createAndEnrollStudent } from '../src/server/services/roster';
import { createCard, deleteCard, listCards } from '../src/server/services/cards';
import { getDeck, getDeckOdds, setDeck } from '../src/server/services/decks';
import { awardTokens } from '../src/server/services/tokens';
import { drawCard } from '../src/server/services/draws';
import { findBalanceDrift, findCopyDrift } from '../src/server/services/reconciliation';
import { ApiError } from '../src/server/errors';

let school: School;
let admin: User;
let room: Room;

beforeEach(async () => {
  await resetDatabase();
  school = await createSchool();
  admin = await seedUser({
    schoolId: school.id,
    role: 'school_admin',
    email: 'admin@school.edu',
    password: 'correct-horse-battery',
  });
  room = await createRoom({ actor: admin, schoolId: school.id, name: 'Enterprise 7B' });
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** The nightly reconciliation must stay green whatever delete does. */
const expectIntegrity = async () => {
  expect(await findCopyDrift()).toEqual([]);
  expect(await findBalanceDrift()).toEqual([]);
};

const card = (name: string, rarity: 'C' | 'U' | 'R' | 'L' = 'C') =>
  createCard({ actor: admin, schoolId: school.id, name, rarity });

/** A student who has drawn every copy of a one-card deck. */
async function studentHolding(target: Card, copies: number) {
  await setDeck(admin, room, [{ card_id: target.id, copies_total: copies }]);
  const student = await createAndEnrollStudent({
    actor: admin,
    schoolId: school.id,
    roomId: room.id,
    displayName: 'Aisha Tan',
    ip: testIp,
  });
  await awardTokens({
    actor: admin,
    roomId: room.id,
    enrollmentIds: [student.enrollmentId],
    amount: 20 * copies,
  });
  const user = await prisma.user.findUniqueOrThrow({ where: { id: student.userId } });
  const fresh = await prisma.room.findUniqueOrThrow({ where: { id: room.id } });
  for (let i = 0; i < copies; i += 1) {
    await drawCard({ actor: user, room: fresh, enrollmentId: student.enrollmentId, idempotencyKey: randomUUID() });
  }
  return { ...student, user };
}

describe('deleteCard', () => {
  it('removes a card nobody has used, completely', async () => {
    const created = await card('Snack Rush');

    const result = await deleteCard(admin, created.id);

    expect(result.outcome).toBe('deleted');
    expect(await prisma.card.findUnique({ where: { id: created.id } })).toBeNull();
  });

  it('takes a never-drawn card out of its decks and leaves the rest alone', async () => {
    const doomed = await card('Snack Rush');
    const kept = await card('Market Insider', 'U');
    await setDeck(admin, room, [
      { card_id: doomed.id, copies_total: 6 },
      { card_id: kept.id, copies_total: 4 },
    ]);

    const result = await deleteCard(admin, doomed.id);

    expect(result).toMatchObject({ outcome: 'deleted', roomsAffected: 1, heldCopies: 0 });
    const deck = await getDeck(room.id);
    expect(deck.map((row) => row.name)).toEqual(['Market Insider']);
    expect((await getDeckOdds(room)).total).toBe(4);
    await expectIntegrity();
  });

  /**
   * The case that cannot be a real delete: draws, inventory and the log point
   * at the card. It is retired — gone from the catalog and from the deck, so it
   * can never be drawn again — while copies already in hands stay put.
   */
  it('retires a drawn card instead, keeping students’ copies', async () => {
    const drawn = await card('Golden Spy', 'R');
    const student = await studentHolding(drawn, 2);
    await prisma.roomCard.updateMany({
      where: { roomId: room.id, cardId: drawn.id },
      data: { copiesTotal: 5, copiesRemaining: 3 },
    });

    const result = await deleteCard(admin, drawn.id);

    expect(result).toMatchObject({ outcome: 'retired', roomsAffected: 1, heldCopies: 2 });

    // Gone from the catalog, still on record.
    expect(await listCards(school.id)).toHaveLength(0);
    expect((await prisma.card.findUniqueOrThrow({ where: { id: drawn.id } })).isArchived).toBe(true);

    // Nothing left to draw; the two in hand are still the student's.
    const row = await prisma.roomCard.findFirstOrThrow({ where: { roomId: room.id, cardId: drawn.id } });
    expect(row).toMatchObject({ copiesTotal: 2, copiesRemaining: 0 });
    expect(
      await prisma.inventoryItem.count({
        where: { enrollmentId: student.enrollmentId, cardId: drawn.id, state: 'owned' },
      }),
    ).toBe(2);
    expect((await getDeckOdds(room)).in_deck).toBe(0);

    // History intact.
    expect(await prisma.draw.count({ where: { resultCardId: drawn.id } })).toBe(2);
    await expectIntegrity();
  });

  it('tells each affected room its deck changed', async () => {
    const doomed = await card('Snack Rush');
    await setDeck(admin, room, [{ card_id: doomed.id, copies_total: 3 }]);

    await deleteCard(admin, doomed.id);

    const event = await prisma.activityEvent.findFirst({
      where: { roomId: room.id, type: 'pool.updated' },
      orderBy: { createdAt: 'desc' },
    });
    expect(event?.payload).toMatchObject({ reason: 'card_deleted', card_name: 'Snack Rush' });
  });

  it('refuses another school’s card', async () => {
    const created = await card('Snack Rush');
    const other = await createSchool('Southgate High');
    const otherAdmin = await seedUser({
      schoolId: other.id,
      role: 'school_admin',
      email: 'head@southgate.edu',
      password: 'correct-horse-battery',
    });

    await expect(deleteCard(otherAdmin, created.id)).rejects.toSatisfy(
      (error: unknown) => error instanceof ApiError && error.code === 'not_found',
    );
    expect(await prisma.card.findUnique({ where: { id: created.id } })).not.toBeNull();
  });
});

describe('listCards', () => {
  it('reports held copies and history, which decide what delete will do', async () => {
    const drawn = await card('Golden Spy', 'R');
    const fresh = await card('Snack Rush');
    await studentHolding(drawn, 1);

    const listed = await listCards(school.id);
    const byName = new Map(listed.map((row) => [row.name, row]));

    expect(byName.get('Golden Spy')).toMatchObject({ held: 1, has_history: true });
    expect(byName.get('Snack Rush')).toMatchObject({ held: 0, has_history: false });
    expect(fresh).toBeTruthy();
  });
});
