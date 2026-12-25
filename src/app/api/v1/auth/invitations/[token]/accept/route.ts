import { acceptInvitationSchema } from '@/lib/validation';
import { acceptInvitation } from '@/server/services/invitations';
import { setSessionCookie } from '@/server/auth/session';
import { clientIp, created, handle, parseBody } from '@/server/http';

export const dynamic = 'force-dynamic';

export const POST = handle(
  async (request: Request, context: { params: Promise<{ token: string }> }) => {
    const { token } = await context.params;
    const body = await parseBody(request, acceptInvitationSchema);

    const { user, sessionToken } = await acceptInvitation({
      token,
      displayName: body.display_name,
      password: body.password,
      ip: clientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    // A plain session: the lecturer chooses "Keep me signed in" at their next
    // sign-in, on a device they know is theirs.
    await setSessionCookie(sessionToken, { persistent: false });

    return created({
      user: {
        id: user.id,
        role: user.role,
        display_name: user.displayName,
        email: user.email,
      },
    });
  },
);
