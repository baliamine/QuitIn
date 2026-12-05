'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { applicationsService, jobsService, postsService, usersService } from '@/lib/services';
import { cn } from '@/lib/utils';

type Hit = { href: string; label: string; detail: string; group: string };

const RECENT_KEY = 'quitin-recent-search';

export function GlobalSearch() {
  const router = useRouter();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [hits, setHits] = useState<Hit[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [settledQuery, setSettledQuery] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(true);
      }
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    try {
      setRecent(JSON.parse(localStorage.getItem(RECENT_KEY) || '[]') as string[]);
    } catch {
      setRecent([]);
    }
  }, [open]);

  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 2) {
      setHits([]);
      setError(null);
      setSettledQuery('');
      return;
    }
    const timer = window.setTimeout(() => {
      setLoading(true);
      const company = user?.role === 'COMPANY';
      Promise.all([
        usersService.search(q, 5, company ? 'JOBSEEKER' : undefined).catch(() => ({ users: [] })),
        jobsService.list({ q, take: 5 }).catch(() => ({ jobs: [] })),
        postsService.search(q).catch(() => ({ posts: [] })),
        company
          ? applicationsService.pipeline({ q, take: 5 }).catch(() => ({ applications: [] }))
          : applicationsService.mine({ q, take: 5 }).catch(() => ({ applications: [] })),
      ])
        .then(([people, jobs, posts, applications]) => {
          const next: Hit[] = [];
          for (const person of people.users) {
            next.push({
              href: `/profile/${person.username}`,
              label: `@${person.username}`,
              detail: person.profile?.headline || (person.role === 'COMPANY' ? 'Company' : 'Person'),
              group: company ? 'Candidates' : 'People',
            });
          }
          for (const job of jobs.jobs) {
            next.push({
              href: `/jobs/${job.id}`,
              label: job.title,
              detail: job.company.profile?.company || `@${job.company.username}`,
              group: 'Jobs',
            });
          }
          for (const post of posts.posts.slice(0, 4)) {
            next.push({
              href: `/post/${post.id}`,
              label: post.content.replace(/\s+/g, ' ').slice(0, 80) || 'Post',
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
          setHits(next);
          setError(next.length ? null : null);
        })
        .catch(() => setError('Search is unavailable right now.'))
        .finally(() => {
          setLoading(false);
          setSettledQuery(q);
        });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [open, query, user?.role]);

  function go(href: string) {
    const q = query.trim();
    if (q) {
      const next = [q, ...recent.filter((item) => item !== q)].slice(0, 5);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // Recent searches are optional.
      }
    }
    setOpen(false);
    setQuery('');
    router.push(href);
  }

  const groups = hits.reduce<Record<string, Hit[]>>((acc, hit) => {
    acc[hit.group] = acc[hit.group] || [];
    acc[hit.group].push(hit);
    return acc;
  }, {});

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-elevated px-3 text-left text-sm text-subtle hover:border-strong"
      >
        <span aria-hidden>⌕</span>
        <span className="truncate">Search QUITIN</span>
        <kbd className="ml-auto hidden rounded border border-border px-1.5 text-[10px] sm:inline">Ctrl K</kbd>
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[12vh]">
          <button type="button" className="absolute inset-0" aria-label="Close search" onClick={() => setOpen(false)} />
          <div className="relative w-full max-w-xl rounded-xl border border-border bg-surface shadow-[var(--shadow)]">
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Jobs, people, posts, applications"
              aria-label="Search"
              className="h-12 w-full rounded-t-xl bg-transparent px-4 text-sm text-foreground outline-none"
            />
            <div className="max-h-80 overflow-y-auto border-t border-border p-2">
              {loading && <p className="px-2 py-3 text-sm text-muted">Searching…</p>}
              {error && <p className="px-2 py-3 text-sm text-danger">{error}</p>}
              {!loading && query.trim().length < 2 && (
                <div className="space-y-1">
                  <p className="px-2 py-1 text-xs text-subtle">Recent searches</p>
                  {recent.length === 0 && <p className="px-2 py-2 text-sm text-muted">Type at least two characters.</p>}
                  {recent.map((item) => (
                    <button
                      key={item}
                      type="button"
                      className="block w-full rounded-lg px-2 py-1.5 text-left text-sm hover:bg-elevated"
                      onClick={() => setQuery(item)}
                    >
                      {item}
                    </button>
                  ))}
                </div>
              )}
              {!loading && query.trim().length >= 2 && settledQuery === query.trim() && hits.length === 0 && !error && (
                <p className="px-2 py-3 text-sm text-muted">No matches for “{query.trim()}”.</p>
              )}
              {Object.entries(groups).map(([group, items]) => (
                <div key={group} className="mb-2">
                  <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-subtle">{group}</p>
                  {items.map((item) => (
                    <button
                      key={item.href + item.label}
                      type="button"
                      onClick={() => go(item.href)}
                      className={cn('block w-full rounded-lg px-2 py-1.5 text-left hover:bg-elevated')}
                    >
                      <span className="block text-sm text-foreground">{item.label}</span>
                      <span className="block text-xs text-muted">{item.detail}</span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
