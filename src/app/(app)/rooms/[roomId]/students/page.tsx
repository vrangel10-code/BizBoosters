import { loadEducatorRoom } from '@/server/auth/current';
import { listRoster } from '@/server/services/roster';
import PageHeader from '@/components/page-header';
import RoomManager from '@/components/room-manager';

export const dynamic = 'force-dynamic';

/** The roster: award and correct tokens, add students, reset and remove. */
export default async function RoomStudentsPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  const { room } = await loadEducatorRoom(roomId);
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
      <RoomManager roomId={roomId} roster={roster} />
    </>
  );
}
