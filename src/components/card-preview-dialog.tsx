'use client';

import { useEffect, useRef } from 'react';

export interface PreviewCard {
  id: string;
  name: string;
  rarity: string;
  image_url: string | null;
  /** A larger copy of the art, when there is one. */
  image_full_url?: string | null;
  effect_text?: string | null;
  description?: string | null;
}

const RARITY_LABEL: Record<string, string> = {
  C: 'Common',
  U: 'Uncommon',
  R: 'Rare',
  L: 'Legendary',
};

/**
 * A card at a size you can read.
 *
 * Deck thumbnails are 48px wide, and the card art carries its own small print,
 * so a lecturer choosing copies could not tell what a card does. This shows one
 * card large, with its details, and steps through the rest with the arrow
 * buttons or the ← → keys.
 *
 * Native `<dialog>` with `showModal()`, like the use-card confirmation: focus
 * stays inside, the page behind is inert, Escape closes. The parent mounts it
 * only while a card is being previewed.
 */
export default function CardPreviewDialog({
  cards,
  index,
  onIndexChange,
  onClose,
  detail,
}: {
  cards: PreviewCard[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  /** Extra line under the card's details, e.g. how many copies are in the deck. */
  detail?: (card: PreviewCard) => React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const card = cards[index];
  const hasPrev = index > 0;
  const hasNext = index < cards.length - 1;

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  if (!card) return null;
  const label = RARITY_LABEL[card.rarity] ?? card.rarity;

  return (
    <dialog
      ref={dialog}
      className="modal card-preview"
      aria-labelledby="card-preview-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        if (event.target instanceof HTMLInputElement) return;
        if (event.key === 'ArrowLeft' && hasPrev) onIndexChange(index - 1);
        if (event.key === 'ArrowRight' && hasNext) onIndexChange(index + 1);
      }}
    >
      <div className="card-preview-body">
        <div className={`bb-card card-${card.rarity} card-preview-art`}>
          {card.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={card.image_full_url ?? card.image_url} alt={`${card.name} card`} />
          ) : (
            <span className="bb-card-initial" aria-hidden="true">
              {card.name.slice(0, 1)}
            </span>
          )}
        </div>

        <div className="card-preview-text">
          <p className={`eyebrow rarity-${card.rarity}`}>{label}</p>
          <h2 id="card-preview-title">{card.name}</h2>
          {card.effect_text ? <p className="modal-effect">{card.effect_text}</p> : null}
          {card.description ? <p className="muted">{card.description}</p> : null}
          {detail ? <p className="card-preview-detail">{detail(card)}</p> : null}
        </div>
      </div>

      <div className="modal-actions card-preview-actions">
        <button
          type="button"
          className="secondary"
          onClick={() => onIndexChange(index - 1)}
          disabled={!hasPrev}
          aria-label="Previous card"
        >
          ← Previous
        </button>
        <span className="card-preview-count muted">
          {index + 1} of {cards.length}
        </span>
        <button
          type="button"
          className="secondary"
          onClick={() => onIndexChange(index + 1)}
          disabled={!hasNext}
          aria-label="Next card"
        >
          Next →
        </button>
        <button type="button" onClick={onClose} autoFocus>
          Close
        </button>
      </div>
    </dialog>
  );
}
