import webpush, { type PushSubscription as WebPushTarget } from 'web-push';
import type { User } from '@prisma/client';
import { prisma } from '../db';
import { appUrl } from '../mailer';
import { log } from '../observability';
import { roomEducatorIds } from './notifications';

/**
 * Phone notifications through the Web Push standard.
 *
 * The browser on the lecturer's phone hands us a subscription — a URL at
 * Google's, Apple's or Mozilla's push service, plus two keys. To notify them we
 * encrypt a small message with those keys and post it to that URL, signed with
 * our VAPID key pair so the push service knows it is us. The phone wakes our
 * service worker (public/sw.js), which shows the notification. Nothing needs to
 * be open, and nothing polls.
 *
 * The keys are generated once and live in the environment:
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto: or https: URL).
 * Without them the feature switches itself off — the button is hidden and
 * nothing is sent.
 */

interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export function pushConfig(): VapidConfig | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;

  // The push services want a way to reach whoever is sending. A mailto: is
  // conventional; the site's own address is an acceptable fallback.
  const subject = process.env.VAPID_SUBJECT?.trim() || appUrl();
  return { publicKey, privateKey, subject };
}

export interface SubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/**
 * Remembers a device for this user. A device is identified by its endpoint, so
 * a shared laptop subscribed by a second lecturer moves to them rather than
 * notifying both.
 */
export async function saveSubscription(
  user: User,
  input: SubscriptionInput,
  userAgent: string | null,
): Promise<void> {
  await prisma.pushSubscription.upsert({
    where: { endpoint: input.endpoint },
    create: {
      userId: user.id,
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      userAgent,
    },
    update: {
      userId: user.id,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      userAgent,
    },
  });
}

/** Forgets a device. Only the user it belongs to can remove it. */
export async function removeSubscription(user: User, endpoint: string): Promise<void> {
  await prisma.pushSubscription.deleteMany({ where: { endpoint, userId: user.id } });
}

export interface PushMessage {
  title: string;
  body: string;
  /** Path to open when the notification is tapped. */
  url: string;
  /** Notifications with the same tag replace each other instead of stacking. */
  tag?: string;
}

export interface PushOutcome {
  sent: number;
  /** Subscriptions the push service said no longer exist, now deleted. */
  removed: number;
  failed: number;
}

/**
 * Sends to every device of every listed user. One unreachable phone never
 * stops the others, and a phone that has unsubscribed (404/410 from its push
 * service) is deleted so it is not tried again.
 */
export async function sendToUsers(userIds: string[], message: PushMessage): Promise<PushOutcome> {
  const outcome: PushOutcome = { sent: 0, removed: 0, failed: 0 };
  const config = pushConfig();
  if (!config || userIds.length === 0) return outcome;

  const subscriptions = await prisma.pushSubscription.findMany({
    where: { userId: { in: userIds }, user: { isActive: true } },
  });
  if (subscriptions.length === 0) return outcome;

  const payload = JSON.stringify(message);
  const delivered: string[] = [];
  const gone: string[] = [];

  await Promise.all(
    subscriptions.map(async (subscription) => {
      const target: WebPushTarget = {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      };
      try {
        await webpush.sendNotification(target, payload, {
          vapidDetails: config,
          // A card used during a lesson is worth knowing about the same day,
          // not next week when a phone comes back online.
          TTL: 12 * 60 * 60,
          urgency: 'high',
          timeout: 5000,
        });
        delivered.push(subscription.id);
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          gone.push(subscription.id);
        } else {
          outcome.failed += 1;
          log.warn('push.send_failed', {
            user_id: subscription.userId,
            status: status ?? null,
          });
        }
      }
    }),
  );

  if (gone.length > 0) {
    await prisma.pushSubscription.deleteMany({ where: { id: { in: gone } } });
  }
  if (delivered.length > 0) {
    await prisma.pushSubscription.updateMany({
      where: { id: { in: delivered } },
      data: { lastUsedAt: new Date() },
    });
  }

  outcome.sent = delivered.length;
  outcome.removed = gone.length;
  return outcome;
}

export interface CardUsedPush {
  roomId: string;
  roomName: string;
  studentName: string;
  cardName: string;
  itemId: string;
  note?: string | null;
}

/**
 * "Aisha Tan used Snack Rush" — to the lecturers of that room only. Not to
 * administrators overseeing the school, and never to students: students do not
 * see each other's cards.
 */
export async function notifyCardUsed(event: CardUsedPush): Promise<PushOutcome> {
  if (!pushConfig()) return { sent: 0, removed: 0, failed: 0 };

  const lecturers = await roomEducatorIds(event.roomId);
  const note = event.note?.trim();

  return sendToUsers(lecturers, {
    title: `${event.studentName} used ${event.cardName}`,
    body: note ? `${event.roomName} · “${note}”` : `${event.roomName} · tap to check`,
    url: `/rooms/${event.roomId}`,
    tag: `card-used-${event.itemId}`,
  });
}
