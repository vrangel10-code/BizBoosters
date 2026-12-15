import { prisma } from '../db';
import { REMOVAL_NOTE } from './roster';

export interface LeaderboardEntry {
  rank: number;
  enrollmentId: string;
  name: string;
  earned: number;
}

export interface Leaderboard {
  /** The top places. Ties at the cut-off are all shown, up to `TIE_CAP` rows. */
  top: LeaderboardEntry[];
  /** The viewing student's own place, when they are not already in `top`. */
  viewer: LeaderboardEntry | null;
  /** How many students have earned anything at all. */
  ranked: number;
}

const TOP_PLACES = 5;
const TIE_CAP = 10;

/**
 * Who has earned the most tokens in a room.
 *
 * "Earned" is what lecturers have given: awards, plus corrections in either
 * direction. Spending on draws does not lower it — a student who opens lootboxes
 * should not drop down the table for using what they won — and an undone award
 * cancels itself, because the undo is written with the original's reason and
 * the opposite sign. The row that clears a removed student's balance is
 * housekeeping and left out, and removed students are not listed at all.
 *
 * Standard competition ranking (1, 2, 2, 4): two students on the same total
 * share a place, and the next place is skipped.
 */
export async function roomLeaderboard(
  roomId: string,
  options: { viewerEnrollmentId?: string } = {},
): Promise<Leaderboard> {
  const rows = await prisma.$queryRaw<
    { enrollment_id: string; name: string; earned: number; rank: number }[]
  >`
    WITH earned AS (
      SELECT e.id AS enrollment_id,
             u.display_name AS name,
             COALESCE(SUM(t.delta), 0)::int AS earned
        FROM enrollments e
        JOIN users u ON u.id = e.student_id
        LEFT JOIN token_transactions t
          ON t.enrollment_id = e.id
         AND t.reason IN ('educator_award', 'educator_adjustment')
         AND (t.note IS DISTINCT FROM ${REMOVAL_NOTE} OR t.reason <> 'educator_adjustment' OR t.delta > 0)
       WHERE e.room_id = ${roomId}::uuid
         AND e.status = 'active'
       GROUP BY e.id, u.display_name
    )
    SELECT enrollment_id, name, earned,
           RANK() OVER (ORDER BY earned DESC)::int AS rank
      FROM earned
     WHERE earned > 0
     ORDER BY earned DESC, name ASC
  `;

  const entries: LeaderboardEntry[] = rows.map((row) => ({
    rank: row.rank,
    enrollmentId: row.enrollment_id,
    name: row.name,
    earned: row.earned,
  }));

  const top = entries.filter((entry) => entry.rank <= TOP_PLACES).slice(0, TIE_CAP);
  const viewerId = options.viewerEnrollmentId;
  const viewer =
    viewerId && !top.some((entry) => entry.enrollmentId === viewerId)
      ? (entries.find((entry) => entry.enrollmentId === viewerId) ?? null)
      : null;

  return { top, viewer, ranked: entries.length };
}
