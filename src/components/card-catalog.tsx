'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiRequestError } from '@/components/api';

interface CatalogCard {
  id: string;
  name: string;
  rarity: string;
  effect_text: string | null;
  image_url: string | null;
  rooms_using: number;
  held: number;
  has_history: boolean;
}

const RARITIES = [
  { code: 'C', label: 'Common' },
  { code: 'U', label: 'Uncommon' },
  { code: 'R', label: 'Rare' },
  { code: 'L', label: 'Legendary' },
];
const RARITY_LABEL = Object.fromEntries(RARITIES.map((r) => [r.code, r.label]));

/** Multipart upload; the browser sets the boundary, so no content-type here. */
async function uploadArt(cardId: string, file: File): Promise<void> {
  const form = new FormData();
  form.append('file', file);
  const response = await fetch(`/api/v1/cards/${cardId}/image`, { method: 'POST', body: form });
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new ApiRequestError('upload_failed', body?.error?.message ?? 'The art could not be uploaded.');
  }
}

/** Reads a chosen file into a data URL so it can be previewed before saving. */
function readPreview(file: File, onLoad: (url: string) => void) {
  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result === 'string') onLoad(reader.result);
  };
  reader.readAsDataURL(file);
}

function CardFace({
  name,
  rarity,
  imageUrl,
}: {
  name: string;
  rarity: string;
  imageUrl: string | null;
}) {
  return (
    <div className={`bb-card card-${rarity}`}>
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="" loading="lazy" />
      ) : (
        <span className="bb-card-initial" aria-hidden="true">
          {name.slice(0, 1) || '?'}
        </span>
      )}
    </div>
  );
}

export default function CardCatalog({ cards }: { cards: CatalogCard[] }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [rarity, setRarity] = useState('C');
  const [effect, setEffect] = useState('');
  const [newArt, setNewArt] = useState<File | null>(null);
  const [newArtPreview, setNewArtPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<CatalogCard | null>(null);
  const addArtInput = useRef<HTMLInputElement>(null);

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await api<{ card: { id: string; name: string } }>('/cards', {
        method: 'POST',
        body: JSON.stringify({ name, rarity, effect_text: effect.trim() || undefined }),
      });
      // The card exists even if the art fails; say so rather than losing it.
      if (newArt) {
        try {
          await uploadArt(result.card.id, newArt);
        } catch (caught) {
          setError(
            `${result.card.name} was added, but its art was not: ${
              caught instanceof ApiRequestError ? caught.message : 'upload failed'
            }. Use Edit to try again.`,
          );
        }
      }
      setMessage(`${result.card.name} was added to the catalog.`);
      setName('');
      setEffect('');
      setNewArt(null);
      setNewArtPreview(null);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : 'Could not add the card.');
    } finally {
      setBusy(false);
    }
  };

  const grouped = RARITIES.map((tier) => ({
    ...tier,
    cards: cards.filter((card) => card.rarity === tier.code),
  })).filter((group) => group.cards.length > 0);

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

      <form className="panel" onSubmit={create}>
        <h2 className="panel-title">Add a card</h2>
        <div className="card-form">
          <div className="card-form-art">
            <CardFace name={name || '?'} rarity={rarity} imageUrl={newArtPreview} />
            <button
              type="button"
              className="secondary"
              onClick={() => addArtInput.current?.click()}
            >
              {newArt ? 'Change art' : 'Add art'}
            </button>
            <input
              ref={addArtInput}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (!file) return;
                setNewArt(file);
                readPreview(file, setNewArtPreview);
              }}
            />
          </div>
          <div className="card-form-fields">
            <label htmlFor="card-name">Power-up name</label>
            <input
              id="card-name"
              required
              placeholder="Cashflow Boost"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <p className="hint">
              What appears in the activity log and in student inventories — the name on the card.
            </p>

            <label htmlFor="card-rarity">Rarity</label>
            <select
              id="card-rarity"
              value={rarity}
              onChange={(event) => setRarity(event.target.value)}
            >
              {RARITIES.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label}
                </option>
              ))}
            </select>

            <label htmlFor="card-effect">What it does (optional)</label>
            <textarea
              id="card-effect"
              rows={2}
              placeholder="Skip one homework"
              value={effect}
              onChange={(event) => setEffect(event.target.value)}
            />

            <div className="actions">
              <button type="submit" disabled={busy || !name.trim()}>
                {busy ? 'Adding…' : 'Add card'}
              </button>
            </div>
          </div>
        </div>
      </form>

      <section className="panel">
        <h2 className="panel-title">
          Cards <span className="muted">({cards.length})</span>
        </h2>
        {cards.length === 0 ? (
          <p className="muted">No cards yet.</p>
        ) : (
          grouped.map((group) => (
            <section key={group.code} className="deck-group">
              <h3 className={`deck-group-head rarity-${group.code}`}>
                {group.label}
                <span className="deck-group-count">
                  {group.cards.length} card{group.cards.length === 1 ? '' : 's'}
                </span>
              </h3>
              <ul className="catalog-grid">
                {group.cards.map((card) => (
                  <li key={card.id} className="catalog-card">
                    <CardFace name={card.name} rarity={card.rarity} imageUrl={card.image_url} />
                    <p className="inventory-card-name">{card.name}</p>
                    {card.effect_text ? (
                      <p className="inventory-card-effect">{card.effect_text}</p>
                    ) : null}
                    <p className="deck-card-meta">
                      {card.rooms_using > 0
                        ? `In ${card.rooms_using} deck${card.rooms_using === 1 ? '' : 's'}`
                        : 'Not in a deck'}
                      {card.held > 0 ? ` · ${card.held} held` : ''}
                    </p>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        setError(null);
                        setMessage(null);
                        setEditing(card);
                      }}
                    >
                      Edit
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </section>

      {editing ? (
        <EditCardDialog
          card={editing}
          onClose={() => setEditing(null)}
          onDone={(text) => {
            setEditing(null);
            setMessage(text);
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * Everything about one card, in one place: art, name, rarity, what it does, and
 * deleting it.
 *
 * Built on the native <dialog> like the use-card confirmation, and mounted only
 * while open, so each opening starts from the card's current values.
 *
 * Changing the rarity of a card that is already in a deck asks for a tick
 * first, because it changes the odds in every one of those rooms. Deleting
 * explains, before it happens, whether the card will be removed outright or
 * retired — that depends on whether anyone has ever drawn it.
 */
function EditCardDialog({
  card,
  onClose,
  onDone,
}: {
  card: CatalogCard;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const artInput = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(card.name);
  const [rarity, setRarity] = useState(card.rarity);
  const [effect, setEffect] = useState(card.effect_text ?? '');
  const [art, setArt] = useState<File | null>(null);
  const [artPreview, setArtPreview] = useState<string | null>(null);
  const [rarityConfirmed, setRarityConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  const rarityChanged = rarity !== card.rarity;
  const needsRarityConfirm = rarityChanged && card.rooms_using > 0;
  const changed =
    name.trim() !== card.name || rarityChanged || effect.trim() !== (card.effect_text ?? '') || art;

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const patch: Record<string, unknown> = {};
      if (name.trim() !== card.name) patch.name = name.trim();
      if (rarityChanged) {
        patch.rarity = rarity;
        if (needsRarityConfirm) patch.confirm_rarity_change = true;
      }
      if (effect.trim() !== (card.effect_text ?? '')) patch.effect_text = effect.trim() || null;

      if (Object.keys(patch).length > 0) {
        await api(`/cards/${card.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      }
      if (art) await uploadArt(card.id, art);
      onDone(`${name.trim()} was updated.`);
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : 'Could not save the card.');
      setBusy(false);
    }
  };

  const remove = async () => {
    const decks = `${card.rooms_using} deck${card.rooms_using === 1 ? '' : 's'}`;
    const warning = card.has_history
      ? `"${card.name}" has been drawn before, so erasing it would break students' history.\n\n` +
        `It will be retired instead: removed from the catalog` +
        (card.rooms_using > 0 ? ` and from ${decks}` : '') +
        `, so nobody can draw it again.` +
        (card.held > 0
          ? ` Students keep the ${card.held} cop${card.held === 1 ? 'y' : 'ies'} they already hold until they use them.`
          : '')
      : `Delete "${card.name}"?\n\nIt will be removed from the catalog` +
        (card.rooms_using > 0 ? ` and from ${decks}` : '') +
        `. This cannot be undone.`;
    if (!window.confirm(warning)) return;

    setBusy(true);
    setError(null);
    try {
      const result = await api<{ outcome: 'deleted' | 'retired' }>(`/cards/${card.id}`, {
        method: 'DELETE',
      });
      onDone(
        result.outcome === 'deleted'
          ? `${card.name} was deleted.`
          : `${card.name} was retired. It can no longer be drawn.`,
      );
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : 'Could not delete the card.');
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      className="modal modal-wide"
      aria-labelledby="edit-card-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal-body">
        <div className="card-form-art">
          <CardFace name={name || card.name} rarity={rarity} imageUrl={artPreview ?? card.image_url} />
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => artInput.current?.click()}
          >
            {art || card.image_url ? 'Replace art' : 'Add art'}
          </button>
          <input
            ref={artInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              setArt(file);
              readPreview(file, setArtPreview);
            }}
          />
        </div>

        <div className="modal-text">
          <h2 id="edit-card-title">Edit card</h2>
          {error ? (
            <p className="alert error" role="alert">
              {error}
            </p>
          ) : null}

          <label htmlFor="edit-card-name">Power-up name</label>
          <input
            id="edit-card-name"
            value={name}
            disabled={busy}
            onChange={(event) => setName(event.target.value)}
          />

          <label htmlFor="edit-card-rarity">Rarity</label>
          <select
            id="edit-card-rarity"
            value={rarity}
            disabled={busy}
            onChange={(event) => {
              setRarity(event.target.value);
              setRarityConfirmed(false);
            }}
          >
            {RARITIES.map((option) => (
              <option key={option.code} value={option.code}>
                {option.label}
              </option>
            ))}
          </select>
          {needsRarityConfirm ? (
            <div className="alert warn">
              <p style={{ margin: '0 0 0.5rem' }}>
                This card is in {card.rooms_using} deck{card.rooms_using === 1 ? '' : 's'}. Making
                it {RARITY_LABEL[rarity]} changes the drop rates there straight away
                {card.held > 0
                  ? `, and the ${card.held} cop${card.held === 1 ? 'y' : 'ies'} students hold will trade as ${RARITY_LABEL[rarity]}`
                  : ''}
                .
              </p>
              <label className="checkbox" style={{ margin: 0 }}>
                <input
                  type="checkbox"
                  checked={rarityConfirmed}
                  onChange={(event) => setRarityConfirmed(event.target.checked)}
                />
                I understand
              </label>
            </div>
          ) : null}

          <label htmlFor="edit-card-effect">What it does</label>
          <textarea
            id="edit-card-effect"
            rows={3}
            value={effect}
            disabled={busy}
            placeholder="Skip one homework"
            onChange={(event) => setEffect(event.target.value)}
          />

          <div className="modal-danger">
            <div>
              <strong>Delete this card</strong>
              <p className="muted small">
                {card.has_history
                  ? 'It has been drawn before, so it will be retired rather than erased.'
                  : 'Nobody has drawn it yet, so it will be removed completely.'}
              </p>
            </div>
            <button type="button" className="danger" disabled={busy} onClick={remove}>
              Delete
            </button>
          </div>
        </div>
      </div>

      <div className="modal-actions">
        <button type="button" className="secondary" disabled={busy} onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          disabled={busy || !changed || !name.trim() || (needsRarityConfirm && !rarityConfirmed)}
          onClick={save}
        >
          {busy ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </dialog>
  );
}
