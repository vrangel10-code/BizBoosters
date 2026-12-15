import { importRosterSchema } from '@/lib/validation';
import { requireAdmin, requireSchoolScope } from '@/server/auth/guard';
import { requireRoomEducator } from '@/server/auth/room-guard';
import { importRoster } from '@/server/services/roster';
import { clientIp, created, handle, parseBody } from '@/server/http';

export const dynamic = 'force-dynamic';

/**
 * The administrator's bulk create. Accounts are made at the school level, and
 * placed in a room as well when `room_id` is given. Names that match an
 * existing student are skipped and reported unless `allow_duplicates` is set,
 * so pasting the same class list twice does not double every account.
 */
export const POST = handle(async (request: Request) => {
  const { user } = await requireAdmin();
  const schoolId = requireSchoolScope(user);
  const body = await parseBody(request, importRosterSchema);

  if (body.room_id) await requireRoomEducator(user, body.room_id);

  const result = await importRoster({
    actor: user,
    schoolId,
    roomId: body.room_id ?? null,
    csv: body.csv,
    ip: clientIp(request),
    allowDuplicates: body.allow_duplicates ?? false,
  });

  return created({
    created: result.created.map((row) => ({
      id: row.userId,
      enrollment_id: row.enrollmentId,
      display_name: row.displayName,
      login_id: row.loginId,
      default_password: row.defaultPassword,
    })),
    skipped: result.skipped,
    note: 'Passwords are shown once. Print or save them before leaving this page.',
  });
});
