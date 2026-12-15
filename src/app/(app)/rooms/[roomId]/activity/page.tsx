import { loadEducatorRoom } from '@/server/auth/current';
import { listActivity } from '@/server/services/activity';
import { listRoster } from '@/server/services/roster';
import PageHeader from '@/components/page-header';
import ActivityLog from '@/components/activity-log';

export const dynamic = 'force-dynamic';

interface SearchParams {
  enrollment_id?: string;
  type?: string;
  from?: string;
  to?: string;
}

export default async function ActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ roomId: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { roomId } = await params;
  const filters = await searchParams;
  const { room } = await loadEducatorRoom(roomId);

  const [{ rows }, roster] = await Promise.all([
    listActivity({
      roomId,
      ...(filters.enrollment_id ? { subjectEnrollmentId: filters.enrollment_id } : {}),
      ...(filters.type ? { type: filters.type } : {}),
      ...(filters.from ? { from: new Date(filters.from) } : {}),
      ...(filters.to ? { to: new Date(`${filters.to}T23:59:59.999Z`) } : {}),
      limit: 200,
    }),
    listRoster(roomId),
  ]);

  return (
    <>
      <PageHeader
        eyebrow={room.name}
        title="Activity log"
        description="Everything that has happened in this room. Filter by student, kind or date."
      />
      <ActivityLog
        roomId={roomId}
        rows={rows.map((row) => ({
          id: row.id,
          type: row.type,
          createdAt: row.createdAt.toISOString(),
          actorName: row.actorName,
          subjectName: row.subjectName,
          payload: row.payload as Record<string, unknown>,
        }))}
        roster={roster.map((row) => ({
          enrollment_id: row.enrollment_id,
          display_name: row.display_name,
        }))}
        filters={filters}
      />
    </>
  );
}
