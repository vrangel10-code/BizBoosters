import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'BizBoosters',
  description: 'Classroom token economy and trading-card game',
  // Student pages are behind a login and contain children's names; they have
  // no business in a search index.
  robots: { index: false, follow: false },
  // Added to a Home Screen, it opens full screen with its own icon (app/icon.png
  // and app/apple-icon.png). Required on iPhone for phone notifications.
  appleWebApp: { capable: true, title: 'BizBoosters', statusBarStyle: 'black' },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  // Never disable zoom: pinch-zoom is how a low-vision student reads a card.
  maximumScale: 5,
  themeColor: '#0b1120',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {/* Keyboard users otherwise tab through the whole sidebar on each page.
            Every page's <main> carries id="main". */}
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
