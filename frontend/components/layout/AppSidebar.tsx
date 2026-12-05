'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { useAuth } from '@/hooks/useAuth';
import { notificationsService } from '@/lib/services';
import { cn } from '@/lib/utils';

type Item = { href: string; label: string; icon: string };

const CANDIDATE: { title: string; items: Item[] }[] = [
  {
    title: 'Workspace',
    items: [
      { href: '/feed', label: 'Overview', icon: '⌂' },
      { href: '/ai/matches', label: 'Recommended jobs', icon: '✦' },
      { href: '/jobs', label: 'Browse jobs', icon: '▤' },
      { href: '/applications', label: 'My applications', icon: '☰' },
      { href: '/saved', label: 'Saved jobs', icon: '☆' },
    ],
  },
  {
    title: 'Career',
    items: [{ href: '/ai/cv', label: 'AI CV analyzer', icon: '✎' }],
  },
  {
    title: 'Communication',
    items: [
      { href: '/messages', label: 'Messages', icon: '✉' },
      { href: '/interviews', label: 'Interviews', icon: '◷' },
      { href: '/notifications', label: 'Notifications', icon: '◉' },
    ],
  },
  {
    title: 'Account',
    items: [{ href: '/settings', label: 'Settings', icon: '⚙' }],
  },
];

const COMPANY: { title: string; items: Item[] }[] = [
  {
    title: 'Workspace',
    items: [
      { href: '/feed', label: 'Overview', icon: '⌂' },
      { href: '/jobs', label: 'Job offers', icon: '▤' },
      { href: '/jobs/new', label: 'Post a job', icon: '+' },
      { href: '/pipeline', label: 'Recruitment pipeline', icon: '☰' },
    ],
  },
  {
    title: 'Talent',
    items: [
      { href: '/ai/matches', label: 'Candidate matching', icon: '✦' },
      { href: '/saved', label: 'Saved candidates', icon: '☆' },
      { href: '/assistant', label: 'Recruiter assistant', icon: '✎' },
    ],
  },
  {
    title: 'Communication',
    items: [
      { href: '/messages', label: 'Messages', icon: '✉' },
      { href: '/interviews', label: 'Interviews', icon: '◷' },
      { href: '/notifications', label: 'Notifications', icon: '◉' },
    ],
  },
  {
    title: 'Account',
    items: [{ href: '/settings', label: 'Settings', icon: '⚙' }],
  },
];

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
  const { user } = useAuth();
  const sections = user?.role === 'COMPANY' ? COMPANY : CANDIDATE;
  const [unread, setUnread] = useState(0);
  const [groups, setGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    onClose();
  }, [pathname, onClose]);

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
            <Link href="/feed" className="text-lg font-bold tracking-tight text-foreground">
              QUITIN
            </Link>
          )}
          <button
            type="button"
            onClick={onToggle}
            className="hidden h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-elevated hover:text-foreground md:inline-flex"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? '»' : '«'}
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
                  {section.title}
                  <span aria-hidden>{groups[section.title] ? '+' : '–'}</span>
                </button>
              )}
              {!groups[section.title] && (
                <ul className="mt-1 space-y-0.5">
                  {section.items.map((item) => {
                    const active = pathname === item.href || (item.href !== '/feed' && pathname.startsWith(`${item.href}/`));
                    const badge = item.href === '/notifications' ? unread : 0;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          title={compact ? item.label : undefined}
                          className={cn(
                            'flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors',
                            compact && 'justify-center',
                            active ? 'bg-accent/30 font-medium text-foreground' : 'text-muted hover:bg-elevated hover:text-foreground',
                          )}
                        >
                          <span className="relative w-4 text-center text-xs" aria-hidden>
                            {item.icon}
                            {compact && badge > 0 && (
                              <span className="absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full bg-accent" />
                            )}
                          </span>
                          {!compact && <span className="truncate">{item.label}</span>}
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
            <Avatar src={user.profile?.avatarUrl} name={user.profile?.headline || user.username} size="sm" />
            {!compact && (
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-foreground">
                  {user.profile?.headline || user.username}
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
