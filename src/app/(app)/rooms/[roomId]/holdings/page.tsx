import { loadEducatorRoom } from '@/server/auth/current';
import { handsByStudent } from '@/server/services/card-actions';
import { getDeck } from '@/server/services/decks';
import PageHeader from '@/components/page-header';
import StudentHands from '@/components/student-hands';

export const dynamic = 'force-dynamic';

/** Which student holds which card, with the two edits that move a copy. */
export default async function RoomHoldingsPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  const { room } = await loadEducatorRoom(roomId);
  const [hands, deck] = await Promise.all([handsByStudent(roomId), getDeck(roomId)]);

  return (
    <>
      <PageHeader
        eyebrow={room.name}
        title="Who holds what"
        description="Every card currently in a student's hand. Taking one back returns it to the deck; giving one takes it out, so the room's totals never change."
      />
      <StudentHands
        roomId={roomId}
        hands={hands}
        deck={deck.map((entry) => ({
          card_id: entry.card_id,
          name: entry.name,
          rarity: entry.rarity,
          in_deck: entry.in_deck,
        }))}
      />
    </>
  );
}
