'use client';

import { useEffect, useState } from 'react';
import { api, ApiRequestError } from '@/components/api';
import { PhoneBellIcon } from '@/components/icons';

type Status =
  | 'checking'
  /** Not set up on this deployment (no VAPID keys) — nothing to show. */
  | 'hidden'
  /** iPhone in a Safari tab: it has to be opened from the Home Screen. */
  | 'needs-home-screen'
  | 'unsupported'
  /** The user said no; only the phone's settings can undo that. */
  | 'blocked'
  | 'off'
  | 'on';

const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  // iPadOS reports itself as a Mac with a touchscreen.
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** The VAPID public key arrives base64url-encoded; subscribe() wants bytes. */
function keyBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = (base64Url + '='.repeat((4 - (base64Url.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

const HELP: Partial<Record<Status, string>> = {
  'needs-home-screen':
    'On iPhone, notifications only work from the Home Screen app.\n\n' +
    'In Safari, tap Share, then "Add to Home Screen". Open BizBoosters from that icon, ' +
    'sign in, and tap "Phone alerts" again.',
  unsupported:
    'This browser cannot show notifications from websites. On Android use Chrome; on iPhone ' +
    'add BizBoosters to the Home Screen from Safari (iOS 16.4 or newer).',
  blocked:
    'Notifications are blocked for BizBoosters on this device.\n\n' +
    'Allow them in the browser or phone settings (Settings → Notifications), then tap this again.',
};

/**
 * Turns phone notifications on or off for this device.
 *
 * Each phone or computer is subscribed separately, so a lecturer who wants them
 * on their phone and their laptop turns it on in both places.
 */
export default function PhoneAlerts({ collapsed }: { collapsed: boolean }) {
  const [status, setStatus] = useState<Status>('checking');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const settle = (next: Status) => {
      if (!cancelled) setStatus(next);
    };

    void (async () => {
      const supported =
        'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
      if (!supported) {
        settle(isIos() && !isStandalone() ? 'needs-home-screen' : 'unsupported');
        return;
      }

      try {
        const { public_key: publicKey } = await api<{ public_key: string | null }>(
          '/push/subscription',
        );
        if (!publicKey) {
          settle('hidden');
          return;
        }

        const registration = await navigator.serviceWorker.register('/sw.js');
        const existing = await registration.pushManager.getSubscription();

        if (Notification.permission === 'denied') {
          settle('blocked');
        } else if (existing) {
          // Re-send it: harmless if the server already has it, and it heals a
          // device the server had forgotten.
          await api('/push/subscription', {
            method: 'POST',
            body: JSON.stringify(existing.toJSON()),
          }).catch(() => undefined);
          settle('on');
        } else {
          settle('off');
        }
      } catch {
        settle('hidden');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const turnOn = async () => {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      setStatus(permission === 'denied' ? 'blocked' : 'off');
      return;
    }

    const { public_key: publicKey } = await api<{ public_key: string | null }>(
      '/push/subscription',
    );
    if (!publicKey) {
      setStatus('hidden');
      return;
    }

    const registration = await navigator.serviceWorker.ready;
    // Subscribing is a round trip to Google's or Apple's push service. On a
    // network that blocks it, the browser waits indefinitely; give up after
    // a while and say so instead of spinning.
    const subscription =
      (await registration.pushManager.getSubscription()) ??
      (await Promise.race([
        registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes(publicKey),
        }),
        new Promise<never>((_, reject) =>
          setTimeout(
            () =>
              reject(
                new ApiRequestError(
                  'push_timeout',
                  'Your phone could not reach its notification service. Check the internet connection (some school Wi-Fi blocks it) and try again.',
                ),
              ),
            20_000,
          ),
        ),
      ]));

    await api('/push/subscription', {
      method: 'POST',
      body: JSON.stringify(subscription.toJSON()),
    });
    setStatus('on');

    // Proof it works, on the spot, rather than waiting for the first card.
    await registration.showNotification('Phone alerts are on', {
      body: 'You will be told here when a student in your rooms uses a card.',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      tag: 'push-enabled',
    });
  };

  const turnOff = async () => {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      await api('/push/subscription', {
        method: 'DELETE',
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      }).catch(() => undefined);
      await subscription.unsubscribe();
    }
    setStatus('off');
  };

  const onClick = async () => {
    const help = HELP[status];
    if (help) {
      window.alert(help);
      return;
    }
    if (status === 'on') {
      const confirmed = window.confirm(
        'Turn off phone alerts on this device?\n\nCard uses will still appear under the bell.',
      );
      if (!confirmed) return;
    }

    setBusy(true);
    try {
      if (status === 'on') await turnOff();
      else await turnOn();
    } catch (error) {
      window.alert(
        error instanceof ApiRequestError
          ? error.message
          : 'Could not change phone alerts on this device. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  if (status === 'checking' || status === 'hidden') return null;

  const label = 'Phone alerts';
  const state =
    status === 'on' ? 'On' : status === 'off' ? 'Off' : status === 'blocked' ? 'Blocked' : 'Set up';

  return (
    <button
      type="button"
      className={`nav-link phone-alerts${status === 'on' ? ' is-on' : ''}`}
      onClick={onClick}
      disabled={busy}
      aria-pressed={status === 'on' || status === 'off' ? status === 'on' : undefined}
      title={collapsed ? `${label}: ${state}` : undefined}
    >
      <PhoneBellIcon />
      <span className="nav-label">
        <span className="phone-alerts-text">Phone alerts</span>
        <span className="phone-alerts-state">{busy ? '…' : state}</span>
      </span>
    </button>
  );
}
