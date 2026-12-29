'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { useLocale } from '@/components/i18n/LocaleProvider';
import { useAuth } from '@/hooks/useAuth';
import { notificationsService } from '@/lib/services';
import { displayNameForUser } from '@/lib/profileDisplay';
import { cn } from '@/lib/utils';
import {
  IconBell,
  IconBriefcase,
  IconCalendar,
  IconChat,
  IconHome,
  IconKanban,
  IconList,
  IconPen,
  IconPlus,
  IconSearch,
  IconSettings,
  IconSpark,
  IconStar,
  IconUsers,
  type NavIcon,
} from '@/components/layout/icons';

import type { Dictionary } from '@/lib/i18n/dictionary';

type NavKey = keyof Dictionary['nav'];
type Item = { href: string; label: NavKey; icon: NavIcon };

const CANDIDATE: { title: NavKey; items: Item[] }[] = [
  {
    title: 'workspace',
    items: [
      { href: '/feed', label: 'overview', icon: IconHome },
      { href: '/discover', label: 'swipeJobs', icon: IconSpark },
      { href: '/ai/matches', label: 'recommended', icon: IconSpark },
      { href: '/jobs', label: 'browse', icon: IconBriefcase },
      { href: '/applications', label: 'applications', icon: IconList },
      { href: '/saved', label: 'savedJobs', icon: IconStar },
      { href: '/search', label: 'search', icon: IconSearch },
    ],
  },
  {
    title: 'career',
    items: [{ href: '/ai/cv', label: 'cv', icon: IconPen }],
  },
  {
    title: 'communication',
    items: [
      { href: '/messages', label: 'messages', icon: IconChat },
      { href: '/interviews', label: 'interviews', icon: IconCalendar },
      { href: '/notifications', label: 'notifications', icon: IconBell },
    ],
  },
  {
    title: 'account',
    items: [{ href: '/settings', label: 'settings', icon: IconSettings }],
  },
];

const COMPANY: { title: NavKey; items: Item[] }[] = [
  {
    title: 'workspace',
    items: [
      { href: '/feed', label: 'overview', icon: IconHome },
      { href: '/jobs', label: 'jobOffers', icon: IconBriefcase },
      { href: '/jobs/new', label: 'postJob', icon: IconPlus },
      { href: '/pipeline', label: 'pipeline', icon: IconKanban },
    ],
  },
  {
    title: 'talentSection',
    items: [
      { href: '/talent', label: 'swipeTalent', icon: IconUsers },
      { href: '/ai/matches', label: 'candidateMatching', icon: IconUsers },
      { href: '/saved', label: 'savedCandidates', icon: IconStar },
      { href: '/assistant', label: 'assistant', icon: IconSpark },
    ],
  },
  {
    title: 'communication',
    items: [
      { href: '/messages', label: 'messages', icon: IconChat },
      { href: '/interviews', label: 'interviews', icon: IconCalendar },
      { href: '/notifications', label: 'notifications', icon: IconBell },
    ],
  },
  {
    title: 'account',
    items: [{ href: '/settings', label: 'settings', icon: IconSettings }],
  },
];

function isNavActive(pathname: string, href: string, hrefs: string[]) {
  if (pathname === href) return true;
  if (href === '/feed' || !pathname.startsWith(`${href}/`)) return false;
  return !hrefs.some(
    (other) =>
      other.length > href.length &&
      other.startsWith(`${href}/`) &&
      (pathname === other || pathname.startsWith(`${other}/`)),
  );
}

export function AppSidebar({
  collapsed,
  onToggle,
  mobileOpen,
  onClose,
}: {
  collapsed: boolean;
  onToggle: () => void;
  mobileOpen: boolean;
  onClose: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useLocale();
  const sections = user?.role === 'COMPANY' ? COMPANY : CANDIDATE;
  const hrefs = sections.flatMap((section) => section.items.map((item) => item.href));
  const [unread, setUnread] = useState(0);
  const [groups, setGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    onClose();
  }, [pathname, onClose]);

  useEffect(() => {
    hrefs.forEach((href) => router.prefetch(href));
    // hrefs is rebuilt every render; role is the value that actually changes the list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, user?.role]);

  useEffect(() => {
    let active = true;
    notificationsService
      .unreadCount()
      .then((res) => active && setUnread(res.count))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [pathname]);

  function nav(compact: boolean) {
    return (
      <div className="flex h-full flex-col">
        <div className={cn('flex items-center gap-2 px-3 py-4', compact ? 'justify-center' : 'justify-between')}>
          {!compact && (
            <Link href="/feed" className="flex items-center gap-2 text-lg font-bold tracking-tight text-foreground">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--lavender-bg)] text-sm text-[var(--lavender-fg)]">Q</span>
              QUITIN
            </Link>
          )}
          <button
            type="button"
            onClick={onToggle}
            className="hidden h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-elevated hover:text-foreground md:inline-flex"
            aria-label={collapsed ? t.nav.expand : t.nav.collapse}
            title={collapsed ? t.nav.expand : t.nav.collapse}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden>
              <path d={collapsed ? 'm9 6 6 6-6 6' : 'm15 6-6 6 6 6'} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
        <nav aria-label="Primary" className="flex-1 space-y-4 overflow-y-auto px-2 pb-3">
          {sections.map((section) => (
            <div key={section.title}>
              {!compact && (
                <button
                  type="button"
                  className="flex w-full items-center justify-between px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-subtle"
                  aria-expanded={!groups[section.title]}
                  onClick={() => setGroups((current) => ({ ...current, [section.title]: !current[section.title] }))}
                >
                  {t.nav[section.title]}
                  <span aria-hidden>{groups[section.title] ? '+' : '–'}</span>
                </button>
              )}
              {!groups[section.title] && (
                <ul className="mt-1 space-y-0.5">
                  {section.items.map((item) => {
                    const active = isNavActive(pathname, item.href, hrefs);
                    const badge = item.href === '/notifications' ? unread : 0;
                    const Icon = item.icon;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          title={compact ? t.nav[item.label] : undefined}
                          aria-current={active ? 'page' : undefined}
                          className={cn(
                            'flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm transition-colors',
                            compact && 'justify-center px-0',
                            active
                              ? 'bg-[var(--lavender-bg)] font-medium text-[var(--lavender-fg)]'
                              : 'text-muted hover:bg-elevated hover:text-foreground',
                          )}
                        >
                          <span className="relative" aria-hidden>
                            <Icon className="h-4 w-4" />
                            {compact && badge > 0 && (
                              <span className="absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full bg-accent" />
                            )}
                          </span>
                          {!compact && <span className="truncate">{t.nav[item.label]}</span>}
                          {!compact && badge > 0 && (
                            <span className="ml-auto rounded-full bg-accent px-1.5 text-[10px] font-semibold text-accent-foreground">
                              {badge > 9 ? '9+' : badge}
                            </span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ))}
        </nav>
        {user && (
          <Link
            href={`/profile/${user.username}`}
            title={compact ? user.username : undefined}
            className={cn(
              'm-2 flex items-center gap-2 rounded-lg px-2 py-2 text-sm text-muted hover:bg-elevated hover:text-foreground',
              compact && 'justify-center',
            )}
          >
            <Avatar src={user.profile?.avatarUrl} name={displayNameForUser(user)} size="sm" />
            {!compact && (
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-foreground">
                  {displayNameForUser(user)}
                </span>
                <span className="block truncate text-xs">@{user.username}</span>
              </span>
            )}
          </Link>
        )}
      </div>
    );
  }

  return (
    <>
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-30 hidden border-r border-border bg-surface transition-[width] duration-200 md:block',
          collapsed ? 'w-16' : 'w-60',
        )}
      >
        {nav(collapsed)}
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button type="button" className="absolute inset-0 bg-black/40" aria-label="Close menu" onClick={onClose} />
          <aside className="relative h-full w-72 max-w-[80vw] border-r border-border bg-surface shadow-[var(--shadow)]">
            {nav(false)}
          </aside>
        </div>
      )}
    </>
  );
}
