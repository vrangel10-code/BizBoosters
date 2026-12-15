import { loadEducatorRoom } from '@/server/auth/current';
import { isAdminRole } from '@/lib/ui-prefs';
import PageHeader from '@/components/page-header';
import RoomSettings from '@/components/room-settings';

export const dynamic = 'force-dynamic';

export default async function RoomSettingsPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  const { room, session } = await loadEducatorRoom(roomId);

  return (
    <>
      <PageHeader
        eyebrow={room.name}
        title="Settings"
        description="The room's economy, and how to end it at the end of term."
      />
      <RoomSettings
        canDelete={isAdminRole(session.user.role)}
        room={{
          id: room.id,
          name: room.name,
          status: room.status,
          draw_cost_tokens: room.drawCostTokens,
          trades_enabled: room.tradesEnabled,
          trade_ratio: room.tradeRatio,
          students_see_odds: room.studentsSeeOdds,
          low_stock_threshold: room.lowStockThreshold,
          version: room.version,
        }}
      />
    </>
  );
}
