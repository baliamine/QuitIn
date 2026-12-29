'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Avatar } from '@/components/ui/Avatar';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Badge, EmptyState } from '@/components/ui/Feedback';
import { Input } from '@/components/ui/Input';
import { letterPlain } from '@/components/jobs/CoverLetterEditor';
import { JobCard } from '@/components/jobs/JobCard';
import { APPLICATION_LABELS, STATUS_CHIP } from '@/lib/applicationStatus';
import { useAuth } from '@/hooks/useAuth';
import { useLocale } from '@/components/i18n/LocaleProvider';
import { jobsService } from '@/lib/services';
import { cn, timeAgo } from '@/lib/utils';
import type { ApplicationStatus, Job, JobApplication, JobType } from '@/types';

type Tab = 'browse' | 'postings' | 'applications';
type JobSort = 'newest' | 'oldest' | 'salary' | 'applicants';

const TYPES: { value: JobType | ''; label: string }[] = [
  { value: '', label: 'All types' },
  { value: 'FULL_TIME', label: 'Full-time' },
  { value: 'PART_TIME', label: 'Part-time' },
  { value: 'CONTRACT', label: 'Contract' },
  { value: 'INTERNSHIP', label: 'Internship' },
];

const SORTS: { value: JobSort; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'salary', label: 'Highest salary' },
  { value: 'applicants', label: 'Most applicants' },
];

const APPLICATION_STATUSES: { value: ApplicationStatus | ''; label: string }[] = [
  { value: '', label: 'All statuses' },
  { value: 'DRAFT', label: APPLICATION_LABELS.DRAFT },
  { value: 'PENDING', label: APPLICATION_LABELS.PENDING },
  { value: 'REVIEWED', label: APPLICATION_LABELS.REVIEWED },
  { value: 'SHORTLISTED', label: APPLICATION_LABELS.SHORTLISTED },
  { value: 'INTERVIEW', label: APPLICATION_LABELS.INTERVIEW },
  { value: 'INTERVIEW_COMPLETED', label: APPLICATION_LABELS.INTERVIEW_COMPLETED },
  { value: 'ACCEPTED', label: APPLICATION_LABELS.ACCEPTED },
  { value: 'HIRED', label: APPLICATION_LABELS.HIRED },
  { value: 'REJECTED', label: APPLICATION_LABELS.REJECTED },
  { value: 'WITHDRAWN', label: APPLICATION_LABELS.WITHDRAWN },
];

const STATUS_STYLES = STATUS_CHIP;

const selectClass =
  'h-10 w-full rounded-lg border border-border bg-elevated px-3 text-sm text-foreground transition-colors hover:border-strong focus:outline-none focus:ring-2 focus:ring-accent/60';

function SearchIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" strokeLinecap="round" />
    </svg>
  );
}

function PinIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <path d="M12 21s7-5.6 7-11a7 7 0 1 0-14 0c0 5.4 7 11 7 11Z" strokeLinejoin="round" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

function BriefcaseIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} {...props}>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" strokeLinecap="round" />
      <path d="M3 12h18" />
    </svg>
  );
}

function JobSkeleton() {
  return (
    <div className="animate-pulse rounded-xl border border-border bg-surface p-4 sm:p-5">
      <div className="flex items-start gap-4">
        <div className="h-11 w-11 shrink-0 rounded-full bg-elevated" />
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="h-4 w-44 rounded bg-elevated" />
              <div className="h-3 w-28 rounded bg-elevated" />
            </div>
            <div className="h-3 w-12 rounded bg-elevated" />
          </div>
          <div className="h-3 w-56 rounded bg-elevated" />
          <div className="space-y-2">
            <div className="h-3 w-full rounded bg-elevated" />
            <div className="h-3 w-4/5 rounded bg-elevated" />
          </div>
          <div className="h-8 w-40 rounded bg-elevated" />
        </div>
      </div>
    </div>
  );
}

function ApplicationCard({ application }: { application: JobApplication }) {
  const { t } = useLocale();
  const job = application.job;
  const companyName =
    job?.company.profile?.company ||
    (job?.company.username ? `@${job.company.username}` : 'Company');
  const reviewed = application.status !== 'PENDING' && application.status !== 'DRAFT';

  return (
    <article className="rounded-xl border border-border bg-surface p-4 transition-colors hover:border-strong">
      <div className="flex items-start gap-3">
        <Link
          href={job ? `/profile/${job.company.username}` : '#'}
          className="shrink-0"
          aria-label={companyName}
        >
          <Avatar src={job?.company.profile?.avatarUrl} name={companyName} size="md" />
        </Link>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Link
                href={job ? `/jobs/${job.id}` : '#'}
                className="block truncate text-sm font-semibold text-foreground hover:text-accent"
              >
                {job?.title ?? 'Job removed'}
              </Link>
              <p className="mt-0.5 truncate text-xs text-muted">
                {companyName} · applied {timeAgo(application.createdAt)}
              </p>
            </div>
            <Badge className={STATUS_STYLES[application.status]}>
              {t.status[application.status]}
            </Badge>
          </div>

          {application.coverLetter && (
            <p className="mt-3 line-clamp-2 text-sm text-muted">{letterPlain(application.coverLetter)}</p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3 text-xs">
            <span className="status-chip status-submitted rounded-full px-2 py-0.5">Submitted</span>
            <span className={`status-chip rounded-full px-2 py-0.5 ${reviewed ? 'status-viewed' : 'status-draft'}`}>
              Viewed
            </span>
            <span className={`rounded-full px-2 py-0.5 ${STATUS_STYLES[application.status]}`}>
              {t.status[application.status]}
            </span>

            <span className="ml-auto flex items-center gap-3">
              <Link href={`/applications/${application.id}`} className="font-medium text-accent hover:underline">
                Details
              </Link>
              {job && (
                <Link
                  href={`/messages?to=${encodeURIComponent(job.company.username)}`}
                  className="font-medium text-accent hover:underline"
                >
                  Message
                </Link>
              )}
              {job && (
                <Link href={`/jobs/${job.id}`} className="font-medium text-foreground hover:underline">
                  View role
                </Link>
              )}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}

export default function JobsPage() {
  const { user } = useAuth();
  const { t } = useLocale();
  const isCompany = user?.role === 'COMPANY';
  const [tab, setTab] = useState<Tab>('browse');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobsTotal, setJobsTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [filters, setFilters] = useState({ q: '', location: '' });
  const [debouncedFilters, setDebouncedFilters] = useState(filters);
  const [type, setType] = useState<JobType | ''>('');
  const [sort, setSort] = useState<JobSort>('newest');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [postingQuery, setPostingQuery] = useState('');
  const [postingStatus, setPostingStatus] = useState<'ALL' | 'OPEN' | 'CLOSED'>('ALL');
  const [applicationQuery, setApplicationQuery] = useState('');
  const [applicationStatus, setApplicationStatus] = useState<ApplicationStatus | ''>('');

  const tabs = useMemo<Tab[]>(
    () => (isCompany ? ['browse', 'postings'] : ['browse', 'applications']),
    [isCompany],
  );

  useEffect(() => {
    if (!tabs.includes(tab)) setTab('browse');
  }, [tabs, tab]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get('q') ?? '';
    const location = params.get('location') ?? '';
    if (q || location) setFilters({ q, location });
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedFilters(filters), 350);
    return () => window.clearTimeout(timer);
  }, [filters]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        if (tab === 'postings') {
          const res = await jobsService.mine();
          if (!cancelled) {
            setJobs(res.jobs);
            setApplications([]);
          }
        } else if (tab === 'applications') {
          const res = await jobsService.myApplications();
          if (!cancelled) {
            setApplications(res.applications);
            setJobs([]);
          }
        } else {
          const res = await jobsService.list({
            q: debouncedFilters.q.trim() || undefined,
            location: debouncedFilters.location.trim() || undefined,
            type: type || undefined,
            sort,
            take: 20,
            skip: 0,
          });
          if (!cancelled) {
            setJobs(res.jobs);
            setJobsTotal(res.total);
            setApplications([]);
          }
        }
      } catch (err) {
        if (!cancelled) {
          setJobs([]);
          setApplications([]);
          setError(err instanceof Error ? err.message : 'Could not load jobs');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [tab, debouncedFilters, type, sort, refreshKey]);

  const activeFilterCount = [filters.q, filters.location, type].filter(Boolean).length;

  const visiblePostings = useMemo(() => {
    const query = postingQuery.trim().toLowerCase();
    return jobs.filter((job) => {
      if (postingStatus !== 'ALL' && job.status !== postingStatus) return false;
      if (!query) return true;
      return [job.title, job.description, job.location, job.company.profile?.company ?? '']
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  }, [jobs, postingQuery, postingStatus]);

  const visibleApplications = useMemo(() => {
    const query = applicationQuery.trim().toLowerCase();
    return applications.filter((application) => {
      if (applicationStatus && application.status !== applicationStatus) return false;
      if (!query) return true;
      return [
        application.job?.title ?? '',
        application.job?.company.username ?? '',
        application.job?.company.profile?.company ?? '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  }, [applications, applicationQuery, applicationStatus]);

  const postingStats = useMemo(
    () => ({
      total: jobs.length,
      open: jobs.filter((job) => job.status === 'OPEN').length,
      applicants: jobs.reduce((sum, job) => sum + (job._count?.applications ?? 0), 0),
    }),
    [jobs],
  );

  function resetBrowseFilters() {
    setFilters({ q: '', location: '' });
    setDebouncedFilters({ q: '', location: '' });
    setType('');
    setSort('newest');
  }

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">{t.jobs.kicker}</p>
          <h1 className="mt-1 text-2xl font-bold text-foreground">{t.jobs.title}</h1>
          <p className="mt-1 text-sm text-muted">{isCompany ? t.jobs.companyLead : t.jobs.seekerLead}</p>
        </div>
        {isCompany && (
          <Link href="/jobs/new" className={buttonClasses('primary', 'md', 'shrink-0')}>
            {t.jobs.post}
          </Link>
        )}
      </div>

      <div className="flex gap-1 border-b border-border">
        {tabs.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setTab(item)}
            className={cn(
              'relative border-b-2 px-3 py-2.5 text-sm font-medium capitalize transition-colors sm:px-4',
              tab === item
                ? 'border-accent text-foreground'
                : 'border-transparent text-muted hover:text-foreground',
            )}
          >
            {item === 'browse' ? t.jobs.browse : item === 'postings' ? t.jobs.postings : t.jobs.mine}
            {item === 'applications' && applications.length > 0 && (
              <span className="ml-1.5 rounded-full bg-elevated px-1.5 py-0.5 text-[10px] text-muted">
                {applications.length}
              </span>
            )}
            {item === 'postings' && jobs.length > 0 && (
              <span className="ml-1.5 rounded-full bg-elevated px-1.5 py-0.5 text-[10px] text-muted">
                {jobs.length}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === 'browse' && (
        <div className="rounded-xl border border-border bg-surface p-3 sm:p-4">
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_160px_170px]">
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
              <Input
                name="q"
                aria-label={t.jobs.keyword}
                placeholder={t.jobs.keyword}
                className="pl-9"
                value={filters.q}
                onChange={(event) => setFilters((current) => ({ ...current, q: event.target.value }))}
              />
            </div>
            <div className="relative">
              <PinIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
              <Input
                name="location"
                aria-label={t.jobs.location}
                placeholder={t.jobs.location}
                className="pl-9"
                value={filters.location}
                onChange={(event) =>
                  setFilters((current) => ({ ...current, location: event.target.value }))
                }
              />
            </div>
            <select
              aria-label={t.jobs.type}
              value={type}
              onChange={(event) => setType(event.target.value as JobType | '')}
              className={selectClass}
            >
              {TYPES.map((option) => (
                <option key={option.value || 'all'} value={option.value}>
                  {option.value ? t.jobType[option.value] : t.jobType.all}
                </option>
              ))}
            </select>
            <select
              aria-label={t.jobs.sort}
              value={sort}
              onChange={(event) => setSort(event.target.value as JobSort)}
              className={selectClass}
            >
              {SORTS.map((option) => (
                <option key={option.value} value={option.value}>
                  {t.jobs[option.value]}
                </option>
              ))}
            </select>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-subtle">
              {loading ? t.jobs.searching : t.jobs.found(jobsTotal || jobs.length)}
            </p>
            {activeFilterCount > 0 && (
              <Button variant="ghost" size="sm" onClick={resetBrowseFilters}>
                {t.jobs.clearFilters(activeFilterCount)}
              </Button>
            )}
          </div>
        </div>
      )}

      {tab === 'postings' && !loading && !error && (
        <>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            {[
              { label: 'Total postings', value: postingStats.total },
              { label: 'Open roles', value: postingStats.open },
              { label: 'Applicants', value: postingStats.applicants },
            ].map((stat) => (
              <div key={stat.label} className="rounded-xl border border-border bg-surface px-3 py-3">
                <p className="text-lg font-semibold text-foreground">{stat.value}</p>
                <p className="truncate text-[11px] text-subtle sm:text-xs">{stat.label}</p>
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-3 sm:flex-row sm:items-center sm:p-4">
            <div className="relative flex-1">
              <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
              <Input
                name="posting-q"
                aria-label="Search your postings"
                placeholder="Search your postings"
                className="pl-9"
                value={postingQuery}
                onChange={(event) => setPostingQuery(event.target.value)}
              />
            </div>
            <select
              aria-label="Posting status"
              value={postingStatus}
              onChange={(event) =>
                setPostingStatus(event.target.value as 'ALL' | 'OPEN' | 'CLOSED')
              }
              className={cn(selectClass, 'sm:w-44')}
            >
              <option value="ALL">All statuses</option>
              <option value="OPEN">Open</option>
              <option value="CLOSED">Closed</option>
            </select>
          </div>
        </>
      )}

      {tab === 'applications' && !loading && !error && (
        <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-3 sm:flex-row sm:items-center sm:p-4">
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <Input
              name="application-q"
              aria-label="Search applications"
              placeholder="Search by role or company"
              className="pl-9"
              value={applicationQuery}
              onChange={(event) => setApplicationQuery(event.target.value)}
            />
          </div>
          <select
            aria-label={t.applications.filter}
            value={applicationStatus}
            onChange={(event) =>
              setApplicationStatus(event.target.value as ApplicationStatus | '')
            }
            className={cn(selectClass, 'sm:w-44')}
          >
            {APPLICATION_STATUSES.map((option) => (
              <option key={option.value || 'all'} value={option.value}>
                {option.value ? t.status[option.value] : t.jobs.allStatuses}
              </option>
            ))}
          </select>
        </div>
      )}

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-danger/30 bg-danger/5 px-5 py-8 text-center"
        >
          <p className="text-sm font-medium text-foreground">Could not load jobs</p>
          <p className="mt-1 text-sm text-muted">{error}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-4"
            onClick={() => setRefreshKey((key) => key + 1)}
          >
            Try again
          </Button>
        </div>
      ) : loading ? (
        <div className="space-y-3" aria-busy="true" aria-label="Loading jobs">
          {[0, 1, 2].map((item) => (
            <JobSkeleton key={item} />
          ))}
        </div>
      ) : tab === 'applications' ? (
        applications.length === 0 ? (
          <EmptyState
            icon={<BriefcaseIcon className="h-8 w-8" />}
            title="No applications yet"
            description="Browse open roles and apply to see your progress here."
          />
        ) : visibleApplications.length === 0 ? (
          <EmptyState
            title="No applications match these filters"
            description="Try another search or status filter."
          />
        ) : (
          <div className="space-y-3">
            {visibleApplications.map((application) => (
              <ApplicationCard key={application.id} application={application} />
            ))}
          </div>
        )
      ) : tab === 'postings' ? (
        jobs.length === 0 ? (
          <EmptyState
            icon={<BriefcaseIcon className="h-8 w-8" />}
            title="No job postings yet"
            description="Post your first role to start receiving applications."
          />
        ) : visiblePostings.length === 0 ? (
          <EmptyState
            title="No postings match these filters"
            description="Try another search or status filter."
          />
        ) : (
          <div className="space-y-3">
            {visiblePostings.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </div>
        )
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={<BriefcaseIcon className="h-8 w-8" />}
          title="No jobs found"
          description={
            activeFilterCount > 0
              ? 'Try a different keyword, location or job type.'
              : 'There are no open roles right now. Check back soon.'
          }
        />
      ) : (
        <div className="space-y-3">
          {jobs.map((job) => (
            <JobCard key={job.id} job={job} />
          ))}
          {jobs.length < jobsTotal && (
            <div className="flex justify-center pt-2">
              <Button
                variant="secondary"
                loading={loadingMore}
                onClick={() => {
                  setLoadingMore(true);
                  void jobsService
                    .list({
                      q: debouncedFilters.q.trim() || undefined,
                      location: debouncedFilters.location.trim() || undefined,
                      type: type || undefined,
                      sort,
                      take: 20,
                      skip: jobs.length,
                    })
                    .then((res) => {
                      setJobs((current) => [...current, ...res.jobs]);
                      setJobsTotal(res.total);
                    })
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load more jobs'))
                    .finally(() => setLoadingMore(false));
                }}
              >
                Load more
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
