import { loadEducatorRoom, requireSignedIn } from '@/server/auth/current';
import { isAdminRole } from '@/lib/ui-prefs';
import { listRoster } from '@/server/services/roster';
import PageHeader from '@/components/page-header';
import RoomManager from '@/components/room-manager';

export const dynamic = 'force-dynamic';

/**
 * The roster: award and correct tokens, reset passwords, remove. Adding
 * students is the administrator's, so lecturers see the roster without it.
 */
export default async function RoomStudentsPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  const [{ room }, session] = await Promise.all([loadEducatorRoom(roomId), requireSignedIn()]);
  const roster = await listRoster(roomId);

  return (
    <>
      <PageHeader
        eyebrow={room.name}
        title="Students"
        description={`${roster.length} student${roster.length === 1 ? '' : 's'} in this room. Tick students to award tokens to several at once.`}
        actions={
          // A plain link, not a fetch: the browser handles the download and the
          // file name from the response headers.
          <a href={`/api/v1/rooms/${roomId}/roster/export`} className="button secondary" download>
            Download CSV
          </a>
        }
      />
      <RoomManager
        roomId={roomId}
        roster={roster}
        canAddStudents={isAdminRole(session.user.role)}
      />
    </>
  );
}
