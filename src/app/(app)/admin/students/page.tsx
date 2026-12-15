import { redirect } from 'next/navigation';
import { prisma } from '@/server/db';
import { requireSignedIn } from '@/server/auth/current';
import { isAdminRole } from '@/lib/ui-prefs';
import PageHeader from '@/components/page-header';
import StudentAdmin from '@/components/student-admin';

export const dynamic = 'force-dynamic';

/** Every student account in the school, with the rooms each one is in. */
async function loadDirectory(schoolId: string) {
  const [students, rooms] = await Promise.all([
    prisma.user.findMany({
      where: { schoolId, role: 'student' },
      orderBy: { displayName: 'asc' },
      select: {
        id: true,
        displayName: true,
        loginId: true,
        isActive: true,
        mustChangePassword: true,
        lockedUntil: true,
        enrollments: {
          where: { status: 'active', room: { status: { not: 'archived' } } },
          select: { room: { select: { id: true, name: true } } },
          orderBy: { room: { name: 'asc' } },
        },
      },
    }),
    prisma.room.findMany({
      where: { schoolId, status: { not: 'archived' } },
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    }),
  ]);

  const now = Date.now();
  return {
    rooms,
    students: students.map((student) => ({
      id: student.id,
      name: student.displayName,
      loginId: student.loginId,
      active: student.isActive,
      notSignedIn: student.mustChangePassword,
      locked: Boolean(student.lockedUntil && student.lockedUntil.getTime() > now),
      rooms: student.enrollments.map((enrollment) => enrollment.room),
    })),
  };
}

/**
 * Where student accounts are made.
 *
 * Accounts are created here, by the administrator, rather than by each
 * lecturer in their own room: one person issuing login IDs is what stops the
 * same student ending up with two accounts when two lecturers both add them.
 * Lecturers then look after the students in their rooms — tokens, password
 * resets, removal.
 */
export default async function AdminStudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ room?: string }>;
}) {
  const session = await requireSignedIn();
  if (!isAdminRole(session.user.role) || !session.user.schoolId) redirect('/dashboard');

  const [{ students, rooms }, { room }] = await Promise.all([
    loadDirectory(session.user.schoolId),
    searchParams,
  ]);

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="Students"
        description="Create student accounts and place them in rooms. Each student has one login for every room they are in. Lecturers manage the students in their own rooms."
      />
      <StudentAdmin
        students={students}
        rooms={rooms}
        initialRoomId={rooms.some((r) => r.id === room) ? (room ?? '') : ''}
      />
    </>
  );
}
