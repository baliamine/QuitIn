'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { Avatar } from '@/components/ui/Avatar';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useToast } from '@/components/ui/Toast';
import { GlobalSearch } from '@/components/layout/GlobalSearch';
import { conversationsService, notificationsService } from '@/lib/services';
import { getSocket } from '@/lib/socket';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { href: '/feed', label: 'Feed', icon: HomeIcon },
  { href: '/search', label: 'Search', icon: SearchIcon },
  { href: '/jobs', label: 'Jobs', icon: BriefcaseIcon },
  { href: '/messages', label: 'Messages', icon: ChatIcon },
  { href: '/assistant', label: 'Assistant', icon: SparkIcon },
];

function HomeIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <path d="M3 10.5 12 3l9 7.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 9.5V21h14V9.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function SearchIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" strokeLinecap="round" />
    </svg>
  );
}
function BriefcaseIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
      <path d="M3 12h18" />
    </svg>
  );
}
function ChatIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12Z" strokeLinejoin="round" />
    </svg>
  );
}
function SparkIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" strokeLinecap="round" />
    </svg>
  );
}
function BellIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" strokeLinejoin="round" />
      <path d="M13.7 21a2 2 0 0 1-3.4 0" strokeLinecap="round" />
    </svg>
  );
}

function LogOutIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <path d="M10 17l5-5-5-5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15 12H3" strokeLinecap="round" />
      <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" strokeLinecap="round" />
    </svg>
  );
}

export function Navbar({ onMenu }: { onMenu?: () => void }) {
  const { user, logout } = useAuth();
  const toast = useToast();
  const pathname = usePathname();
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const load = () =>
      notificationsService
        .unreadCount()
        .then((res) => active && setUnread(res.count))
        .catch(() => undefined);
    load();
    const interval = setInterval(load, 30_000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [pathname]);

  useEffect(() => {
    let active = true;
    const loadUnreadMessages = async () => {
      try {
        const [inbox, archived] = await Promise.all([
          conversationsService.list(),
          conversationsService.list({ archived: true }),
        ]);
        if (active) {
          setUnreadMessages(
            [...inbox.conversations, ...archived.conversations].reduce(
              (total, conversation) => total + (conversation.unreadCount ?? 0),
              0,
            ),
          );
        }
      } catch {
        // The inbox badge is refreshed again on the next message/read event.
      }
    };

    const socket = getSocket();
    const refresh = () => void loadUnreadMessages();
    refresh();
    socket.on('message:new', refresh);
    socket.on('conversation:read', refresh);
    return () => {
      active = false;
      socket.off('message:new', refresh);
      socket.off('conversation:read', refresh);
    };
  }, [user?.id]);

  useEffect(() => {
    const socket = getSocket();
    function onNotification(notification: { actor?: { username: string } | null; message: string }) {
      setUnread((count) => count + 1);
      const source = notification.actor ? `@${notification.actor.username} ` : '';
      toast.info(`New notification: ${source}${notification.message}`);
    }
    function onNotificationRemoved() {
      notificationsService
        .unreadCount()
        .then((res) => setUnread(res.count))
        .catch(() => undefined);
    }
    socket.on('notification:new', onNotification);
    socket.on('notification:removed', onNotificationRemoved);
    return () => {
      socket.off('notification:new', onNotification);
      socket.off('notification:removed', onNotificationRemoved);
    };
  }, [toast]);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuOpen(false);
    }
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-[1400px] items-center gap-3 px-4">
          <button
            type="button"
            className="rounded-lg p-2 text-muted hover:bg-elevated hover:text-foreground md:hidden"
            aria-label="Open menu"
            onClick={onMenu}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8}>
              <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
            </svg>
          </button>
          <Link href="/feed" className="mr-2 text-lg font-bold tracking-tight text-foreground md:hidden">
            QUITIN
          </Link>

          <GlobalSearch />
          <nav className="hidden items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              const Icon = item.icon;
              const unreadForItem = item.href === '/messages' ? unreadMessages : 0;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    active ? 'bg-elevated text-foreground' : 'text-muted hover:bg-elevated hover:text-foreground',
                  )}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                  {unreadForItem > 0 && (
                    <span className="ml-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-[10px] font-semibold text-accent-foreground">
                      {unreadForItem > 9 ? '9+' : unreadForItem}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <Link
              href="/messages"
              className={cn(
                'relative rounded-lg p-2 text-muted transition-colors hover:bg-elevated hover:text-foreground',
                pathname.startsWith('/messages') && 'bg-elevated text-foreground',
              )}
              aria-label="Messages"
            >
              <ChatIcon className="h-5 w-5" />
              {unreadMessages > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-accent-foreground">
                  {unreadMessages > 9 ? '9+' : unreadMessages}
                </span>
              )}
            </Link>
            <Link
              href={user?.role === 'COMPANY' ? '/jobs/new' : '/jobs'}
              className="hidden rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground hover:bg-accent-hover sm:inline"
            >
              {user?.role === 'COMPANY' ? 'Post a job' : 'Find jobs'}
            </Link>
            <ThemeToggle />
            <Link
              href="/notifications"
              className={cn(
                'relative rounded-lg p-2 text-muted transition-colors hover:bg-elevated hover:text-foreground',
                pathname === '/notifications' && 'bg-elevated text-foreground',
              )}
              aria-label="Notifications"
            >
              <BellIcon className="h-5 w-5" />
              {unread > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-accent-foreground">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </Link>

            {user && (
              <div className="relative" ref={menuRef}>
                <button
                  onClick={() => setMenuOpen((v) => !v)}
                  className="flex items-center gap-2 rounded-full transition-opacity hover:opacity-90"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  aria-label="Account menu"
                >
                  <Avatar
                    src={user.profile?.avatarUrl}
                    name={user.profile?.headline || user.username}
                    size="sm"
                  />
                </button>
                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 z-50 mt-2 w-52 max-w-[calc(100vw-2rem)] animate-fade-in overflow-hidden rounded-xl border border-border bg-elevated py-1 shadow-xl"
                  >
                    <div className="border-b border-border px-4 py-2.5">
                      <p className="truncate text-sm font-medium text-foreground">@{user.username}</p>
                    </div>
                    <button
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        router.push(`/profile/${user.username}`);
                      }}
                      className="block w-full px-4 py-2 text-left text-sm text-foreground hover:bg-surface hover:text-foreground"
                    >
                      View profile
                    </button>
                    <button
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        router.push('/settings');
                      }}
                      className="block w-full px-4 py-2 text-left text-sm text-foreground hover:bg-surface hover:text-foreground"
                    >
                      Settings
                    </button>
                    <div className="my-1 border-t border-border" />
                    <button
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        void logout();
                      }}
                      className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-danger hover:bg-surface"
                    >
                      <LogOutIcon className="h-4 w-4" />
                      Logout
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Mobile bottom navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 flex border-t border-border bg-background/95 backdrop-blur md:hidden">
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px]',
                active ? 'text-accent' : 'text-subtle',
              )}
            >
              <Icon className="h-5 w-5" />
              {item.label}
            </Link>
          );
        })}
        {user && (
          <Link
            href={`/profile/${user.username}`}
            className={cn(
              'flex flex-1 flex-col items-center gap-1 py-2.5 text-[11px]',
              pathname.startsWith('/profile') ? 'text-accent' : 'text-subtle',
            )}
          >
            <Avatar
              src={user.profile?.avatarUrl}
              name={user.profile?.headline || user.username}
              size="sm"
              className="h-5 w-5 text-[9px]"
            />
            Profile
          </Link>
        )}
      </nav>
    </>
  );
}
