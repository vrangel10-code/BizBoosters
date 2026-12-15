import { requireAdmin } from '@/server/auth/guard';
import { resendInvitation } from '@/server/services/invitations';
import { clientIp, handle, json } from '@/server/http';
import { appUrl, sendsRealEmail } from '@/server/mailer';

export const dynamic = 'force-dynamic';

export const POST = handle(
  async (request: Request, context: { params: Promise<{ id: string }> }) => {
    const { user } = await requireAdmin();
    const { id } = await context.params;

    // Resending rotates the token, so the old link stops working.
    const { token } = await resendInvitation(user, id, clientIp(request));
    return json({
      ok: true,
      ...(sendsRealEmail() ? {} : { invite_url: `${appUrl()}/invite/${token}` }),
    });
  },
);
