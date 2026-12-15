import { cookies } from 'next/headers';
import AppShell from '@/components/app-shell';
import { SIDEBAR_COOKIE, isAdminRole } from '@/lib/ui-prefs';
import { myRooms, requireSignedIn } from '@/server/auth/current';
import { unreadCount } from '@/server/services/notifications';

export const dynamic = 'force-dynamic';

/**
 * The frame around every signed-in page.
 *
 * A layout persists across client-side navigation, so the sidebar's room list
 * and unread count are fetched when the app is first opened and when something
 * explicitly refreshes it — not once per click between pages. That matters on a
 * host that bills function time.
 */
export default async function SignedInLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSignedIn();
  const isStudent = session.user.role === 'student';

  const [rooms, unread, cookieStore] = await Promise.all([
    myRooms(),
    isStudent ? Promise.resolve(0) : unreadCount(session.user.id),
    cookies(),
  ]);

  return (
    <AppShell
      role={isStudent ? 'student' : 'educator'}
      isAdmin={isAdminRole(session.user.role)}
      userName={session.user.displayName}
      userDetail={
        isStudent
          ? (session.user.loginId ?? 'Student')
          : isAdminRole(session.user.role)
            ? 'Administrator'
            : 'Lecturer'
      }
      rooms={rooms}
      unread={unread}
      initialCollapsed={cookieStore.get(SIDEBAR_COOKIE)?.value === 'collapsed'}
    >
      {children}
    </AppShell>
  );
}
