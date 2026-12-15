import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireSignedIn, studentRooms } from '@/server/auth/current';
import PageHeader from '@/components/page-header';

export const dynamic = 'force-dynamic';

export default async function StudentHomePage() {
  const session = await requireSignedIn();
  if (session.user.role !== 'student') redirect('/dashboard');

  const rooms = await studentRooms();
  const firstName = session.user.displayName.split(' ')[0];

  return (
    <>
      <PageHeader
        eyebrow="Welcome back"
        title={`Hi, ${firstName}`}
        description={
          rooms.length === 0
            ? 'Your teacher has not added you to a room yet.'
            : 'Pick a room to see your tokens, open a lootbox, or use your cards.'
        }
      />

      {rooms.length === 0 ? (
        <section className="panel empty-state">
          <p>
            Once your teacher adds you to a room, your tokens and cards will show up here. Your
            login ID is <code>{session.user.loginId}</code>.
          </p>
        </section>
      ) : (
        <div className="card-grid">
          {rooms.map((room) => (
            <Link key={room.room_id} href={`/rooms/${room.room_id}/history`} className="room-card">
              <span className="room-card-name">{room.name}</span>
              <span className="balance balance-md">{room.token_balance}</span>
              <span className="room-card-meta">
                tokens ·{' '}
                {room.draws_affordable > 0
                  ? `enough for ${room.draws_affordable} draw${room.draws_affordable === 1 ? '' : 's'}`
                  : `${room.draw_cost_tokens - room.token_balance} more for a draw`}
              </span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
