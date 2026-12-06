'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useLocale } from '@/components/i18n/LocaleProvider';
import { useAuth } from '@/hooks/useAuth';
import { Avatar } from '@/components/ui/Avatar';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useToast } from '@/components/ui/Toast';
import { GlobalSearch } from '@/components/layout/GlobalSearch';
import { conversationsService, notificationsService } from '@/lib/services';
import { getSocket } from '@/lib/socket';
import { cn } from '@/lib/utils';
import {
  IconBell,
  IconBriefcase,
  IconChat,
  IconHome,
  IconKanban,
  IconList,
  IconLogout,
  IconMenu,
  IconSpark,
  type NavIcon,
} from '@/components/layout/icons';

const CANDIDATE_MOBILE: { href: string; label: 'home' | 'jobs' | 'applied' | 'swipe' | 'inbox'; icon: NavIcon }[] = [
  { href: '/feed', label: 'home', icon: IconHome },
  { href: '/jobs', label: 'jobs', icon: IconBriefcase },
  { href: '/applications', label: 'applied', icon: IconList },
  { href: '/discover', label: 'swipe', icon: IconSpark },
  { href: '/messages', label: 'inbox', icon: IconChat },
];

const COMPANY_MOBILE: { href: string; label: 'home' | 'offers' | 'pipeline' | 'talent' | 'inbox'; icon: NavIcon }[] = [
  { href: '/feed', label: 'home', icon: IconHome },
  { href: '/jobs', label: 'offers', icon: IconBriefcase },
  { href: '/pipeline', label: 'pipeline', icon: IconKanban },
  { href: '/talent', label: 'talent', icon: IconSpark },
  { href: '/messages', label: 'inbox', icon: IconChat },
];

export function Navbar({ onMenu }: { onMenu?: () => void }) {
  const { user, logout } = useAuth();
  const { t } = useLocale();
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

  const mobileItems = user?.role === 'COMPANY' ? COMPANY_MOBILE : CANDIDATE_MOBILE;

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-[1400px] items-center gap-2 px-3 sm:gap-3 sm:px-4">
          <button
            type="button"
            className="shrink-0 rounded-lg p-2 text-muted hover:bg-elevated hover:text-foreground md:hidden"
            aria-label={t.nav.openMenu}
            onClick={onMenu}
          >
            <IconMenu className="h-5 w-5" />
          </button>
          <Link href="/feed" className="shrink-0 text-lg font-bold tracking-tight text-foreground md:hidden">
            QUITIN
          </Link>

          <div className="flex min-w-0 flex-1">
            <GlobalSearch />
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <Link
              href="/messages"
              className={cn(
                'relative hidden rounded-lg p-2 text-muted transition-colors hover:bg-elevated hover:text-foreground md:inline-flex',
                pathname.startsWith('/messages') && 'bg-elevated text-foreground',
              )}
              aria-label={t.nav.messages}
            >
              <IconChat className="h-5 w-5" />
              {unreadMessages > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-accent-foreground">
                  {unreadMessages > 9 ? '9+' : unreadMessages}
                </span>
              )}
            </Link>
            <Link
              href={user?.role === 'COMPANY' ? '/talent' : '/discover'}
              className="hidden items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground hover:bg-accent-hover sm:inline-flex"
            >
              {user?.role === 'COMPANY' ? t.nav.swipeTalent : t.nav.swipeJobs}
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
              <IconBell className="h-5 w-5" />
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
                  aria-label={t.nav.accountMenu}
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
                      {t.nav.viewProfile}
                    </button>
                    <button
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        router.push('/settings');
                      }}
                      className="block w-full px-4 py-2 text-left text-sm text-foreground hover:bg-surface hover:text-foreground"
                    >
                      {t.nav.settings}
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
                      <IconLogout className="h-4 w-4" />
                      {t.nav.logout}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <div className="mx-auto flex max-w-lg">
          {mobileItems.map((item) => {
            const active = pathname === item.href || (item.href !== '/feed' && pathname.startsWith(`${item.href}/`));
            const Icon = item.icon;
            const count = item.href === '/messages' ? unreadMessages : 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'relative flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[10px] font-medium',
                  active ? 'text-[var(--lavender-fg)]' : 'text-subtle',
                )}
              >
                <span className={cn('flex h-8 w-8 items-center justify-center rounded-xl', active && 'bg-[var(--lavender-bg)]')}>
                  <Icon className="h-4 w-4" />
                </span>
                <span className="truncate">{t.nav[item.label]}</span>
                {count > 0 && (
                  <span className="absolute right-2 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[9px] font-semibold text-accent-foreground">
                    {count > 9 ? '9+' : count}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
