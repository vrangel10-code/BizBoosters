/**
 * Names shared by the server layout and the client shell.
 *
 * This must not live in a 'use client' file. When a server component imports
 * from a client module, Next.js swaps every export for a client reference —
 * including plain strings — so a cookie name defined beside the shell reached
 * the layout as an object, the lookup quietly missed, and the sidebar forgot it
 * had been collapsed on every reload.
 */
export const SIDEBAR_COOKIE = 'bb_sidebar';

/**
 * The administrator account: curates the card catalogue, invites lecturers and
 * may delete rooms. A lecturer (role `educator`) runs their own rooms and
 * students and nothing school-wide. The server enforces this on every route;
 * the interface only uses it to avoid offering buttons that would be refused.
 */
export const isAdminRole = (role: string): boolean =>
  role === 'school_admin' || role === 'super_admin';
