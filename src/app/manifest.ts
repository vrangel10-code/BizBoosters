import type { MetadataRoute } from 'next';

/**
 * Lets BizBoosters be added to a phone's Home Screen as an app.
 *
 * On iPhone this is not cosmetic: iOS only allows web push notifications for a
 * site opened from its Home Screen icon, never from a Safari tab.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'BizBoosters',
    short_name: 'BizBoosters',
    description: 'Classroom token economy and trading-card game',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#0b1120',
    theme_color: '#0b1120',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
