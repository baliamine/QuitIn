'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { applicationsService, jobsService, postsService, usersService } from '@/lib/services';
import { IconSearch } from '@/components/layout/icons';
import { useLocale } from '@/components/i18n/LocaleProvider';
import { displayNameForUser } from '@/lib/profileDisplay';
import { cn } from '@/lib/utils';

type Hit = { href: string; label: string; detail: string; group: string };

const RECENT_KEY = 'quitin-recent-search';

export function GlobalSearch() {
  const router = useRouter();
  const { user } = useAuth();
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [hits, setHits] = useState<Hit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [settledQuery, setSettledQuery] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef(0);

  const tokens = useMemo(() => query.trim().split(/\s+/).filter(Boolean), [query]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, []);

  useEffect(() => {
    if (!open) return;
    try {
      setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) || '[]') as string[]);
    } catch {
      setRecent([]);
    }
  }, [open]);

  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 1) {
      setHits([]);
      setError(null);
      setSettledQuery('');
      setLoading(false);
      return;
    }
    const timer = window.setTimeout(() => {
      const requestId = ++requestRef.current;
      setLoading(true);
      const company = user?.role === 'COMPANY';
      Promise.all([
        usersService.search(q, 6, company ? 'JOBSEEKER' : undefined).catch(() => ({ users: [] })),
        jobsService.list({ q, take: 6 }).catch(() => ({ jobs: [] })),
        postsService.search(q).catch(() => ({ posts: [] })),
        company
          ? applicationsService.pipeline({ q, take: 4 }).catch(() => ({ applications: [] }))
          : applicationsService.mine({ q, take: 4 }).catch(() => ({ applications: [] })),
      ])
        .then(([people, jobs, posts, applications]) => {
          if (requestRef.current !== requestId) return;
          const next: Hit[] = [];
          for (const person of people.users) {
            const skills = person.profile?.skills?.map((skill) => skill.name).slice(0, 3).join(', ');
            next.push({
              href: `/profile/${person.username}`,
              label: displayNameForUser(person),
              detail: [person.role === 'COMPANY' ? 'Company' : 'Person', `@${person.username}`, person.profile?.location, skills]
                .filter(Boolean)
                .join(' · '),
              group: company || q.startsWith('@') ? 'People' : person.role === 'COMPANY' ? 'Companies' : 'People',
            });
          }
          for (const job of jobs.jobs) {
            next.push({
              href: `/jobs/${job.id}`,
              label: job.title,
              detail: [job.company.profile?.company || `@${job.company.username}`, job.location].filter(Boolean).join(' · '),
              group: 'Jobs',
            });
          }
          for (const post of posts.posts.slice(0, 3)) {
            next.push({
              href: `/post/${post.id}`,
              label: post.content.replace(/\s+/g, ' ').slice(0, 90) || 'Post',
              detail: post.author ? `@${post.author.username}` : 'Post',
              group: 'Posts',
            });
          }
          for (const application of applications.applications) {
            const title = 'job' in application && application.job ? application.job.title : 'Application';
            const who =
              'applicant' in application && application.applicant
                ? `@${application.applicant.username}`
                : 'Your application';
            next.push({
              href: `/applications/${application.id}`,
              label: title,
              detail: who,
              group: 'Applications',
            });
          }
          next.sort((a, b) => rank(b, q) - rank(a, q));
          setHits(next);
          setActive(0);
          setError(null);
        })
        .catch(() => {
          if (requestRef.current === requestId) setError('Search is unavailable right now.');
        })
        .finally(() => {
          if (requestRef.current !== requestId) return;
          setLoading(false);
          setSettledQuery(q);
        });
    }, 280);
    return () => window.clearTimeout(timer);
  }, [open, query, user?.role]);

  function remember(q: string) {
    const next = [q, ...recent.filter((item) => item.toLowerCase() !== q.toLowerCase())].slice(0, 6);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // Recent searches are optional.
    }
  }

  function go(href: string) {
    const q = query.trim();
    if (q) remember(q);
    setOpen(false);
    setQuery('');
    router.push(href);
  }

  function seeAll() {
    const q = query.trim();
    if (!q) return;
    go(`/search?q=${encodeURIComponent(q)}`);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.min(index + 1, Math.max(hits.length - 1, 0)));
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (hits[active]) go(hits[active].href);
      else seeAll();
    }
  }

  const groups = hits.reduce<Record<string, Hit[]>>((acc, hit) => {
    acc[hit.group] = acc[hit.group] || [];
    acc[hit.group].push(hit);
    return acc;
  }, {});
  const flat = Object.values(groups).flat();
  const showRecent = open && query.trim().length === 0;

  return (
    <div ref={rootRef} className="relative min-w-0 flex-1">
      <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
      <input
        ref={inputRef}
        type="search"
        value={query}
        role="combobox"
        aria-expanded={open}
        aria-controls="navbar-search-results"
        aria-autocomplete="list"
        aria-label="Search QUITIN"
        placeholder="Search"
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className="h-9 w-full cursor-text rounded-lg border border-border bg-elevated pl-9 pr-3 text-sm text-foreground caret-foreground outline-none placeholder:text-subtle hover:cursor-text hover:border-strong focus:border-accent focus:ring-2 focus:ring-accent/40 sm:pr-16 [&::-webkit-search-cancel-button]:cursor-text"
      />
      {!query && (
        <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-border px-1.5 text-[10px] text-subtle sm:inline">
          Ctrl K
        </kbd>
      )}
      {open && (
        <div
          id="navbar-search-results"
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+0.4rem)] z-50 max-h-[min(24rem,70vh)] overflow-y-auto rounded-xl border border-border bg-surface p-2 shadow-[var(--shadow)]"
          onMouseDown={(event) => event.preventDefault()}
        >
          {showRecent && (
            <div className="space-y-1">
              <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-subtle">
                {recent.length ? 'Recent' : 'Try'}
              </p>
              {(recent.length ? recent : ['React', 'Tunis', 'Internship']).map((item) => (
                <button
                  key={item}
                  type="button"
                  className="block w-full cursor-text rounded-lg px-2 py-1.5 text-left text-sm text-foreground hover:bg-elevated"
                  onClick={() => {
                    setQuery(item);
                    inputRef.current?.focus();
                  }}
                >
                  {item}
                </button>
              ))}
              <p className="px-2 pt-1 text-xs text-subtle">Type a skill, a city, or a name. Words can be in any order.</p>
            </div>
          )}
          {loading && query.trim() && <p className="px-2 py-3 text-sm text-muted">Searching…</p>}
          {error && <p className="px-2 py-3 text-sm text-danger">{error}</p>}
          {!loading && query.trim().length > 0 && settledQuery === query.trim() && hits.length === 0 && !error && (
            <p className="px-2 py-3 text-sm text-muted">No matches for “{query.trim()}”.</p>
          )}
          {Object.entries(groups).map(([group, items]) => (
            <div key={group} className="mb-1">
              <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-subtle">{group}</p>
              {items.map((item) => {
                const index = flat.indexOf(item);
                return (
                  <button
                    key={item.href + item.label}
                    type="button"
                    role="option"
                    aria-selected={index === active}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => go(item.href)}
                    className={cn(
                      'block w-full rounded-lg px-2 py-1.5 text-left',
                      index === active ? 'bg-elevated' : 'hover:bg-elevated',
                    )}
                  >
                    <span className="block truncate text-sm text-foreground">{highlight(item.label, tokens)}</span>
                    <span className="block truncate text-xs text-muted">{highlight(item.detail, tokens)}</span>
                  </button>
                );
              })}
            </div>
          ))}
          {query.trim() && (
            <button
              type="button"
              onClick={seeAll}
              className="mt-1 w-full rounded-lg px-2 py-2 text-left text-sm font-medium text-foreground hover:bg-elevated"
            >
              See all results for “{query.trim()}”
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function rank(hit: Hit, query: string) {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const label = hit.label.toLowerCase();
  const detail = hit.detail.toLowerCase();
  let score = 0;
  for (const token of tokens) {
    const word = token.replace(/^@/, '');
    if (!word) continue;
    if (label === word || label === `@${word}`) score += 12;
    else if (label.startsWith(word) || label.startsWith(`@${word}`)) score += 8;
    else if (label.includes(word)) score += 4;
    if (detail.includes(word)) score += 2;
  }
  if (query.trim().startsWith('@') && hit.group === 'People') score += 3;
  return score;
}

function highlight(text: string, tokens: string[]) {
  const words = tokens.map((token) => token.replace(/^@/, '')).filter((token) => token.length > 0);
  if (!words.length) return text;
  const pattern = new RegExp(`(${words.map(escapeRegExp).join('|')})`, 'ig');
  const parts = text.split(pattern);
  return parts.map((part, index) =>
    words.some((word) => part.toLowerCase() === word.toLowerCase()) ? (
      <mark key={index} className="bg-transparent font-semibold text-[var(--lavender-fg)]">
        {part}
      </mark>
    ) : (
      <span key={index}>{part}</span>
    ),
  );
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
