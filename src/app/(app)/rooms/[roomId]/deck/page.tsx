import { loadEducatorRoom } from '@/server/auth/current';
import { isAdminRole } from '@/lib/ui-prefs';
import { getDeck, getDeckOdds } from '@/server/services/decks';
import { listCards } from '@/server/services/cards';
import PageHeader from '@/components/page-header';
import DeckBuilder from '@/components/deck-builder';
import OddsPanel from '@/components/odds-panel';

export const dynamic = 'force-dynamic';

export default async function DeckPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  const { room, session } = await loadEducatorRoom(roomId);

  const [deck, odds, catalog] = await Promise.all([
    getDeck(roomId),
    getDeckOdds(room),
    listCards(room.schoolId),
  ]);

  return (
    <>
      <PageHeader
        eyebrow={room.name}
        title="Deck"
        description="Set how many copies of each card exist. The number in the deck follows automatically."
      />
      <div className="deck-layout">
        <OddsPanel odds={odds} audience="educator" />
        <DeckBuilder
          roomId={roomId}
          roomName={room.name}
          catalog={catalog}
          deck={deck}
          canEditCatalog={isAdminRole(session.user.role)}
        />
      </div>
    </>
  );
}
