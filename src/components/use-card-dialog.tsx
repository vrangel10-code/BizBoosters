'use client';

import { useEffect, useRef, useState } from 'react';

export interface UseCardTarget {
  name: string;
  rarity: string;
  effect_text: string | null;
  image_url: string | null;
  count: number;
}

const RARITY_LABEL: Record<string, string> = {
  C: 'Common',
  U: 'Uncommon',
  R: 'Rare',
  L: 'Legendary',
};

/**
 * "Are you sure?" before a card is spent.
 *
 * Using a card cannot be undone — the copy goes straight back into the shared
 * deck and the teacher is told — and it sat behind a single tap, right beside
 * the trade checkboxes, on a phone. This puts one deliberate step in front of it.
 *
 * Built on the native `<dialog>` with `showModal()`, which supplies what a
 * hand-rolled modal usually gets wrong: focus is held inside, the page behind
 * is inert to clicks and screen readers, and Escape cancels. The parent mounts
 * this only while a card is pending, so opening is "mount" and cancelling is
 * "unmount" — there is no stale open state to fall out of sync.
 *
 * Focus starts on Cancel rather than on the note field. On a phone, focusing a
 * text box raises the keyboard over the very card being confirmed; and for an
 * action that cannot be undone, the key nearest the thumb should be the safe one.
 */
export default function UseCardDialog({
  card,
  busy,
  onCancel,
  onConfirm,
}: {
  card: UseCardTarget;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (note: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) {
      element.showModal();
      cancel.current?.focus();
    }
  }, []);

  const label = RARITY_LABEL[card.rarity] ?? card.rarity;

  return (
    <dialog
      ref={dialog}
      className="modal"
      aria-labelledby="use-card-title"
      aria-describedby="use-card-explainer"
      // Escape fires `cancel`; route it through the same path as the button so
      // a request in flight cannot be abandoned half-way.
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
      // A click on the dimmed backdrop lands on the dialog element itself.
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <div className="modal-body">
        <div className={`bb-card card-${card.rarity} modal-card`}>
          {card.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={card.image_url} alt="" />
          ) : (
            <span className="bb-card-initial" aria-hidden="true">
              {card.name.slice(0, 1)}
            </span>
          )}
        </div>

        <div className="modal-text">
          <p className={`eyebrow rarity-${card.rarity}`}>{label}</p>
          <h2 id="use-card-title">Use {card.name}?</h2>
          {card.effect_text ? <p className="modal-effect">{card.effect_text}</p> : null}

          <p id="use-card-explainer" className="muted">
            The card goes back into the deck for everyone and your teacher is told you used it.
            This can&apos;t be undone.
            {card.count > 1 ? ` You'll still have ${card.count - 1} more.` : ''}
          </p>

          <label htmlFor="use-card-note">
            Note for your teacher <span className="muted">(optional)</span>
          </label>
          <textarea
            id="use-card-note"
            rows={2}
            maxLength={300}
            placeholder="e.g. Using it on Friday's quiz"
            value={note}
            disabled={busy}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
      </div>

      <div className="modal-actions">
        <button type="button" ref={cancel} className="secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button type="button" onClick={() => onConfirm(note)} disabled={busy}>
          {busy ? 'Using…' : 'Use card'}
        </button>
      </div>
    </dialog>
  );
}
