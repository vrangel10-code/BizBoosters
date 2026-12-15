'use client';

import { useEffect, useState, type ComponentType } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { api } from '@/components/api';
import Brand from '@/components/brand';
import { SIDEBAR_COOKIE } from '@/lib/ui-prefs';
import PhoneAlerts from '@/components/phone-alerts';
import NotificationBell from '@/components/notification-bell';
import {
  ActivityIcon,
  BagIcon,
  CapIcon,
  CatalogIcon,
  ChestIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  HandIcon,
  HomeIcon,
  LayersIcon,
  LogOutIcon,
  MenuIcon,
  OverviewIcon,
  SettingsIcon,
  UsersIcon,
} from '@/components/icons';


export interface ShellRoom {
  id: string;
  name: string;
  archived: boolean;
}

interface NavItem {
  href: string;
  label: string;
  Icon: ComponentType<{ size?: number }>;
}

/**
 * What a room contains, per role. One list per role, so the sidebar is the only
 * place a page has to be registered to be reachable.
 */
function roomNav(role: 'student' | 'educator', roomId: string): NavItem[] {
  const base = `/rooms/${roomId}`;
  if (role === 'student') {
    return [
      { href: `${base}/history`, label: 'Overview', Icon: OverviewIcon },
      { href: `${base}/draw`, label: 'Open a lootbox', Icon: ChestIcon },
      { href: `${base}/inventory`, label: 'Inventory', Icon: BagIcon },
      { href: `${base}/cards`, label: 'Deck List', Icon: LayersIcon },
    ];
  }
  return [
    { href: base, label: 'Overview', Icon: OverviewIcon },
    { href: `${base}/students`, label: 'Students', Icon: UsersIcon },
    { href: `${base}/holdings`, label: 'Who holds what', Icon: HandIcon },
    { href: `${base}/deck`, label: 'Deck', Icon: LayersIcon },
    { href: `${base}/activity`, label: 'Activity log', Icon: ActivityIcon },
    { href: `${base}/settings`, label: 'Settings', Icon: SettingsIcon },
  ];
}

/**
 * The signed-in frame: a sidebar for getting around, and the page beside it.
 *
 * On a wide screen the sidebar collapses to an icon rail. That choice is kept in
 * a cookie rather than localStorage because the server reads it: the page
 * arrives already collapsed, instead of rendering wide and then snapping shut
 * once the browser catches up.
 *
 * On a phone the same sidebar becomes a drawer behind a menu button. It closes
 * when a link is followed, on Escape, and on a tap outside it.
 */
export default function AppShell({
  role,
  isAdmin,
  userName,
  userDetail,
  rooms,
  unread,
  initialCollapsed,
  children,
}: {
  role: 'student' | 'educator';
  /** Card catalogue and lecturer management are the administrator's only. */
  isAdmin: boolean;
  userName: string;
  userDetail: string;
  rooms: ShellRoom[];
  unread: number;
  initialCollapsed: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? 'collapsed' : 'open'}; path=/; max-age=31536000; samesite=lax`;
  };

  const signOut = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    router.push('/login');
    router.refresh();
  };

  const homeHref = role === 'student' ? '/home' : '/dashboard';
  const topNav: NavItem[] =
    role === 'student'
      ? [{ href: '/home', label: 'My rooms', Icon: HomeIcon }]
      : [
          { href: '/dashboard', label: isAdmin ? 'All rooms' : 'My rooms', Icon: HomeIcon },
          ...(isAdmin
            ? [
                { href: '/admin/students', label: 'Students', Icon: CapIcon },
                { href: '/admin/lecturers', label: 'Lecturers', Icon: UsersIcon },
                { href: '/cards', label: 'Card catalog', Icon: CatalogIcon },
              ]
            : []),
        ];

  const activeRoomId = pathname.match(/^\/rooms\/([^/]+)/)?.[1] ?? null;
  const closeDrawer = () => setDrawerOpen(false);

  const navLink = (item: NavItem, nested = false) => {
    const current = pathname === item.href;
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          className={`nav-link${nested ? ' nav-link-nested' : ''}`}
          aria-current={current ? 'page' : undefined}
          title={collapsed ? item.label : undefined}
          onClick={closeDrawer}
        >
          <item.Icon />
          <span className="nav-label">{item.label}</span>
        </Link>
      </li>
    );
  };

  const shellClass = [
    'app',
    collapsed ? 'is-collapsed' : '',
    drawerOpen ? 'is-drawer-open' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={shellClass}>
      <header className="topbar">
        <button
          type="button"
          className="icon-button"
          aria-label="Open menu"
          aria-controls="app-sidebar"
          aria-expanded={drawerOpen}
          onClick={() => setDrawerOpen(true)}
        >
          <MenuIcon size={22} />
        </button>
        <Link href={homeHref} className="topbar-brand">
          <Brand size="sm" />
        </Link>
      </header>

      {drawerOpen ? (
        <button
          type="button"
          className="drawer-backdrop"
          aria-label="Close menu"
          tabIndex={-1}
          onClick={closeDrawer}
        />
      ) : null}

      <aside id="app-sidebar" className="sidebar" aria-label="Main navigation">
        <div className="sidebar-head">
          <Link href={homeHref} className="sidebar-brand" onClick={closeDrawer}>
            <Brand size="sm" />
          </Link>
          <button
            type="button"
            className="icon-button drawer-close"
            aria-label="Close menu"
            onClick={closeDrawer}
          >
            <CloseIcon />
          </button>
        </div>

        <nav className="sidebar-nav">
          <ul className="nav-list">
            {topNav.map((item) => navLink(item))}
            {role === 'educator' ? (
              <li>
                <NotificationBell initialUnread={unread} collapsed={collapsed} />
              </li>
            ) : null}
          </ul>

          {rooms.length > 0 ? (
            <>
              <p className="nav-section">
                <span className="nav-label">Rooms</span>
              </p>
              <ul className="nav-list">
                {rooms.map((room) => {
                  const isActive = room.id === activeRoomId;
                  const items = roomNav(role, room.id);
                  return (
                    <li key={room.id} className={`nav-room${isActive ? ' is-active' : ''}`}>
                      <Link
                        href={items[0]!.href}
                        className="nav-link nav-room-link"
                        title={collapsed ? room.name : undefined}
                        onClick={closeDrawer}
                      >
                        <span className="room-avatar" aria-hidden="true">
                          {room.name.trim().charAt(0).toUpperCase() || '?'}
                        </span>
                        <span className="nav-label">
                          {room.name}
                          {room.archived ? <span className="nav-muted"> · archived</span> : null}
                        </span>
                      </Link>
                      {isActive ? (
                        <ul className="nav-list nav-sub" aria-label={`${room.name} pages`}>
                          {items.map((item) => navLink(item, true))}
                        </ul>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </>
          ) : null}
        </nav>

        <div className="sidebar-foot">
          <div className="sidebar-user" title={collapsed ? userName : undefined}>
            <span className="user-avatar" aria-hidden="true">
              {userName.trim().charAt(0).toUpperCase() || '?'}
            </span>
            <span className="nav-label sidebar-user-text">
              <strong>{userName}</strong>
              <span>{userDetail}</span>
            </span>
          </div>
          {role !== 'student' ? <PhoneAlerts collapsed={collapsed} /> : null}
          <button
            type="button"
            className="nav-link"
            onClick={signOut}
            title={collapsed ? 'Sign out' : undefined}
          >
            <LogOutIcon />
            <span className="nav-label">Sign out</span>
          </button>
          <button
            type="button"
            className="nav-link collapse-toggle"
            onClick={toggleCollapsed}
            aria-expanded={!collapsed}
            aria-controls="app-sidebar"
            title={collapsed ? 'Expand sidebar' : undefined}
          >
            {collapsed ? <ChevronRightIcon /> : <ChevronLeftIcon />}
            {/* Hidden visually when collapsed but still the button's name. */}
            <span className="nav-label">{collapsed ? 'Expand sidebar' : 'Collapse sidebar'}</span>
          </button>
        </div>
      </aside>

      <div className="app-main">
        <main id="main" className="content">
          {children}
        </main>
      </div>
    </div>
  );
}
