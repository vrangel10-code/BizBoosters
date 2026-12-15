import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { readSessionCookie, resolveSession } from './session';
import { requireRoomEducator, requireRoomEnrollment } from './room-guard';
import { ApiError } from '../errors';
import { listRoomsForEducator, listRoomsForStudent } from '../services/rooms';

/**
 * The signed-in session, resolved once per request.
 *
 * With the sidebar in a shared layout, the layout and the page both need the
 * session. `cache` makes the second call free within one render, so adding the
 * shell does not add a database round trip to every page — which, on a host
 * that bills for function time, is a cost and not just a latency.
 */
export const currentSession = cache(async () => resolveSession(await readSessionCookie()));

/** Signed in and past the first-login gate, or redirected to where they belong. */
export async function requireSignedIn() {
  const session = await currentSession();
  if (!session) redirect('/login');
  if (session.user.mustChangePassword) redirect('/change-password');
  return session;
}

/**
 * Room lists, cached per request for the same reason as the session: the
 * sidebar and the dashboard (or student home) both want them on the same load.
 */
export const educatorRooms = cache(async () =>
  listRoomsForEducator((await requireSignedIn()).user),
);
export const studentRooms = cache(async () => listRoomsForStudent((await requireSignedIn()).user));

/** The rooms shown in the sidebar, shaped the same for both roles. */
export async function myRooms() {
  const session = await requireSignedIn();
  if (session.user.role === 'student') {
    return (await studentRooms()).map((room) => ({
      id: room.room_id,
      name: room.name,
      archived: false,
    }));
  }
  return (await educatorRooms()).map((room) => ({
    id: room.id,
    name: room.name,
    archived: room.status === 'archived',
  }));
}

/**
 * Every educator room page starts the same way: signed in, not a student, and
 * allowed into this room. A student who lands here is sent to their own view of
 * the room rather than shown an error, and a room they cannot see is a 404 —
 * never a 403, which would confirm the room exists.
 */
export async function loadEducatorRoom(roomId: string) {
  const session = await requireSignedIn();
  if (session.user.role === 'student') redirect(`/rooms/${roomId}/history`);

  const context = await requireRoomEducator(session.user, roomId, { allowArchived: true }).catch(
    (error: unknown) => {
      if (error instanceof ApiError && error.code === 'not_found') notFound();
      throw error;
    },
  );
  return { session, ...context };
}

/** The student-side counterpart. An educator here is sent to the educator view. */
export async function loadStudentRoom(roomId: string, educatorFallback = '') {
  const session = await requireSignedIn();
  if (session.user.role !== 'student') redirect(`/rooms/${roomId}${educatorFallback}`);

  const context = await requireRoomEnrollment(session.user, roomId).catch((error: unknown) => {
    if (error instanceof ApiError) notFound();
    throw error;
  });
  return { session, ...context };
}
