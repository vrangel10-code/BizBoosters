'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiRequestError } from '@/components/api';

interface RoomRef {
  id: string;
  name: string;
}

interface StudentRow {
  id: string;
  name: string;
  loginId: string | null;
  active: boolean;
  notSignedIn: boolean;
  locked: boolean;
  rooms: RoomRef[];
}

interface Issued {
  display_name: string;
  login_id: string;
  default_password: string;
}

interface Skipped {
  row: number;
  name: string;
  reason: string;
  duplicate?: boolean;
  existing_login_id?: string | null;
}

interface ImportResponse {
  created: Issued[];
  skipped: Skipped[];
}

/** Sentinel for the room filter: students not in any room yet. */
const NO_ROOM = '__none__';

/**
 * Create accounts, then place them in rooms.
 *
 * One box handles one student or a whole class list, because the difference is
 * only the number of lines. A name that matches an existing student is held
 * back rather than created, and listed with the login ID it matched — the
 * usual cause is the same person being added twice, and the fix is to add the
 * existing account to the room. A real namesake is one click: "Create anyway".
 */
export default function StudentAdmin({
  students,
  rooms,
  initialRoomId,
}: {
  students: StudentRow[];
  rooms: RoomRef[];
  initialRoomId: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Create
  const [names, setNames] = useState('');
  const [createRoom, setCreateRoom] = useState(initialRoomId);
  const [issued, setIssued] = useState<Issued[]>([]);
  const [held, setHeld] = useState<Skipped[]>([]);
  const [heldRoom, setHeldRoom] = useState('');
  const [copied, setCopied] = useState(false);

  // Directory
  const [search, setSearch] = useState('');
  const [roomFilter, setRoomFilter] = useState(initialRoomId);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [assignRoom, setAssignRoom] = useState(initialRoomId || (rooms[0]?.id ?? ''));

  const roomName = (id: string) => rooms.find((room) => room.id === id)?.name ?? 'the room';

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

  const submitNames = (csv: string, roomId: string, allowDuplicates: boolean) =>
    run(async () => {
      const result = await api<ImportResponse>('/students/import', {
        method: 'POST',
        body: JSON.stringify({
          csv,
          room_id: roomId || undefined,
          allow_duplicates: allowDuplicates || undefined,
        }),
      });

      setCopied(false);
      // Keep anything already on screen: these passwords cannot be shown again.
      setIssued((previous) => [...previous, ...result.created]);
      setHeld(result.skipped);
      setHeldRoom(roomId);
      if (!allowDuplicates) setNames('');

      const where = roomId ? ` and added to ${roomName(roomId)}` : '';
      if (result.created.length > 0) {
        setMessage(
          `Created ${result.created.length} account${result.created.length === 1 ? '' : 's'}${where}.`,
        );
      }
    });

  const createAnyway = () => {
    const namesakes = held.filter((row) => row.duplicate);
    if (namesakes.length === 0) return;
    const confirmed = window.confirm(
      `Create ${namesakes.length === 1 ? 'a new account' : `${namesakes.length} new accounts`} anyway?\n\n` +
        'Only do this if they are different people who share a name. Otherwise, add the existing ' +
        'account to the room from the list below.',
    );
    if (!confirmed) return;
    return submitNames(namesakes.map((row) => quote(row.name)).join('\n'), heldRoom, true);
  };

  const copyAll = async () => {
    const text = [
      'Name\tLogin ID\tPassword',
      ...issued.map((row) => `${row.display_name}\t${row.login_id}\t${row.default_password}`),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setError('Copying is blocked in this browser. Select the table and copy it instead.');
    }
  };

  const resetPassword = (student: StudentRow) => {
    const confirmed = window.confirm(
      `Reset ${student.name}'s password?\n\nThey will be signed out everywhere and asked to choose a new password next time they sign in.`,
    );
    if (!confirmed) return;
    return run(async () => {
      const result = await api<{
        credentials: { login_id: string; default_password: string };
      }>(`/students/${student.id}/reset-password`, { method: 'POST' });
      setCopied(false);
      setIssued((previous) => [...previous, { display_name: student.name, ...result.credentials }]);
    });
  };

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return students.filter((student) => {
      if (roomFilter === NO_ROOM && student.rooms.length > 0) return false;
      if (roomFilter && roomFilter !== NO_ROOM && !student.rooms.some((r) => r.id === roomFilter)) {
        return false;
      }
      if (!needle) return true;
      return (
        student.name.toLowerCase().includes(needle) ||
        (student.loginId ?? '').toLowerCase().includes(needle)
      );
    });
  }, [students, search, roomFilter]);

  const allVisibleSelected = visible.length > 0 && visible.every((s) => selected.has(s.id));

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  const toggleAllVisible = () => {
    const next = new Set(selected);
    for (const student of visible) {
      if (allVisibleSelected) next.delete(student.id);
      else next.add(student.id);
    }
    setSelected(next);
  };

  const assign = () =>
    run(async () => {
      if (!assignRoom) throw new ApiRequestError('validation_failed', 'Choose a room first.');
      const ids = [...selected];
      const already = students.filter(
        (s) => selected.has(s.id) && s.rooms.some((r) => r.id === assignRoom),
      ).length;
      await api(`/rooms/${assignRoom}/students`, {
        method: 'POST',
        body: JSON.stringify({ student_ids: ids }),
      });
      const added = ids.length - already;
      setMessage(
        `Added ${added} student${added === 1 ? '' : 's'} to ${roomName(assignRoom)}.` +
          (already > 0 ? ` ${already} ${already === 1 ? 'was' : 'were'} already in it.` : ''),
      );
      setSelected(new Set());
    });

  const namesakesHeld = held.filter((row) => row.duplicate);
  const lineCount = names.split('\n').filter((line) => line.trim()).length;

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

      {issued.length > 0 ? (
        <section className="panel credentials">
          <div className="panel-head">
            <h2 className="panel-title">Sign-in details</h2>
            <span className="tag">shown once</span>
          </div>
          <p className="muted">
            Copy or print these now. They cannot be shown again; a lost password needs a reset.
            Students choose their own password the first time they sign in.
          </p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Login ID</th>
                  <th>Password</th>
                </tr>
              </thead>
              <tbody>
                {issued.map((row) => (
                  <tr key={`${row.login_id}-${row.default_password}`}>
                    <td>{row.display_name}</td>
                    <td>
                      <code>{row.login_id}</code>
                    </td>
                    <td>
                      <code>{row.default_password}</code>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="actions">
            <button className="secondary" onClick={copyAll}>
              {copied ? 'Copied' : 'Copy all'}
            </button>
            <button className="secondary" onClick={() => window.print()}>
              Print
            </button>
            <button className="secondary" onClick={() => setIssued([])}>
              I have saved these
            </button>
          </div>
        </section>
      ) : null}

      {held.length > 0 ? (
        <section className="panel">
          <div className="panel-head">
            <h2 className="panel-title">Not created</h2>
            <span className="muted small">
              {held.length} name{held.length === 1 ? '' : 's'}
            </span>
          </div>
          <p className="muted">
            These look like students who already have an account. To put them in a room, tick them
            in the list below and use <strong>Add to room</strong>.
          </p>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Line</th>
                  <th>Name</th>
                  <th>Why</th>
                </tr>
              </thead>
              <tbody>
                {held.map((row) => (
                  <tr key={`${row.row}-${row.name}`}>
                    <td>{row.row}</td>
                    <td className="cell-strong">{row.name}</td>
                    <td>
                      {row.reason}
                      {row.existing_login_id ? (
                        <>
                          {' '}
                          Existing login: <code>{row.existing_login_id}</code>
                        </>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="actions">
            {namesakesHeld.length > 0 ? (
              <button className="secondary" disabled={busy} onClick={createAnyway}>
                They are different people — create anyway
              </button>
            ) : null}
            <button className="secondary" onClick={() => setHeld([])}>
              Dismiss
            </button>
          </div>
        </section>
      ) : null}

      <section className="panel">
        <h2 className="panel-title">Create student accounts</h2>
        <p className="muted">
          Login IDs and passwords are generated for you. Every new student starts with the password{' '}
          <code>Bizboosters123</code> and is asked to change it the first time they sign in.
        </p>
        <label htmlFor="student-names">Names, one per line</label>
        <textarea
          id="student-names"
          rows={6}
          placeholder={'Aisha Tan\nBen Cole\nChi Nwosu'}
          value={names}
          onChange={(event) => setNames(event.target.value)}
        />
        <p className="hint">
          To use your own login IDs, such as student numbers, add a comma and the ID:{' '}
          <code>Aisha Tan,s1234567</code>
        </p>
        <div className="filter-bar">
          <div>
            <label htmlFor="create-room">Also add them to</label>
            <select
              id="create-room"
              value={createRoom}
              onChange={(event) => setCreateRoom(event.target.value)}
            >
              <option value="">No room yet</option>
              {rooms.map((room) => (
                <option key={room.id} value={room.id}>
                  {room.name}
                </option>
              ))}
            </select>
          </div>
          <div className="filter-actions">
            <button
              disabled={busy || lineCount === 0}
              onClick={() => submitNames(names, createRoom, false)}
            >
              {lineCount > 1 ? `Create ${lineCount} accounts` : 'Create account'}
            </button>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2 className="panel-title">All students</h2>
          <span className="muted small">
            {visible.length === students.length
              ? `${students.length} student${students.length === 1 ? '' : 's'}`
              : `${visible.length} of ${students.length}`}
          </span>
        </div>

        {students.length === 0 ? (
          <p className="muted">No student accounts yet. Create some above.</p>
        ) : (
          <>
            <div className="filter-bar">
              <div>
                <label htmlFor="directory-search">Search</label>
                <input
                  id="directory-search"
                  placeholder="Name or login ID"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
              <div>
                <label htmlFor="directory-room">Show</label>
                <select
                  id="directory-room"
                  value={roomFilter}
                  onChange={(event) => setRoomFilter(event.target.value)}
                >
                  <option value="">Everyone</option>
                  <option value={NO_ROOM}>Not in any room</option>
                  {rooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      In {room.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {visible.length === 0 ? (
              <p className="muted">No students match.</p>
            ) : (
              <div className="table-scroll">
                <table className="roster">
                  <thead>
                    <tr>
                      <th className="check-col">
                        <input
                          type="checkbox"
                          aria-label="Select every student shown"
                          checked={allVisibleSelected}
                          onChange={toggleAllVisible}
                        />
                      </th>
                      <th>Student</th>
                      <th>Login ID</th>
                      <th>Rooms</th>
                      <th>
                        <span className="visually-hidden">Actions</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((student) => (
                      <tr
                        key={student.id}
                        className={selected.has(student.id) ? 'is-selected' : undefined}
                      >
                        <td className="check-col">
                          <input
                            type="checkbox"
                            aria-label={`Select ${student.name}`}
                            checked={selected.has(student.id)}
                            onChange={() => toggle(student.id)}
                          />
                        </td>
                        <td>
                          <span className="cell-strong">{student.name}</span>
                          {!student.active ? <span className="tag danger">deactivated</span> : null}
                          {student.active && student.notSignedIn ? (
                            <span className="tag">not signed in yet</span>
                          ) : null}
                          {student.locked ? <span className="tag danger">locked</span> : null}
                        </td>
                        <td>
                          <code>{student.loginId}</code>
                        </td>
                        <td>
                          {student.rooms.length === 0 ? (
                            <span className="muted small">None</span>
                          ) : (
                            <span className="room-chips">
                              {student.rooms.map((room) => (
                                <span key={room.id} className="room-chip">
                                  {room.name}
                                </span>
                              ))}
                            </span>
                          )}
                        </td>
                        <td className="row-actions">
                          <button
                            className="link"
                            disabled={busy}
                            onClick={() => resetPassword(student)}
                          >
                            Reset password
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="award-bar">
              <div className="award-note">
                <label htmlFor="assign-room">Add the ticked students to</label>
                <select
                  id="assign-room"
                  value={assignRoom}
                  onChange={(event) => setAssignRoom(event.target.value)}
                >
                  {rooms.length === 0 ? <option value="">No rooms yet</option> : null}
                  {rooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.name}
                    </option>
                  ))}
                </select>
              </div>
              <button disabled={busy || selected.size === 0 || !assignRoom} onClick={assign}>
                {selected.size === 0 ? 'Add to room' : `Add ${selected.size} to room`}
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

/** Re-sends a name as one CSV cell, so "Tan, Aisha" stays one name. */
function quote(name: string): string {
  return /[",]/.test(name) ? `"${name.replace(/"/g, '""')}"` : name;
}
