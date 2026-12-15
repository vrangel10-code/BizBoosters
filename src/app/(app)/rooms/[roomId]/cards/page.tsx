import { loadStudentRoom } from '@/server/auth/current';
import { getDeck, getDeckOdds } from '@/server/services/decks';
import PageHeader from '@/components/page-header';
import LiveOddsPanel from '@/components/live-odds-panel';
import DeckGrid from '@/components/deck-grid';

export const dynamic = 'force-dynamic';

/** The student's view of the shared deck: the same odds their teacher sees. */
export default async function StudentDeckPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  const { room } = await loadStudentRoom(roomId, '/deck');

  const odds = await getDeckOdds(room);
  const deck = room.studentsSeeOdds ? await getDeck(roomId) : [];

  return (
    <>
      <PageHeader
        eyebrow={room.name}
        title="Deck List"
        description="Everyone in this room draws from the same deck, so these chances are shared."
      />
      <div className="deck-layout">
        <LiveOddsPanel roomId={roomId} initialOdds={odds} audience="student" />
        {room.studentsSeeOdds ? <DeckGrid deck={deck} /> : null}
      </div>
    </>
  );
}
