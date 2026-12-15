'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/components/api';
import { useLiveUpdates } from '@/components/live-updates';
import { BellIcon } from '@/components/icons';

interface NotificationRow {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

const str = (value: unknown): string | null => (typeof value === 'string' ? value : null);

function describe(row: NotificationRow): string {
  const student = str(row.payload.student_name) ?? 'A student';
  const cardName = str(row.payload.card_name) ?? 'a card';

  switch (row.type) {
    case 'card.used':
      return `${student} used ${cardName}`;
    case 'card.drawn':
      return `${student} drew ${cardName}`;
    case 'card.traded':
      return `${student} traded up to ${cardName}`;
    case 'card.returned':
      return `${student} returned ${cardName} to the deck`;
    case 'pool.low':
      return `The deck is running low (${String(row.payload.in_deck ?? '?')} left)`;
    case 'pool.empty':
      return `The deck is empty — ${String(row.payload.held ?? '?')} cards are held by students`;
    default:
      return row.type;
  }
}

/**
 * The educator's notifications, living in the sidebar.
 *
 * **Why the page only refreshes on news.** This used to call `router.refresh()`
 * on every poll. With live updates off, a poll is every 30 seconds, and a
 * refresh re-renders the whole page on the server — eight-plus queries on a
 * room page, per open tab, whether or not anything had happened. On a host that
 * bills function time that is a steady drain for no information. Now the page
 * is refreshed only when a notification arrives that was not there before.
 */
export default function NotificationBell({
  initialUnread,
  collapsed,
}: {
  initialUnread: number;
  collapsed: boolean;
}) {
  const router = useRouter();
  const [unread, setUnread] = useState(initialUnread);
  const [rows, setRows] = useState<NotificationRow[]>([]);
  const [open, setOpen] = useState(false);
  const newestSeen = useRef<string | null | undefined>(undefined);
  const wrap = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    const result = await api<{ data: NotificationRow[]; unread: number }>('/notifications?limit=25');
    setRows(result.data);
    setUnread(result.unread);

    const newest = result.data[0]?.id ?? null;
    // `undefined` means this is the first look — a baseline, not news.
    const isNews = newestSeen.current !== undefined && newest !== newestSeen.current;
    newestSeen.current = newest;
    if (isNews) router.refresh();
  }, [router]);

  useLiveUpdates({ onNotification: refresh });

  // Close on Escape or on a click anywhere outside the panel.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onClick = (event: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  // Fetched from the click rather than from an effect on `open`: an effect here
  // would setState during the same commit that opened the panel.
  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) void refresh();
  };

  const markAllRead = async () => {
    await api('/notifications/read', { method: 'POST', body: JSON.stringify({ all: true }) });
    await refresh();
  };

  const label = `Notifications${unread > 0 ? `, ${unread} unread` : ''}`;

  return (
    <div className="bell-wrap" ref={wrap}>
      <button
        type="button"
        className="nav-link"
        aria-label={label}
        aria-expanded={open}
        title={collapsed ? label : undefined}
        onClick={toggle}
      >
        <span className="bell-icon">
          <BellIcon />
          {unread > 0 ? (
            <span className="bell-badge" aria-hidden="true">
              {unread > 99 ? '99+' : unread}
            </span>
          ) : null}
        </span>
        <span className="nav-label" aria-hidden="true">
          Notifications
        </span>
      </button>

      {open ? (
        <div className="bell-panel" role="dialog" aria-label="Notifications">
          <div className="bell-head">
            <strong>Notifications</strong>
            {unread > 0 ? (
              <button type="button" className="link" onClick={markAllRead}>
                Mark all read
              </button>
            ) : null}
          </div>
          {rows.length === 0 ? (
            <p className="muted">Nothing yet.</p>
          ) : (
            <ul className="bell-list">
              {rows.map((row) => (
                <li key={row.id} className={row.read_at ? '' : 'unread'}>
                  <span>{describe(row)}</span>
                  <time dateTime={row.created_at}>
                    {new Date(row.created_at).toLocaleTimeString(undefined, {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
