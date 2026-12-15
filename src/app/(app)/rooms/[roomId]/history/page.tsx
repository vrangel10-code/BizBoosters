import LeaderboardPanel from '@/components/leaderboard';
import LootboxLink from '@/components/lootbox-link';
import PageHeader from '@/components/page-header';
import { describeActivity, describeTokenReason, sentenceCase } from '@/lib/activity-text';
import { loadStudentRoom } from '@/server/auth/current';
import { listActivity } from '@/server/services/activity';
import { roomLeaderboard } from '@/server/services/leaderboard';
import { listTokenTransactions } from '@/server/services/tokens';

export const dynamic = 'force-dynamic';

/** A student's home inside one room: their balance, the lootbox, their history. */
export default async function StudentRoomPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  const { room, enrollment } = await loadStudentRoom(roomId);

  // Filtered to this student's own enrolment on the server. There is no query
  // parameter through which another student's history could be requested.
  const [activity, ledger, board] = await Promise.all([
    listActivity({
      roomId,
      subjectEnrollmentId: enrollment.id,
      includeRoomWide: true,
      limit: 30,
    }),
    listTokenTransactions(enrollment.id, 30),
    roomLeaderboard(roomId, { viewerEnrollmentId: enrollment.id }),
  ]);

  const affordable = Math.floor(enrollment.tokenBalance / room.drawCostTokens);
  const shortfall = room.drawCostTokens - enrollment.tokenBalance;

  return (
    <>
      <PageHeader eyebrow="Room overview" title={room.name} />

      <div className="stack">
        <section className="hero-card">
          <div className="hero-balance">
            <span className="balance">{enrollment.tokenBalance}</span>
            <span className="hero-balance-label">
              tokens
              <span className="muted">
                {affordable > 0
                  ? ` · enough for ${affordable} draw${affordable === 1 ? '' : 's'}`
                  : ` · ${shortfall} more for your first draw`}
              </span>
            </span>
          </div>
          <LootboxLink href={`/rooms/${roomId}/draw`} affordable={affordable} shortfall={shortfall} />
        </section>

        <LeaderboardPanel board={board} viewerEnrollmentId={enrollment.id} />

        <div className="split">
          <section className="panel">
            <h2 className="panel-title">Your tokens</h2>
            {ledger.length === 0 ? (
              <p className="muted">You have not earned any tokens yet.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Reason</th>
                    <th className="num">Change</th>
                    <th className="num">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {ledger.map((entry) => (
                    <tr key={entry.id}>
                      <td className="nowrap muted">
                        {entry.createdAt.toLocaleDateString(undefined, { dateStyle: 'medium' })}
                      </td>
                      <td>
                        {entry.note ?? describeTokenReason(entry.reason, entry.cardName)}
                        {entry.reversedBy ? <span className="tag">undone</span> : null}
                      </td>
                      <td className={`num ${entry.delta > 0 ? 'up' : 'down'}`}>
                        {entry.delta > 0 ? '+' : ''}
                        {entry.delta}
                      </td>
                      <td className="num">{entry.balanceAfter}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="panel">
            <h2 className="panel-title">Room updates</h2>
            {activity.rows.length === 0 ? (
              <p className="muted">Nothing has happened here yet.</p>
            ) : (
              <ul className="feed">
                {activity.rows.map((row) => (
                  <li key={row.id}>
                    <span className="feed-when">
                      {row.createdAt.toLocaleDateString(undefined, { dateStyle: 'medium' })}
                    </span>
                    <span>{sentenceCase(describeActivity(row))}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
