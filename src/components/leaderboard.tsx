import type { Leaderboard, LeaderboardEntry } from '@/server/services/leaderboard';
import { TrophyIcon } from '@/components/icons';

const MEDAL = ['gold', 'silver', 'bronze'] as const;

/**
 * The room's top earners.
 *
 * Shown to students and lecturers alike. For a student, their own row is
 * marked, and when they are outside the top five their place is shown beneath
 * it — "you are 9th, 30 behind 5th" is what makes the table worth chasing.
 */
export default function LeaderboardPanel({
  board,
  viewerEnrollmentId,
}: {
  board: Leaderboard;
  viewerEnrollmentId?: string;
}) {
  const fifth = board.top.filter((entry) => entry.rank <= 5).at(-1);

  const row = (entry: LeaderboardEntry) => {
    const isViewer = entry.enrollmentId === viewerEnrollmentId;
    const medal = entry.rank <= 3 ? MEDAL[entry.rank - 1] : null;
    return (
      <li key={entry.enrollmentId} className={`leader-row${isViewer ? ' is-viewer' : ''}`}>
        <span
          className={`leader-rank${medal ? ` medal-${medal}` : ''}`}
          aria-label={`Place ${entry.rank}`}
        >
          {entry.rank}
        </span>
        <span className="leader-name">
          {entry.name}
          {isViewer ? <span className="tag">you</span> : null}
        </span>
        <span className="leader-score">
          {entry.earned}
          <span className="muted"> tokens</span>
        </span>
      </li>
    );
  };

  const viewerOnBoard =
    viewerEnrollmentId !== undefined &&
    (board.viewer !== null || board.top.some((entry) => entry.enrollmentId === viewerEnrollmentId));

  return (
    <section className="panel leaderboard">
      <div className="panel-head">
        <h2 className="panel-title">
          <TrophyIcon size={18} /> Leaderboard
        </h2>
        <span className="muted small">Total tokens earned</span>
      </div>

      {board.top.length === 0 ? (
        <p className="muted">No one has earned tokens yet. The first award puts someone on top.</p>
      ) : (
        <ol className="leader-list">
          {board.top.map(row)}
          {board.viewer ? (
            <>
              <li className="leader-gap" aria-hidden="true">
                ⋯
              </li>
              {row(board.viewer)}
            </>
          ) : null}
        </ol>
      )}

      {board.viewer && fifth ? (
        // Matching fifth place is enough: equal totals share a place.
        <p className="hint">
          Earn {fifth.earned - board.viewer.earned} more token
          {fifth.earned - board.viewer.earned === 1 ? '' : 's'} to reach the top 5.
        </p>
      ) : viewerEnrollmentId !== undefined && !viewerOnBoard && board.top.length > 0 ? (
        <p className="hint">Earn your first tokens to get on the board.</p>
      ) : null}

      <p className="hint">Counts every token awarded. Spending on lootboxes does not lower it.</p>
    </section>
  );
}
