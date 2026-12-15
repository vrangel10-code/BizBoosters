import Link from 'next/link';
import { redirect } from 'next/navigation';
import { educatorRooms, requireSignedIn } from '@/server/auth/current';
import CreateRoomForm from '@/components/create-room-form';
import { isAdminRole } from '@/lib/ui-prefs';
import PageHeader from '@/components/page-header';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const session = await requireSignedIn();
  if (session.user.role === 'student') redirect('/home');

  const rooms = await educatorRooms();
  const firstName = session.user.displayName.split(' ')[0];

  return (
    <>
      <PageHeader
        eyebrow={`Hello, ${firstName}`}
        title={isAdminRole(session.user.role) ? 'All rooms' : 'Your rooms'}
        description={
          rooms.length === 0
            ? 'Create your first room, then add students and build its deck.'
            : 'Open a room to award tokens, manage its deck, or see what has been happening.'
        }
      />

      <div className="card-grid">
        {rooms.map((room) => (
          <Link key={room.id} href={`/rooms/${room.id}`} className="room-card">
            <span className="room-card-head">
              <span className="room-avatar room-avatar-lg" aria-hidden="true">
                {room.name.trim().charAt(0).toUpperCase() || '?'}
              </span>
              {room.status === 'archived' ? <span className="tag">archived</span> : null}
            </span>
            <span className="room-card-name">{room.name}</span>
            <span className="room-card-meta">
              {room.student_count} student{room.student_count === 1 ? '' : 's'} ·{' '}
              {room.draw_cost_tokens} tokens per draw
            </span>
          </Link>
        ))}
        <CreateRoomForm />
      </div>
    </>
  );
}
