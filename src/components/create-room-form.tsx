'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiRequestError } from '@/components/api';

export default function CreateRoomForm() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);

    try {
      await api('/rooms', { method: 'POST', body: JSON.stringify({ name }) });
      setName('');
      router.refresh();
    } catch (caught) {
      setError(caught instanceof ApiRequestError ? caught.message : 'Could not create the room.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="room-card room-card-new" onSubmit={onSubmit}>
      <span className="room-card-name">New room</span>
      {error ? (
        <p className="alert error" role="alert">
          {error}
        </p>
      ) : null}

      <label htmlFor="room-name" className="visually-hidden">
        Room name
      </label>
      <input
        id="room-name"
        required
        placeholder="Room name, e.g. Enterprise 7B"
        value={name}
        onChange={(event) => setName(event.target.value)}
      />

      <button type="submit" disabled={busy || !name.trim()}>
        {busy ? 'Creating…' : 'Create room'}
      </button>
    </form>
  );
}
