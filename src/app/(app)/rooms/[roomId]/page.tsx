import Link from 'next/link';
import { prisma } from '@/server/db';
import { loadEducatorRoom } from '@/server/auth/current';
import { listActivity } from '@/server/services/activity';
import { heldByStudent, listRecentUses } from '@/server/services/card-actions';
import { getDeckOdds } from '@/server/services/decks';
import { roomLeaderboard } from '@/server/services/leaderboard';
import PageHeader from '@/components/page-header';
import ActivityFeed from '@/components/activity-feed';
import LeaderboardPanel from '@/components/leaderboard';
import RecentUses from '@/components/recent-uses';

export const dynamic = 'force-dynamic';

/**
 * A room at a glance.
 *
 * This page used to be everything: roster, awards, add-students, who-holds-what,
 * settings and the log, stacked into one long scroll. It is now the summary —
 * the numbers, the perks still owed, and what happened recently — and each of
 * the rest has its own page in the sidebar.
 */
export default async function RoomOverviewPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  const { room } = await loadEducatorRoom(roomId);

  const [studentCount, odds, uses, activity, board] = await Promise.all([
    prisma.enrollment.count({ where: { roomId, status: 'active' } }),
    getDeckOdds(room),
    listRecentUses(roomId, { limit: 25 }),
    listActivity({ roomId, limit: 12 }),
    roomLeaderboard(roomId),
  ]);

  const outstanding = uses.filter((use) => !use.acknowledged).length;
  // Only worth naming names when the deck is actually empty.
  const topHolders = odds.is_empty && odds.total > 0 ? (await heldByStudent(roomId)).slice(0, 3) : [];

  return (
    <>
      <PageHeader
        eyebrow={room.status === 'archived' ? `${room.name} · archived` : 'Room overview'}
        title={room.name}
        description={`${room.drawCostTokens} tokens per draw · trade ${room.tradeRatio} for 1`}
        actions={
          <Link href={`/rooms/${roomId}/students`} className="button">
            Award tokens
          </Link>
        }
      />

      <div className="stack">
        <div className="stats">
          <Link href={`/rooms/${roomId}/students`} className="stat">
            <span className="stat-value">{studentCount}</span>
            <span className="stat-label">Students</span>
          </Link>
          <Link href={`/rooms/${roomId}/deck`} className="stat">
            <span className="stat-value">{odds.in_deck}</span>
            <span className="stat-label">Cards in the deck</span>
          </Link>
          <Link href={`/rooms/${roomId}/holdings`} className="stat">
            <span className="stat-value">{odds.held}</span>
            <span className="stat-label">Held by students</span>
          </Link>
          <div className={`stat${outstanding > 0 ? ' stat-attention' : ''}`}>
            <span className="stat-value">{outstanding}</span>
            <span className="stat-label">Perks to honour</span>
          </div>
        </div>

        {odds.is_empty && odds.total > 0 ? (
          <p className="alert error" role="alert">
            The deck is empty — every copy is in a student&apos;s hand. It refills as cards get
            used.
            {topHolders.length > 0
              ? ` Holding most: ${topHolders.map((row) => `${row.student_name} (${row.held})`).join(', ')}.`
              : ''}
          </p>
        ) : odds.is_low ? (
          <p className="alert warn" role="status">
            The deck is running low: {odds.in_deck} card{odds.in_deck === 1 ? '' : 's'} left.{' '}
            <Link href={`/rooms/${roomId}/deck`}>Add copies</Link>
          </p>
        ) : null}

        <div className="split">
          <LeaderboardPanel board={board} />
          <RecentUses roomId={roomId} uses={uses} />
        </div>

        <ActivityFeed
          moreHref={`/rooms/${roomId}/activity`}
          rows={activity.rows.map((row) => ({
            id: row.id,
            type: row.type,
            createdAt: row.createdAt.toISOString(),
            actorName: row.actorName,
            subjectName: row.subjectName,
            payload: row.payload as Record<string, unknown>,
          }))}
        />
      </div>
    </>
  );
}
