import { redirect } from 'next/navigation';
import { readSessionCookie, resolveSession } from '@/server/auth/session';

export const dynamic = 'force-dynamic';

/**
 * Someone already signed in — "Keep me signed in", or a tab still open — who
 * lands on the sign-in page (a bookmark, the Home Screen icon) goes straight
 * through instead of being asked for a password they no longer need.
 */
export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  const session = await resolveSession(await readSessionCookie());
  if (session) {
    if (session.user.mustChangePassword) redirect('/change-password');
    redirect(session.user.role === 'student' ? '/home' : '/dashboard');
  }
  return children;
}
