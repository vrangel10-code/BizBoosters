import Link from 'next/link';
import { describeActivity, sentenceCase } from '@/lib/activity-text';

const num = (value: unknown): number | null => (typeof value === 'number' ? value : null);
const str = (value: unknown): string | null => (typeof value === 'string' ? value : null);

interface ActivityRow {
  id: string;
  type: string;
  createdAt: string;
  actorName: string | null;
  subjectName: string | null;
  payload: Record<string, unknown>;
}


/** One sentence per event: who it was about, then what happened. */
function describe(row: ActivityRow): string {
  // Room-wide events ("deck ran low") have no student. Prefixing them with a
  // placeholder produced "a student deck ran low".
  return row.subjectName
    ? `${row.subjectName} ${describeActivity(row)}`
    : sentenceCase(describeActivity(row));
}

/**
 * A bulk award writes one row per student, which would otherwise bury the log
 * under 30 near-identical lines. Rows sharing a batch id collapse into one.
 */
function collapse(rows: ActivityRow[]): { row: ActivityRow; count: number }[] {
  const out: { row: ActivityRow; count: number }[] = [];
  const seenBatches = new Map<string, number>();

  for (const row of rows) {
    const batchId = str(row.payload.batch_id);
    if (!batchId) {
      out.push({ row, count: 1 });
      continue;
    }
    const index = seenBatches.get(batchId);
    if (index === undefined) {
      seenBatches.set(batchId, out.length);
      out.push({ row, count: 1 });
    } else {
      out[index]!.count += 1;
    }
  }
  return out;
}

export default function ActivityFeed({
  rows,
  moreHref,
}: {
  rows: ActivityRow[];
  /** Where the full, filterable log lives — shown as a link under the feed. */
  moreHref?: string;
}) {
  const collapsed = collapse(rows);

  return (
    <section className="panel">
      <div className="panel-head">
        <h2 className="panel-title">Recent activity</h2>
        {moreHref ? (
          <Link href={moreHref} className="panel-link">
            Full log
          </Link>
        ) : null}
      </div>
      {collapsed.length === 0 ? (
        <p className="muted">Nothing has happened in this room yet.</p>
      ) : (
        <ul className="feed">
          {collapsed.map(({ row, count }) => {
            const amount = num(row.payload.amount);
            const note = str(row.payload.note);
            return (
              <li key={row.id}>
                <span className="feed-when">
                  {new Date(row.createdAt).toLocaleString(undefined, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </span>
                <span>
                  {count > 1 && row.type === 'tokens.awarded'
                    ? `Awarded ${amount ?? '?'} tokens to ${count} students${note ? ` — ${note}` : ''}`
                    : describe(row)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
