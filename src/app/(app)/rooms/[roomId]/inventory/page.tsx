import Link from 'next/link';
import { loadStudentRoom } from '@/server/auth/current';
import { listInventory } from '@/server/services/draws';
import PageHeader from '@/components/page-header';
import InventoryActions from '@/components/inventory-actions';

export const dynamic = 'force-dynamic';

export default async function InventoryPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  const { room, enrollment } = await loadStudentRoom(roomId);

  const stacks = await listInventory(enrollment.id);
  const totalCards = stacks.reduce((sum, stack) => sum + stack.count, 0);

  return (
    <>
      <PageHeader
        eyebrow={room.name}
        title="Inventory"
        description={
          totalCards === 0
            ? 'You have not collected any cards yet.'
            : `${totalCards} card${totalCards === 1 ? '' : 's'}. Using one sends it back into the deck for everyone, and tells your teacher.`
        }
      />

      {stacks.length === 0 ? (
        <section className="panel empty-state">
          <p>
            Spend {room.drawCostTokens} tokens on a lootbox to start collecting. You have{' '}
            <strong>{enrollment.tokenBalance}</strong>.
          </p>
          <Link href={`/rooms/${roomId}/draw`} className="button">
            Open a lootbox
          </Link>
        </section>
      ) : (
        <InventoryActions
          roomId={roomId}
          stacks={stacks}
          tradesEnabled={room.tradesEnabled}
          tradeRatio={room.tradeRatio}
        />
      )}
    </>
  );
}
