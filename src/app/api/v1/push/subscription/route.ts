import { pushSubscriptionSchema, pushUnsubscribeSchema } from '@/lib/validation';
import { requireEducator } from '@/server/auth/guard';
import { apiError } from '@/server/errors';
import { handle, json, parseBody } from '@/server/http';
import { pushConfig, removeSubscription, saveSubscription } from '@/server/services/push';

export const dynamic = 'force-dynamic';

/**
 * The public half of the key pair, which the browser needs before it will
 * subscribe. Null when phone notifications are not set up on this deployment.
 */
export const GET = handle(async () => {
  await requireEducator();
  const config = pushConfig();
  if (config) return json({ public_key: config.publicKey });
  // Names only, never values: tells whoever is setting the site up which
  // environment variable the running site cannot see.
  const missing = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY'].filter(
    (name) => !process.env[name]?.trim(),
  );
  return json({ public_key: null, missing });
});

/** Turns phone notifications on for this device. Lecturers and admins only. */
export const POST = handle(async (request: Request) => {
  const { user } = await requireEducator();
  if (!pushConfig()) {
    throw apiError('validation_failed', 'Phone notifications are not set up on this site yet.');
  }
  const body = await parseBody(request, pushSubscriptionSchema);
  await saveSubscription(user, body, request.headers.get('user-agent')?.slice(0, 300) ?? null);
  return json({ ok: true });
});

/** Turns them off for this device. */
export const DELETE = handle(async (request: Request) => {
  const { user } = await requireEducator();
  const body = await parseBody(request, pushUnsubscribeSchema);
  await removeSubscription(user, body.endpoint);
  return json({ ok: true });
});
