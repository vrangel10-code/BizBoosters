import { loadStudentRoom } from '@/server/auth/current';
import { getDeckOdds } from '@/server/services/decks';
import PageHeader from '@/components/page-header';
import DrawMachine from '@/components/draw-machine';

export const dynamic = 'force-dynamic';

export default async function DrawPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  const { room, enrollment } = await loadStudentRoom(roomId, '/deck');
  const odds = await getDeckOdds(room);

  return (
    <>
      <PageHeader
        eyebrow={room.name}
        title="Open a lootbox"
        description={`Each lootbox costs ${room.drawCostTokens} tokens and holds one card from the shared deck.`}
      />
      <div className="narrow">
        <DrawMachine
          roomId={roomId}
          drawCost={room.drawCostTokens}
          initialBalance={enrollment.tokenBalance}
          initialOdds={odds}
        />
      </div>
    </>
  );
}
