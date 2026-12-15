import { updateCardSchema } from '@/lib/validation';
import { requireAdmin } from '@/server/auth/guard';
import { deleteCard, updateCard } from '@/server/services/cards';
import { cardImageUrl } from '@/server/services/card-images';
import { handle, json, parseBody } from '@/server/http';

export const dynamic = 'force-dynamic';

export const PATCH = handle(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const { user } = await requireAdmin();
    const { id } = await context.params;
    const body = await parseBody(request, updateCardSchema);

    const card = await updateCard({
      actor: user,
      cardId: id,
      name: body.name,
      rarity: body.rarity,
      effectText: body.effect_text,
      description: body.description,
      confirmRarityChange: body.confirm_rarity_change ?? false,
    });

    return json({
      card: {
        id: card.id,
        name: card.name,
        rarity: card.rarity,
        effect_text: card.effectText,
        image_url: cardImageUrl(card.imageKey),
      },
    });
  },
);

/**
 * Deletes a card nobody has ever drawn; retires one that has history. The
 * response says which happened — see deleteCard.
 */
export const DELETE = handle(
  async (_request: Request, context: { params: Promise<{ id: string }> }) => {
    const { user } = await requireAdmin();
    const { id } = await context.params;

    const result = await deleteCard(user, id);
    return json({
      outcome: result.outcome,
      rooms_affected: result.roomsAffected,
      held_copies: result.heldCopies,
    });
  },
);
