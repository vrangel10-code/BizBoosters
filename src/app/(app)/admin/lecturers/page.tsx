import { redirect } from 'next/navigation';
import { prisma } from '@/server/db';
import { requireSignedIn } from '@/server/auth/current';
import { isAdminRole } from '@/lib/ui-prefs';
import PageHeader from '@/components/page-header';
import LecturerAdmin from '@/components/lecturer-admin';

export const dynamic = 'force-dynamic';

/** Everyone on staff, and every invitation not yet accepted or cancelled. */
async function loadStaff(schoolId: string) {
  const [staff, invitations] = await Promise.all([
    prisma.user.findMany({
      where: { schoolId, role: { in: ['educator', 'school_admin'] } },
      orderBy: [{ isActive: 'desc' }, { displayName: 'asc' }],
      select: {
        id: true,
        displayName: true,
        email: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
      },
    }),
    prisma.educatorInvitation.findMany({
      where: { schoolId, acceptedAt: null, revokedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { id: true, email: true, expiresAt: true },
    }),
  ]);

  const now = Date.now();
  return {
    staff: staff.map((user) => ({
      id: user.id,
      name: user.displayName,
      email: user.email,
      isAdmin: isAdminRole(user.role),
      active: user.isActive,
      lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    })),
    invitations: invitations.map((invitation) => ({
      id: invitation.id,
      email: invitation.email,
      expired: invitation.expiresAt.getTime() <= now,
      expiresAt: invitation.expiresAt.toISOString(),
    })),
  };
}

/**
 * Where the administrator adds lecturers.
 *
 * The invitation API has existed since the first phase, but nothing in the
 * interface reached it, and with no email transport the invite link only ever
 * appeared in the server log. This page is the missing front door.
 */
export default async function LecturersPage() {
  const session = await requireSignedIn();
  if (!isAdminRole(session.user.role) || !session.user.schoolId) redirect('/dashboard');
  const schoolId = session.user.schoolId;

  const { staff, invitations } = await loadStaff(schoolId);

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Lecturers"
        description="Lecturers create and run their own rooms and students. They can build a room's deck from your card catalog, but cannot change the catalog or delete rooms."
      />
      <LecturerAdmin
        currentUserId={session.user.id}
        staff={staff}
        invitations={invitations}
      />
    </>
  );
}
