'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiRequestError } from '@/components/api';

interface StaffRow {
  id: string;
  name: string;
  email: string | null;
  isAdmin: boolean;
  active: boolean;
  lastLoginAt: string | null;
}

interface InvitationRow {
  id: string;
  email: string;
  expired: boolean;
  expiresAt: string;
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { dateStyle: 'medium' });

/**
 * Invite, re-invite, cancel and deactivate.
 *
 * An invitation is a single-use link that expires in a week. The lecturer opens
 * it, chooses their own name and password, and is signed in — so their password
 * is never known to anyone else, which is the advantage over creating the
 * account here with a temporary one. Until email is set up, the link is shown
 * on this page once and the administrator passes it on.
 */
export default function LecturerAdmin({
  currentUserId,
  staff,
  invitations,
}: {
  currentUserId: string;
  staff: StaffRow[];
  invitations: InvitationRow[];
}) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  /** The most recent link, for the administrator to copy and send. */
  const [issued, setIssued] = useState<{ email: string; url: string } | null>(null);
  const [copied, setCopied] = useState(false);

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

  const showLink = (to: string, url: string | undefined) => {
    setCopied(false);
    if (url) setIssued({ email: to, url });
    else setMessage(`An invitation has been emailed to ${to}.`);
  };

  const invite = (event: React.FormEvent) => {
    event.preventDefault();
    const to = email.trim();
    return run(async () => {
      const result = await api<{ invite_url?: string }>('/admin/invitations', {
        method: 'POST',
        body: JSON.stringify({ email: to, role: 'educator' }),
      });
      showLink(to, result.invite_url);
      setEmail('');
    });
  };

  const resend = (row: InvitationRow) =>
    run(async () => {
      const result = await api<{ invite_url?: string }>(`/admin/invitations/${row.id}/resend`, {
        method: 'POST',
      });
      showLink(row.email, result.invite_url);
    });

  const cancel = (row: InvitationRow) => {
    if (!window.confirm(`Cancel the invitation to ${row.email}? The link will stop working.`)) return;
    return run(async () => {
      await api(`/admin/invitations/${row.id}`, { method: 'DELETE' });
      if (issued?.email === row.email) setIssued(null);
      setMessage(`The invitation to ${row.email} was cancelled.`);
    });
  };

  const deactivate = (row: StaffRow) => {
    if (
      !window.confirm(
        `Deactivate ${row.name}?\n\nThey are signed out everywhere and can no longer sign in. ` +
          `Their rooms, students and history stay as they are.`,
      )
    ) {
      return;
    }
    return run(async () => {
      await api(`/admin/educators/${row.id}/deactivate`, { method: 'POST' });
      setMessage(`${row.name} has been deactivated.`);
    });
  };

  const copy = async () => {
    if (!issued) return;
    try {
      await navigator.clipboard.writeText(issued.url);
      setCopied(true);
    } catch {
      // Clipboard access can be refused; the link is selectable in the box.
      setError('Could not copy automatically — select the link and copy it.');
    }
  };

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

      <section className="panel">
        <h2 className="panel-title">Invite a lecturer</h2>
        <form onSubmit={invite}>
          <label htmlFor="invite-email">Their email address</label>
          <div className="inline-form">
            <input
              id="invite-email"
              type="email"
              required
              autoComplete="off"
              placeholder="lecturer@sunway.edu.my"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            <button type="submit" disabled={busy || !email.trim()}>
              Create invite link
            </button>
          </div>
        </form>

        {issued ? (
          <div className="invite-link" role="status">
            <p>
              <strong>Send this link to {issued.email}.</strong> It works once and expires in 7
              days. They choose their own name and password when they open it, and sign in with
              this email from then on.
            </p>
            <div className="inline-form">
              <input
                aria-label={`Invite link for ${issued.email}`}
                readOnly
                value={issued.url}
                onFocus={(event) => event.currentTarget.select()}
              />
              <button type="button" className="secondary" onClick={copy}>
                {copied ? 'Copied' : 'Copy link'}
              </button>
            </div>
            <p className="muted small">
              It will not be shown again. If it is lost, use “New link” below — the old one stops
              working.
            </p>
          </div>
        ) : null}
      </section>

      <section className="panel">
        <h2 className="panel-title">Waiting to join</h2>
        {invitations.length === 0 ? (
          <p className="muted">No invitations are outstanding.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Email</th>
                <th>Link</th>
                <th>
                  <span className="visually-hidden">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {invitations.map((row) => (
                <tr key={row.id}>
                  <td className="cell-strong">{row.email}</td>
                  <td className="muted">
                    {row.expired ? (
                      <span className="tag danger">expired</span>
                    ) : (
                      `expires ${formatDate(row.expiresAt)}`
                    )}
                  </td>
                  <td className="row-actions">
                    <button className="link" disabled={busy} onClick={() => resend(row)}>
                      New link
                    </button>
                    <button className="link danger" disabled={busy} onClick={() => cancel(row)}>
                      Cancel
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="panel">
        <h2 className="panel-title">Staff</h2>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Last signed in</th>
              <th>
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {staff.map((row) => (
              <tr key={row.id} className={row.active ? undefined : 'done'}>
                <td>
                  <span className="cell-strong">{row.name}</span>
                  <span className="tag">{row.isAdmin ? 'Administrator' : 'Lecturer'}</span>
                  {row.active ? null : <span className="tag danger">deactivated</span>}
                </td>
                <td className="muted">{row.email}</td>
                <td className="muted nowrap">
                  {row.lastLoginAt ? formatDate(row.lastLoginAt) : 'Never'}
                </td>
                <td className="row-actions">
                  {row.active && row.id !== currentUserId && !row.isAdmin ? (
                    <button className="link danger" disabled={busy} onClick={() => deactivate(row)}>
                      Deactivate
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
