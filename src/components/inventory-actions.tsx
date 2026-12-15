'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiRequestError } from '@/components/api';
import UseCardDialog from '@/components/use-card-dialog';

export interface InventoryStackView {
  card_id: string;
  name: string;
  rarity: string;
  effect_text: string | null;
  image_url: string | null;
  count: number;
  item_ids: string[];
}

const RARITY_LABEL: Record<string, string> = {
  C: 'Common',
  U: 'Uncommon',
  R: 'Rare',
  L: 'Legendary',
};

const NEXT_RARITY: Record<string, string | undefined> = { C: 'U', U: 'R', R: 'L' };

export default function InventoryActions({
  roomId,
  stacks,
  tradesEnabled,
  tradeRatio,
}: {
  roomId: string;
  stacks: InventoryStackView[];
  tradesEnabled: boolean;
  tradeRatio: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  /** The card awaiting confirmation. Nothing is spent until Confirm is pressed. */
  const [pending, setPending] = useState<InventoryStackView | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await action();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  /**
   * Only reached from the dialog's Confirm button. Cancelling never calls the
   * API at all, so the card simply stays where it was.
   */
  const confirmUse = async (note: string) => {
    const stack = pending;
    if (!stack) return;
    await run(async () => {
      const itemId = stack.item_ids[0];
      if (!itemId) return;
      const trimmed = note.trim();
      await api(`/inventory/${itemId}/use`, {
        method: 'POST',
        body: JSON.stringify(trimmed ? { note: trimmed } : {}),
      });
      setMessage(
        `You used ${stack.name}. Your teacher has been told, and the card is back in the deck for everyone.`,
      );
      setSelected(new Set());
    });
    setPending(null);
  };

  const toggle = (itemId: string) => {
    const next = new Set(selected);
    if (next.has(itemId)) next.delete(itemId);
    else next.add(itemId);
    setSelected(next);
  };

  // Trades need all three cards at the same rarity; the button explains itself
  // rather than silently refusing.
  const selectedItems = [...selected];
  const rarityOf = new Map<string, string>();
  for (const stack of stacks) for (const id of stack.item_ids) rarityOf.set(id, stack.rarity);
  const selectedRarities = new Set(selectedItems.map((id) => rarityOf.get(id)));
  const tradeRarity = selectedRarities.size === 1 ? [...selectedRarities][0] : undefined;
  const canTrade =
    tradesEnabled &&
    selectedItems.length === tradeRatio &&
    tradeRarity !== undefined &&
    NEXT_RARITY[tradeRarity] !== undefined;

  const trade = () =>
    run(async () => {
      const result = await api<{ card: { name: string; rarity: string } }>(
        `/rooms/${roomId}/trades`,
        {
          method: 'POST',
          headers: { 'idempotency-key': crypto.randomUUID() },
          body: JSON.stringify({ item_ids: selectedItems }),
        },
      );
      setMessage(`You traded up and got ${result.card.name}.`);
      setSelected(new Set());
    });

  return (
    <div className="stack">
      {error ? (
        <p className="alert error" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="alert ok" role="status">
          {message}
        </p>
      ) : null}

      <ul className="inventory-grid">
        {stacks.map((stack) => {
          const tradeable = tradesEnabled && NEXT_RARITY[stack.rarity] !== undefined;
          const pickedHere = stack.item_ids.filter((id) => selected.has(id)).length;
          return (
            <li key={stack.card_id} className={`inventory-card${pickedHere > 0 ? ' is-picked' : ''}`}>
              <div className={`bb-card card-${stack.rarity}`}>
                {stack.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={stack.image_url} alt="" loading="lazy" />
                ) : (
                  <span className="bb-card-initial" aria-hidden="true">
                    {stack.name.slice(0, 1)}
                  </span>
                )}
                {stack.count > 1 ? <span className="deck-badge">×{stack.count}</span> : null}
              </div>

              <div className="inventory-card-body">
                <p className="inventory-card-name">{stack.name}</p>
                <span className={`rarity-chip rarity-${stack.rarity}`}>
                  {RARITY_LABEL[stack.rarity]}
                </span>
                {stack.effect_text ? (
                  <p className="inventory-card-effect">{stack.effect_text}</p>
                ) : null}
              </div>

              {/*
                Use is the only way out of a hand, by design — and it now asks
                first. "Return" was removed earlier: it handed a card back for
                nothing, and a student who tapped it expecting an undo simply
                lost the card.
              */}
              <button disabled={busy} onClick={() => setPending(stack)}>
                Use card
              </button>

              {tradeable ? (
                <fieldset className="trade-picks">
                  <legend>Trade</legend>
                  {stack.item_ids.map((itemId, index) => (
                    <label key={itemId} className="trade-pick">
                      <input
                        type="checkbox"
                        checked={selected.has(itemId)}
                        onChange={() => toggle(itemId)}
                        aria-label={`Select copy ${index + 1} of ${stack.name} for trading`}
                      />
                    </label>
                  ))}
                </fieldset>
              ) : null}
            </li>
          );
        })}
      </ul>

      {tradesEnabled ? (
        <div className={`trade-bar${selectedItems.length > 0 ? ' is-active' : ''}`}>
          <p>
            {selectedItems.length === 0
              ? `Tick ${tradeRatio} cards of one rarity to trade them for a card of the next rarity up.`
              : `${selectedItems.length} of ${tradeRatio} selected. The cards you give up go back into the deck.`}
          </p>
          <div className="actions">
            {selectedItems.length > 0 ? (
              <button className="secondary" disabled={busy} onClick={() => setSelected(new Set())}>
                Clear
              </button>
            ) : null}
            <button disabled={busy || !canTrade} onClick={trade}>
              {selectedItems.length === 0
                ? `Trade ${tradeRatio} up`
                : canTrade && tradeRarity
                  ? `Trade ${tradeRatio} ${RARITY_LABEL[tradeRarity]} → 1 ${RARITY_LABEL[NEXT_RARITY[tradeRarity]!]}`
                  : selectedRarities.size > 1
                    ? 'Pick cards of one rarity'
                    : selectedItems.length > tradeRatio
                      ? `Pick only ${tradeRatio}`
                      : `Pick ${tradeRatio - selectedItems.length} more`}
            </button>
          </div>
        </div>
      ) : null}

      {pending ? (
        <UseCardDialog
          card={pending}
          busy={busy}
          onCancel={() => setPending(null)}
          onConfirm={confirmUse}
        />
      ) : null}
    </div>
  );
}
