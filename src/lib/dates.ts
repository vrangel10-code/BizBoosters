/**
 * Every date and time the app shows, formatted in the school's time zone.
 *
 * Pages are rendered on the server, and the server runs in UTC, so a bare
 * `toLocaleString()` printed times eight hours behind Malaysia. Fixing the zone
 * here also makes the server and the browser produce the same text, so client
 * components hydrate without a mismatch whatever zone the viewer's device is in.
 *
 * Override with NEXT_PUBLIC_APP_TIME_ZONE (an IANA name) for a school elsewhere;
 * it is read at build time.
 */
export const APP_TIME_ZONE = process.env.NEXT_PUBLIC_APP_TIME_ZONE || 'Asia/Kuala_Lumpur';
const LOCALE = 'en-MY';

type DateInput = Date | string | number;
const toDate = (value: DateInput) => (value instanceof Date ? value : new Date(value));

/** 15 Dec 2026 */
export const formatDate = (value: DateInput): string =>
  toDate(value).toLocaleDateString(LOCALE, { timeZone: APP_TIME_ZONE, dateStyle: 'medium' });

/** 15 Dec 2026, 11:28 am — or 15/12/2026, 11:28 am with `short`. */
export const formatDateTime = (value: DateInput, style: 'medium' | 'short' = 'medium'): string =>
  toDate(value).toLocaleString(LOCALE, {
    timeZone: APP_TIME_ZONE,
    dateStyle: style,
    timeStyle: 'short',
  });

/** 11:28 am */
export const formatTime = (value: DateInput): string =>
  toDate(value).toLocaleTimeString(LOCALE, {
    timeZone: APP_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  });

/** 2026-12-15 11:28:00 — sorts correctly and opens cleanly in a spreadsheet. */
export const formatSpreadsheetDateTime = (value: DateInput): string =>
  toDate(value).toLocaleString('sv-SE', { timeZone: APP_TIME_ZONE });
