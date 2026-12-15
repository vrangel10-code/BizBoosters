import { useCardSchema } from '@/lib/validation';
import { requireStudent } from '@/server/auth/guard';
import { requireRoomEnrollment } from '@/server/auth/room-guard';
import { useCard } from '@/server/services/card-actions';
import { getDeckOdds } from '@/server/services/decks';
import { notifyCardUsed } from '@/server/services/push';
import { reportError } from '@/server/observability';
import { prisma } from '@/server/db';
import { apiError } from '@/server/errors';
import { handle, json, parseBody } from '@/server/http';

export const dynamic = 'force-dynamic';

const PUSH_WAIT_MS = 4000;

/** Resolves with the promise, or quietly after `ms` if it is still running. */
function withinMs<T>(ms: number, promise: Promise<T>): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(undefined), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Spend a card. No approval gate — it is spent the moment this returns, and the
 * copy is already back in the deck for everyone else.
 */
export const POST = handle(
  async (request: Request, context: { params: Promise<{ itemId: string }> }) => {
    const { user } = await requireStudent();
    const { itemId } = await context.params;
    const body = await parseBody(request, useCardSchema);

    // The room comes from the item, then the enrolment is re-derived from the
    // session — so possessing an item id from another room grants nothing.
    const item = await prisma.inventoryItem.findUnique({ where: { id: itemId } });
    if (!item) throw apiError('item_not_owned', 'That card is not in your collection.');

    const { room, enrollment } = await requireRoomEnrollment(user, item.roomId);

    const result = await useCard(user, room, enrollment.id, itemId, body.note ?? null);

    // Tell the room's lecturers' phones. Awaited rather than fired and
    // forgotten, because a serverless function can be frozen the moment the
    // response is sent — but capped, so a slow push service never holds up the
    // student. The card is already spent and the in-app bell already has it;
    // a lost phone notification costs nothing else.
    const [odds] = await Promise.all([
      getDeckOdds(room),
      withinMs(
        PUSH_WAIT_MS,
        notifyCardUsed({
          roomId: room.id,
          roomName: room.name,
          studentName: user.displayName,
          cardName: result.card.name,
          itemId,
          note: body.note ?? null,
        }),
      ).catch((error: unknown) => {
        reportError(error, { route: 'inventory.use.push', room_id: room.id });
      }),
    ]);

    return json({ item: { id: result.itemId, state: 'used' }, card: result.card, odds });
  },
);
