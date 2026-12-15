import { randomUUID } from 'node:crypto';
import { beforeEach, afterAll, describe, expect, it } from 'vitest';
import type { Room, School, User } from '@prisma/client';
import { prisma, resetDatabase, createSchool, seedUser, testIp } from './helpers';
import { createRoom } from '../src/server/services/rooms';
import {
  addExistingStudents,
  createAndEnrollStudent,
  removeStudent,
} from '../src/server/services/roster';
import { createCard } from '../src/server/services/cards';
import { setDeck } from '../src/server/services/decks';
import { adjustTokens, awardTokens, undoTokenTransaction } from '../src/server/services/tokens';
import { drawCard } from '../src/server/services/draws';
import { roomLeaderboard } from '../src/server/services/leaderboard';

let school: School;
let educator: User;
let room: Room;

beforeEach(async () => {
  await resetDatabase();
  school = await createSchool();
  educator = await seedUser({
    schoolId: school.id,
    role: 'educator',
    email: 'sam@school.edu',
    password: 'correct-horse-battery',
  });
  room = await createRoom({ actor: educator, schoolId: school.id, name: 'Enterprise 7B' });
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function addStudent(name: string, tokens = 0, target: Room = room) {
  const student = await createAndEnrollStudent({
    actor: educator,
    schoolId: school.id,
    roomId: target.id,
    displayName: name,
    ip: testIp,
  });
  if (tokens > 0) {
    await awardTokens({
      actor: educator,
      roomId: target.id,
      enrollmentIds: [student.enrollmentId],
      amount: tokens,
    });
  }
  const user = await prisma.user.findUniqueOrThrow({ where: { id: student.userId } });
  return { ...student, user };
}

const places = async (viewerEnrollmentId?: string) => {
  const board = await roomLeaderboard(room.id, { viewerEnrollmentId });
  return {
    ...board,
    rows: board.top.map((entry) => [entry.rank, entry.name, entry.earned]),
  };
};

describe('roomLeaderboard', () => {
  it('ranks by tokens earned and shows the top five', async () => {
    const amounts = [10, 70, 40, 90, 20, 60, 30];
    for (const [index, amount] of amounts.entries()) {
      await addStudent(`Student ${String.fromCharCode(65 + index)}`, amount);
    }

    const { rows, ranked } = await places();
    expect(rows).toEqual([
      [1, 'Student D', 90],
      [2, 'Student B', 70],
      [3, 'Student F', 60],
      [4, 'Student C', 40],
      [5, 'Student G', 30],
    ]);
    expect(ranked).toBe(7);
  });

  it('lets equal totals share a place, and keeps ties at fifth', async () => {
    await addStudent('Aisha Tan', 50);
    await addStudent('Ben Cole', 50);
    await addStudent('Chi Nwosu', 40);
    await addStudent('Dev Rao', 30);
    await addStudent('Eli Park', 20);
    await addStudent('Fatimah Ali', 20);

    const { rows } = await places();
    expect(rows).toEqual([
      [1, 'Aisha Tan', 50],
      [1, 'Ben Cole', 50],
      [3, 'Chi Nwosu', 40],
      [4, 'Dev Rao', 30],
      [5, 'Eli Park', 20],
      [5, 'Fatimah Ali', 20],
    ]);
  });

  it('does not lower a total when tokens are spent on draws', async () => {
    const card = await createCard({ actor: educator, schoolId: school.id, name: 'Snack', rarity: 'C' });
    await setDeck(educator, room, [{ card_id: card.id, copies_total: 5 }]);
    const fresh = await prisma.room.findUniqueOrThrow({ where: { id: room.id } });

    const spender = await addStudent('Aisha Tan', 60);
    await addStudent('Ben Cole', 50);
    await drawCard({
      actor: spender.user,
      room: fresh,
      enrollmentId: spender.enrollmentId,
      idempotencyKey: randomUUID(),
    });
    await drawCard({
      actor: spender.user,
      room: fresh,
      enrollmentId: spender.enrollmentId,
      idempotencyKey: randomUUID(),
    });

    const balance = await prisma.enrollment.findUniqueOrThrow({ where: { id: spender.enrollmentId } });
    expect(balance.tokenBalance).toBe(60 - 2 * fresh.drawCostTokens);
    expect((await places()).rows[0]).toEqual([1, 'Aisha Tan', 60]);
  });

  it('counts corrections both ways and cancels an undone award', async () => {
    const student = await addStudent('Aisha Tan', 40);
    await adjustTokens({
      actor: educator,
      roomId: room.id,
      enrollmentId: student.enrollmentId,
      delta: -15,
      note: 'Late submission',
    });
    expect((await places()).rows).toEqual([[1, 'Aisha Tan', 25]]);

    await awardTokens({
      actor: educator,
      roomId: room.id,
      enrollmentIds: [student.enrollmentId],
      amount: 100,
      note: 'Typo — meant 10',
    });
    const mistake = await prisma.tokenTransaction.findFirstOrThrow({
      where: { enrollmentId: student.enrollmentId, delta: 100 },
    });
    await undoTokenTransaction(educator, mistake.id, room.id);

    expect((await places()).rows).toEqual([[1, 'Aisha Tan', 25]]);
  });

  it('leaves out students who have earned nothing, and removed students', async () => {
    await addStudent('Aisha Tan', 30);
    await addStudent('Ben Cole');
    const leaving = await addStudent('Chi Nwosu', 80);

    await removeStudent(educator, room.id, leaving.enrollmentId);

    const { rows, ranked } = await places();
    expect(rows).toEqual([[1, 'Aisha Tan', 30]]);
    expect(ranked).toBe(1);
  });

  it('gives a re-added student back what they earned, not what removal cleared', async () => {
    const student = await addStudent('Aisha Tan', 80);
    await removeStudent(educator, room.id, student.enrollmentId);
    await addExistingStudents({ actor: educator, roomId: room.id, studentIds: [student.userId], ip: testIp });

    expect((await places()).rows).toEqual([[1, 'Aisha Tan', 80]]);
  });

  it('counts each room separately', async () => {
    const other = await createRoom({ actor: educator, schoolId: school.id, name: 'Marketing 101' });
    const student = await addStudent('Aisha Tan', 30);
    await addExistingStudents({ actor: educator, roomId: other.id, studentIds: [student.userId], ip: testIp });
    const enrollment = await prisma.enrollment.findFirstOrThrow({
      where: { roomId: other.id, studentId: student.userId },
    });
    await awardTokens({ actor: educator, roomId: other.id, enrollmentIds: [enrollment.id], amount: 500 });

    expect((await places()).rows).toEqual([[1, 'Aisha Tan', 30]]);
  });

  it('shows a student their own place when they are outside the top five', async () => {
    for (const [index, amount] of [90, 80, 70, 60, 50, 40].entries()) {
      await addStudent(`Student ${index + 1}`, amount);
    }
    const me = await addStudent('Zed Low', 10);

    const board = await places(me.enrollmentId);
    expect(board.top).toHaveLength(5);
    expect(board.viewer).toMatchObject({ rank: 7, name: 'Zed Low', earned: 10 });

    // Inside the top five, they are simply marked in it.
    const leader = await prisma.enrollment.findFirstOrThrow({
      where: { roomId: room.id, student: { displayName: 'Student 1' } },
    });
    expect((await places(leader.id)).viewer).toBeNull();
  });
});
