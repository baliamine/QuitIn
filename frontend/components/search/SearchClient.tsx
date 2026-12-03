'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { Badge, EmptyState } from '@/components/ui/Feedback';
import { Input } from '@/components/ui/Input';
import { JobCard } from '@/components/jobs/JobCard';
import { UserCard } from '@/components/users/UserCard';
import { PostCard } from '@/components/feed/PostCard';
import { jobsService, postsService, usersService } from '@/lib/services';
import { useAuth } from '@/hooks/useAuth';
import { cn, timeAgo } from '@/lib/utils';
import type { Job, Post, User } from '@/types';

export type SearchTab = 'all' | 'people' | 'companies' | 'jobs' | 'posts';

const TABS: { value: SearchTab; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'people', label: 'People' },
  { value: 'companies', label: 'Companies' },
  { value: 'jobs', label: 'Jobs' },
  { value: 'posts', label: 'Posts' },
];

const PLACEHOLDERS: Record<SearchTab, string> = {
  all: 'Search people, companies, jobs and posts…',
  people: 'Search people by name, skill or headline…',
  companies: 'Search companies by name, industry or location…',
  jobs: 'Search jobs by title, company or keyword…',
  posts: 'Search posts…',
};

export function isSearchTab(value: string | null): value is SearchTab {
  return TABS.some((tab) => tab.value === value);
}

function emptyResults() {
  return { people: [] as User[], companies: [] as User[], jobs: [] as Job[], posts: [] as Post[] };
}

function SearchIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" strokeLinecap="round" />
    </svg>
  );
}

function SearchSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Searching">
      {[0, 1, 2, 3].map((item) => (
        <div
          key={item}
          className="animate-pulse rounded-xl border border-border bg-surface p-4"
        >
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 shrink-0 rounded-full bg-elevated" />
            <div className="flex-1 space-y-2">
              <div className="h-3.5 w-36 rounded bg-elevated" />
              <div className="h-3 w-56 rounded bg-elevated" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function ResultSection({
  title,
  count,
  onSeeAll,
  children,
}: {
  title: string;
  count: number;
  onSeeAll: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-foreground">{title}</h2>
          <span className="rounded-full bg-elevated px-2 py-0.5 text-[11px] text-subtle">
            {count}
          </span>
        </div>
        <Button variant="ghost" size="sm" onClick={onSeeAll}>
          See all
        </Button>
      </div>
      {children}
    </section>
  );
}

function CompactJob({ job }: { job: Job }) {
  const companyName = job.company.profile?.company || `@${job.company.username}`;
  return (
    <Link
      href={`/jobs/${job.id}`}
      className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3 transition-colors hover:border-strong"
    >
      <Avatar src={job.company.profile?.avatarUrl} name={companyName} size="sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-foreground">{job.title}</p>
        <p className="truncate text-xs text-muted">
          {companyName} · {job.location}
        </p>
      </div>
      <div className="hidden shrink-0 text-right sm:block">
        <Badge>{job.type.replace('_', ' ').toLowerCase()}</Badge>
        <p className="mt-1 text-[11px] text-subtle">{timeAgo(job.createdAt)}</p>
      </div>
    </Link>
  );
}

export function SearchClient({
  initialQuery,
  initialTab,
}: {
  initialQuery: string;
  initialTab: SearchTab;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();

  const [query, setQuery] = useState(initialQuery);
  const [tab, setTab] = useState<SearchTab>(initialTab);
  const [results, setResults] = useState(emptyResults);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  const runSearch = useCallback(async (rawQuery: string, activeTab: SearchTab) => {
    const q = rawQuery.trim();
    const requestId = ++requestRef.current;

    if (!q) {
      setQuery('');
      setResults(emptyResults());
      setSearched(false);
      setLoading(false);
      setError(null);
      return;
    }

    setSearched(true);
    setLoading(true);
    setError(null);

    try {
      let next = emptyResults();

      if (activeTab === 'all') {
        const [people, companies, jobs, posts] = await Promise.all([
          usersService.search(q, 8, 'JOBSEEKER'),
          usersService.search(q, 8, 'COMPANY'),
          jobsService.list({ q, take: 6 }),
          postsService.search(q),
        ]);
        next = {
          people: people.users,
          companies: companies.users,
          jobs: jobs.jobs,
          posts: posts.posts,
        };
      } else if (activeTab === 'people' || activeTab === 'companies') {
        const res = await usersService.search(
          q,
          20,
          activeTab === 'people' ? 'JOBSEEKER' : 'COMPANY',
        );
        next = {
          ...next,
          [activeTab]: res.users,
        };
      } else if (activeTab === 'jobs') {
        const res = await jobsService.list({ q, take: 20 });
        next = { ...next, jobs: res.jobs };
      } else {
        const res = await postsService.search(q);
        next = { ...next, posts: res.posts };
      }

      if (requestRef.current === requestId) setResults(next);
    } catch (err) {
      if (requestRef.current === requestId) {
        setResults(emptyResults());
        setError(err instanceof Error ? err.message : 'Search is unavailable right now');
      }
    } finally {
      if (requestRef.current === requestId) setLoading(false);
    }
  }, []);

  // React to URL changes (including links with a preset search).
  useEffect(() => {
    const q = searchParams.get('q') ?? '';
    const urlTab = searchParams.get('tab');
    const nextTab = isSearchTab(urlTab) ? urlTab : initialTab;
    setQuery(q);
    setTab(nextTab);
    if (q.trim()) {
      void runSearch(q, nextTab);
    } else {
      requestRef.current += 1;
      setResults(emptyResults());
      setSearched(false);
      setLoading(false);
      setError(null);
    }
  }, [searchParams, initialTab, runSearch]);

  function navigate(nextQuery: string, nextTab: SearchTab) {
    const params = new URLSearchParams();
    if (nextQuery.trim()) params.set('q', nextQuery.trim());
    params.set('tab', nextTab);
    router.push(`/search?${params.toString()}`);
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    navigate(query, tab);
  }

  function switchTab(next: SearchTab) {
    setTab(next);
    navigate(query, next);
  }

  function handleFollowChange(username: string, state: { following: boolean; requested: boolean }) {
    setResults((prev) => ({
      ...prev,
      people: prev.people.map((u) =>
        u.username === username ? { ...u, isFollowing: state.following, isRequested: state.requested } : u,
      ),
      companies: prev.companies.map((u) =>
        u.username === username ? { ...u, isFollowing: state.following, isRequested: state.requested } : u,
      ),
    }));
  }

  const total =
    results.people.length + results.companies.length + results.jobs.length + results.posts.length;
  const hasResults = total > 0;
  const isCompany = user?.role === 'COMPANY';

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-accent">Discover</p>
        <h1 className="mt-1 text-2xl font-bold text-foreground">Search QUITIN</h1>
        <p className="mt-1 text-sm text-muted">
          {isCompany
            ? 'Find candidates, companies, open roles and conversations.'
            : 'Find people, companies, jobs and posts across the network.'}
        </p>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
          <Input
            name="q"
            aria-label="Search QUITIN"
            placeholder={PLACEHOLDERS[tab]}
            className="pl-9"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <Button type="submit" className="sm:w-28">
          Search
        </Button>
      </form>

      <div className="-mx-1 flex gap-1 overflow-x-auto border-b border-border px-1">
        {TABS.map((item) => {
          const count =
            item.value === 'all'
              ? total
              : item.value === 'people'
                ? results.people.length
                : item.value === 'companies'
                  ? results.companies.length
                  : item.value === 'jobs'
                    ? results.jobs.length
                    : results.posts.length;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => switchTab(item.value)}
              className={cn(
                'shrink-0 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors sm:px-4',
                tab === item.value
                  ? 'border-accent text-foreground'
                  : 'border-transparent text-subtle hover:text-foreground',
              )}
            >
              {item.label}
              {searched && !loading && count > 0 && (
                <span className="ml-1.5 rounded-full bg-elevated px-1.5 py-0.5 text-[10px] text-muted">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-danger/30 bg-danger/5 px-5 py-10 text-center"
        >
          <p className="text-sm font-medium text-foreground">Search could not be completed</p>
          <p className="mt-1 text-sm text-muted">{error}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-4"
            onClick={() => void runSearch(query, tab)}
          >
            Try again
          </Button>
        </div>
      ) : loading ? (
        <SearchSkeleton />
      ) : !searched ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-elevated text-subtle">
            <SearchIcon className="h-6 w-6" />
          </div>
          <p className="mt-4 text-sm font-medium text-foreground">Search the whole network</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-subtle">
            Try a name, skill, company, job title or keyword. Results are grouped so you can move
            from people to opportunities quickly.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {TABS.filter((item) => item.value !== 'all').map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => switchTab(item.value)}
                className="rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:border-strong hover:text-foreground"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      ) : !hasResults ? (
        <EmptyState
          title="No results found"
          description={`Nothing matched "${query.trim()}". Try a broader keyword or another category.`}
        />
      ) : tab === 'all' ? (
        <div className="space-y-7">
          {results.people.length > 0 && (
            <ResultSection
              title="People"
              count={results.people.length}
              onSeeAll={() => switchTab('people')}
            >
              <div className="space-y-2">
                {results.people.slice(0, 3).map((result) => (
                  <UserCard key={result.id} user={result} currentUsername={user?.username} onFollowChange={handleFollowChange} />
                ))}
              </div>
            </ResultSection>
          )}

          {results.companies.length > 0 && (
            <ResultSection
              title="Companies"
              count={results.companies.length}
              onSeeAll={() => switchTab('companies')}
            >
              <div className="space-y-2">
                {results.companies.slice(0, 3).map((result) => (
                  <UserCard key={result.id} user={result} currentUsername={user?.username} onFollowChange={handleFollowChange} />
                ))}
              </div>
            </ResultSection>
          )}

          {results.jobs.length > 0 && (
            <ResultSection
              title="Jobs"
              count={results.jobs.length}
              onSeeAll={() => switchTab('jobs')}
            >
              <div className="space-y-2">
                {results.jobs.slice(0, 3).map((job) => (
                  <CompactJob key={job.id} job={job} />
                ))}
              </div>
            </ResultSection>
          )}

          {results.posts.length > 0 && (
            <ResultSection
              title="Posts"
              count={results.posts.length}
              onSeeAll={() => switchTab('posts')}
            >
              <div className="space-y-3">
                {results.posts.slice(0, 2).map((post) => (
                  <PostCard key={post.id} post={post} />
                ))}
              </div>
            </ResultSection>
          )}
        </div>
      ) : tab === 'people' || tab === 'companies' ? (
        <div className="space-y-2">
          {(tab === 'people' ? results.people : results.companies).map((result) => (
            <UserCard key={result.id} user={result} currentUsername={user?.username} onFollowChange={handleFollowChange} />
          ))}
        </div>
      ) : tab === 'jobs' ? (
        <div className="space-y-3">
          {results.jobs.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {results.posts.map((post) => (
            <PostCard key={post.id} post={post} />
          ))}
        </div>
      )}
    </div>
  );
}
