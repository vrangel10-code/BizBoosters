import type { Card, RarityCode, User } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { apiError } from '../errors';
import { cardImageUrl, deleteCardImage, processCardImage } from './card-images';
import { recordActivity } from './activity';
import { recordAudit } from './audit';
import { evaluateLowStock } from './decks';

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

export interface CreateCardInput {
  actor: User;
  schoolId: string;
  name: string;
  rarity: RarityCode;
  effectText?: string | null;
  description?: string | null;
  sourceUrl?: string | null;
}

export async function createCard({
  actor,
  schoolId,
  name,
  rarity,
  effectText,
  description,
  sourceUrl,
}: CreateCardInput): Promise<Card> {
  const trimmed = name.trim();
  if (!trimmed) throw apiError('validation_failed', 'A card name is required.');

  try {
    return await prisma.card.create({
      data: {
        schoolId,
        name: trimmed,
        rarity,
        effectText: effectText?.trim() || null,
        description: description?.trim() || null,
        sourceUrl: sourceUrl ?? null,
        createdBy: actor.id,
      },
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw apiError('card_name_in_use', 'A card with that name already exists.');
    }
    throw error;
  }
}

export interface UpdateCardInput {
  actor: User;
  cardId: string;
  name?: string;
  rarity?: RarityCode;
  effectText?: string | null;
  description?: string | null;
  /**
   * Required to change the rarity of a card that is already in a deck. See
   * updateCard for why this is a confirmation rather than a lock.
   */
  confirmRarityChange?: boolean;
}

/**
 * Renaming is expected and safe: activity events snapshot the name they
 * recorded, so a rename in week ten never rewrites what the log said in week
 * two.
 *
 * Rarity is different. Changing it on a card already in a deck moves every
 * copy into another rarity bucket — the odds shift in each of those rooms, and
 * cards students are holding change which trades they qualify for. That used
 * to be a hard lock. It is now a confirmation: the administrator may have a
 * good reason (a card that turned out too strong), but the change has to be
 * asked for knowingly, and it is audited. Nothing about conservation is
 * affected — copies belong to the card, not to its rarity — and draws already
 * made keep the rarity they were drawn at.
 */
export async function updateCard({
  actor,
  cardId,
  name,
  rarity,
  effectText,
  description,
  confirmRarityChange = false,
}: UpdateCardInput): Promise<Card> {
  const card = await prisma.card.findUnique({
    where: { id: cardId },
    include: { _count: { select: { roomCards: true } } },
  });

  if (!card || card.schoolId !== actor.schoolId) throw apiError('not_found', 'Not found.');

  const rarityChanging = rarity !== undefined && rarity !== card.rarity;
  if (rarityChanging && card._count.roomCards > 0 && !confirmRarityChange) {
    throw apiError(
      'rarity_locked',
      `This card is in ${card._count.roomCards} deck${card._count.roomCards === 1 ? '' : 's'}. ` +
        'Changing its rarity changes the odds there. Confirm to go ahead.',
      { rooms_using: card._count.roomCards },
    );
  }

  const data: Prisma.CardUpdateInput = {};
  if (name !== undefined) {
    const trimmed = name.trim();
    if (!trimmed) throw apiError('validation_failed', 'A card name is required.');
    data.name = trimmed;
  }
  if (rarity !== undefined) data.rarity = rarity;
  if (effectText !== undefined) data.effectText = effectText?.trim() || null;
  if (description !== undefined) data.description = description?.trim() || null;

  if (Object.keys(data).length === 0) {
    throw apiError('validation_failed', 'Nothing to change.');
  }

  let updated: Card;
  try {
    updated = await prisma.card.update({ where: { id: cardId }, data });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw apiError('card_name_in_use', 'A card with that name already exists.');
    }
    throw error;
  }

  if (rarityChanging && card._count.roomCards > 0) {
    await recordAudit({
      action: 'card.rarity_changed',
      actorUserId: actor.id,
      payload: {
        card_id: card.id,
        card_name: updated.name,
        from: card.rarity,
        to: updated.rarity,
        rooms_using: card._count.roomCards,
      },
    });
  }
  return updated;
}

export async function setCardImage(
  actor: User,
  cardId: string,
  file: Buffer,
  declaredType?: string,
): Promise<Card> {
  const card = await prisma.card.findUnique({ where: { id: cardId } });
  if (!card || card.schoolId !== actor.schoolId) throw apiError('not_found', 'Not found.');

  const processed = await processCardImage(cardId, file, { declaredType: declaredType ?? '' });

  const updated = await prisma.card.update({
    where: { id: cardId },
    data: { imageKey: processed.keyStem },
  });

  // Only after the new art is committed, so a failed upload never leaves the
  // card with no image at all.
  if (card.imageKey && card.imageKey !== processed.keyStem) {
    await deleteCardImage(card.imageKey);
  }

  return updated;
}

/**
 * Archiving hides a card from new decks but leaves existing decks alone —
 * copies already in circulation keep working.
 */
export async function archiveCard(actor: User, cardId: string): Promise<void> {
  const card = await prisma.card.findUnique({ where: { id: cardId } });
  if (!card || card.schoolId !== actor.schoolId) throw apiError('not_found', 'Not found.');

  await prisma.card.update({ where: { id: cardId }, data: { isArchived: true } });
}

export interface CardView {
  id: string;
  name: string;
  rarity: RarityCode;
  effect_text: string | null;
  description: string | null;
  image_url: string | null;
  /** The sharp 800px copy, for showing the card large. */
  image_full_url: string | null;
  is_archived: boolean;
  rooms_using: number;
  /** Copies in students' hands right now. */
  held: number;
  /** Ever drawn or held — decides whether deleting removes or retires it. */
  has_history: boolean;
}

export async function listCards(
  schoolId: string,
  options: { includeArchived?: boolean } = {},
): Promise<CardView[]> {
  const cards = await prisma.card.findMany({
    where: { schoolId, ...(options.includeArchived ? {} : { isArchived: false }) },
    orderBy: [{ rarity: 'asc' }, { name: 'asc' }],
    include: {
      _count: {
        select: {
          roomCards: true,
          draws: true,
          inventory: true,
        },
      },
    },
  });

  // Held copies, for every card at once rather than a count per card.
  const heldRows = await prisma.inventoryItem.groupBy({
    by: ['cardId'],
    where: { state: 'owned', card: { schoolId } },
    _count: true,
  });
  const heldFor = new Map(heldRows.map((row) => [row.cardId, row._count]));

  return cards.map((card) => ({
    id: card.id,
    name: card.name,
    rarity: card.rarity,
    effect_text: card.effectText,
    description: card.description,
    image_url: cardImageUrl(card.imageKey),
    image_full_url: cardImageUrl(card.imageKey, 'full'),
    is_archived: card.isArchived,
    rooms_using: card._count.roomCards,
    held: heldFor.get(card.id) ?? 0,
    has_history: card._count.draws > 0 || card._count.inventory > 0,
  }));
}

export interface DeleteCardResult {
  outcome: 'deleted' | 'retired';
  roomsAffected: number;
  /** Copies left in students' hands (retired cards only). */
  heldCopies: number;
}

/**
 * Remove a card from the catalog.
 *
 * What "delete" can mean depends on the card's history, so the service decides
 * rather than the caller:
 *
 * - **Never drawn**: deleted outright, along with its rows in any deck. Nobody
 *   has ever held a copy, so taking it out of a deck changes only the deck.
 *
 * - **Has been drawn**: draws, inventory and the activity log all point at it,
 *   so erasing it would tear holes in students' histories. It is *retired*
 *   instead — archived, so it leaves the catalog and every deck picker, and
 *   taken out of every deck so it can never be drawn again. Copies students
 *   already hold stay theirs until they use them; that follows the same rule
 *   the deck editor uses when a card is dropped, so the copy count still adds
 *   up and the nightly reconciliation stays green.
 *
 * Every affected room is locked, in a fixed order, because this edits decks
 * that draws may be reading at the same moment.
 */
export async function deleteCard(actor: User, cardId: string): Promise<DeleteCardResult> {
  const card = await prisma.card.findUnique({
    where: { id: cardId },
    include: { _count: { select: { draws: true, inventory: true } } },
  });
  if (!card || card.schoolId !== actor.schoolId) throw apiError('not_found', 'Not found.');

  const hasHistory = card._count.draws > 0 || card._count.inventory > 0;

  const result = await prisma.$transaction(async (tx) => {
    const rows = await tx.roomCard.findMany({
      where: { cardId },
      orderBy: { roomId: 'asc' },
    });

    for (const row of rows) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${row.roomId}, 0))`;
    }

    let heldCopies = 0;
    for (const row of rows) {
      const held = row.copiesTotal - row.copiesRemaining;
      heldCopies += held;
      if (held === 0) {
        await tx.roomCard.delete({ where: { id: row.id } });
      } else {
        await tx.roomCard.update({
          where: { id: row.id },
          data: { copiesTotal: held, copiesRemaining: 0 },
        });
      }
      await recordActivity(
        {
          roomId: row.roomId,
          type: 'pool.updated',
          actorUserId: actor.id,
          payload: {
            reason: hasHistory ? 'card_retired' : 'card_deleted',
            card_id: card.id,
            card_name: card.name,
          },
        },
        tx,
      );
    }

    if (hasHistory) {
      await tx.card.update({ where: { id: cardId }, data: { isArchived: true } });
    } else {
      await tx.card.delete({ where: { id: cardId } });
    }

    await recordAudit(
      {
        action: hasHistory ? 'card.retired' : 'card.deleted',
        actorUserId: actor.id,
        payload: {
          card_id: card.id,
          card_name: card.name,
          rooms_affected: rows.length,
          held_copies: heldCopies,
        },
      },
      tx,
    );

    return { roomIds: rows.map((row) => row.roomId), heldCopies };
  });

  // Art goes only once the card itself is gone; a retired card keeps it, since
  // students still holding a copy still see it.
  if (!hasHistory && card.imageKey) await deleteCardImage(card.imageKey).catch(() => undefined);
  for (const roomId of result.roomIds) {
    await evaluateLowStock(roomId, actor.id).catch(() => undefined);
  }

  return {
    outcome: hasHistory ? 'retired' : 'deleted',
    roomsAffected: result.roomIds.length,
    heldCopies: result.heldCopies,
  };
}
