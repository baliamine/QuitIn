'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Avatar } from '@/components/ui/Avatar';
import { buttonClasses } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';
import { JobsIllustration } from '@/components/ui/Illustrations';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/Toast';
import { JOB_TYPE_LABELS, salaryLabel } from '@/components/jobs/JobCard';
import { useAuth } from '@/hooks/useAuth';
import { recruitmentService } from '@/lib/services';
import { timeAgo } from '@/lib/utils';
import type { Job, JobType } from '@/types';

const NOTES_KEY = 'quitin-saved-notes';

type SavedJob = Job & { savedAt?: string };
type Candidate = {
  id: string;
  username: string;
  profile: { avatarUrl: string | null; headline: string | null; location: string | null } | null;
};

export default function SavedPage() {
  const { user, loading: authLoading } = useAuth();
  const company = user?.role === 'COMPANY';
  if (authLoading) return <Skeleton className="h-40" />;
  if (company) return <SavedCandidates />;
  return <SavedJobs />;
}

function SavedJobs() {
  const toast = useToast();
  const [jobs, setJobs] = useState<SavedJob[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'OPEN' | 'CLOSED' | JobType>('ALL');
  const [sort, setSort] = useState<'recent' | 'salary' | 'title'>('recent');
  const [selected, setSelected] = useState<string[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [openNote, setOpenNote] = useState<string | null>(null);

  useEffect(() => {
    recruitmentService
      .savedJobs()
      .then((res) => setJobs(res.jobs))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load saved jobs'))
      .finally(() => setLoading(false));
    try {
      setNotes(JSON.parse(localStorage.getItem(NOTES_KEY) || '{}') as Record<string, string>);
    } catch {
      setNotes({});
    }
  }, []);

  function remember(next: Record<string, string>) {
    setNotes(next);
    try {
      localStorage.setItem(NOTES_KEY, JSON.stringify(next));
    } catch {
      // The note still shows for this visit when storage is blocked.
    }
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = jobs.filter((job) => {
      if (filter === 'OPEN' || filter === 'CLOSED') return job.status === filter;
      if (filter !== 'ALL' && job.type !== filter) return false;
      if (!q) return true;
      const companyName = job.company.profile?.company || job.company.username;
      return `${job.title} ${companyName} ${job.location} ${notes[job.id] || ''}`.toLowerCase().includes(q);
    });
    return filtered.sort((a, b) => {
      if (sort === 'title') return a.title.localeCompare(b.title);
      if (sort === 'salary') return (b.salaryMax ?? b.salaryMin ?? 0) - (a.salaryMax ?? a.salaryMin ?? 0);
      return new Date(b.savedAt || b.createdAt).getTime() - new Date(a.savedAt || a.createdAt).getTime();
    });
  }, [jobs, query, filter, sort, notes]);

  const compared = jobs.filter((job) => selected.includes(job.id)).slice(0, 3);
  const openCount = jobs.filter((job) => job.status === 'OPEN').length;

  async function unsave(jobId: string) {
    const previous = jobs;
    setJobs((current) => current.filter((job) => job.id !== jobId));
    setSelected((current) => current.filter((id) => id !== jobId));
    try {
      await recruitmentService.unsaveJob(jobId);
      toast.success('Removed from saved jobs');
    } catch (err) {
      setJobs(previous);
      toast.error(err instanceof Error ? err.message : 'Could not remove this job');
    }
  }

  async function clearClosed() {
    const closed = jobs.filter((job) => job.status === 'CLOSED');
    if (!closed.length) return;
    if (!window.confirm(`Remove ${closed.length} closed role${closed.length === 1 ? '' : 's'} from saved jobs?`)) return;
    for (const job of closed) {
      await unsave(job.id);
    }
  }

  if (loading) return <Skeleton className="h-40" />;
  if (error) return <EmptyState title="Could not load saved jobs" description={error} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 sm:flex-row sm:items-center">
        <JobsIllustration className="hidden h-20 w-28 shrink-0 sm:block" />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold text-foreground">Saved jobs</h1>
          <p className="mt-1 text-sm text-muted">
            {jobs.length} saved · {openCount} still open. Notes stay on this device.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/jobs" className={buttonClasses('secondary', 'sm')}>
            Browse jobs
          </Link>
          {jobs.some((job) => job.status === 'CLOSED') && (
            <button type="button" className={buttonClasses('ghost', 'sm')} onClick={() => void clearClosed()}>
              Remove closed
            </button>
          )}
        </div>
      </div>

      {jobs.length === 0 ? (
        <EmptyState
          title="No saved jobs"
          description="Save a role from its page. It will stay here so you can compare it and apply later."
          icon={<JobsIllustration />}
          action={
            <Link href="/jobs" className={buttonClasses('primary', 'sm')}>
              Browse jobs
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search title, company, location, or note"
              aria-label="Search saved jobs"
              className="h-10 rounded-xl border border-border bg-surface px-3 text-sm focus-ring"
            />
            <select
              aria-label="Filter saved jobs"
              value={filter}
              onChange={(event) => setFilter(event.target.value as typeof filter)}
              className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
            >
              <option value="ALL">All roles</option>
              <option value="OPEN">Open</option>
              <option value="CLOSED">Closed</option>
              <option value="FULL_TIME">Full-time</option>
              <option value="PART_TIME">Part-time</option>
              <option value="CONTRACT">Contract</option>
              <option value="INTERNSHIP">Internship</option>
            </select>
            <select
              aria-label="Sort saved jobs"
              value={sort}
              onChange={(event) => setSort(event.target.value as typeof sort)}
              className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
            >
              <option value="recent">Recently saved</option>
              <option value="salary">Highest pay</option>
              <option value="title">Title</option>
            </select>
          </div>

          {compared.length >= 2 && (
            <section className="overflow-x-auto rounded-2xl border border-border bg-surface">
              <div className="flex items-center justify-between px-4 py-3">
                <h2 className="text-sm font-semibold text-foreground">Compare {compared.length}</h2>
                <button type="button" className="text-xs text-muted underline" onClick={() => setSelected([])}>
                  Clear
                </button>
              </div>
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr>
                    <th className="px-4 py-2 text-xs font-medium text-subtle"> </th>
                    {compared.map((job) => (
                      <th key={job.id} className="px-4 py-2 font-medium text-foreground">
                        {job.title}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <CompareRow label="Company" values={compared.map((job) => job.company.profile?.company || `@${job.company.username}`)} />
                  <CompareRow label="Location" values={compared.map((job) => job.location)} />
                  <CompareRow label="Type" values={compared.map((job) => JOB_TYPE_LABELS[job.type])} />
                  <CompareRow label="Pay" values={compared.map((job) => salaryLabel(job) || 'Not listed')} />
                  <CompareRow label="Status" values={compared.map((job) => (job.status === 'OPEN' ? 'Open' : 'Closed'))} />
                </tbody>
              </table>
            </section>
          )}

          {visible.length === 0 ? (
            <EmptyState title="Nothing matches" description="Try another search or filter." />
          ) : (
            <ul className="space-y-3">
              {visible.map((job) => {
                const companyName = job.company.profile?.company || `@${job.company.username}`;
                const salary = salaryLabel(job);
                const applied = job.myApplication && job.myApplication.status !== 'WITHDRAWN';
                return (
                  <li key={job.id} className="rounded-2xl border border-border bg-surface p-4">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={selected.includes(job.id)}
                        aria-label={`Compare ${job.title}`}
                        onChange={() =>
                          setSelected((current) =>
                            current.includes(job.id)
                              ? current.filter((id) => id !== job.id)
                              : current.length >= 3
                                ? current
                                : [...current, job.id],
                          )
                        }
                      />
                      <Link href={`/profile/${job.company.username}`} className="shrink-0" aria-label={companyName}>
                        <Avatar src={job.company.profile?.avatarUrl} name={companyName} size="md" />
                      </Link>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <Link href={`/jobs/${job.id}`} className="font-semibold text-foreground hover:underline">
                              {job.title}
                            </Link>
                            <p className="text-sm text-muted">
                              {companyName} · {job.location}
                            </p>
                          </div>
                          <span className="text-xs text-subtle">Saved {timeAgo(job.savedAt || job.createdAt)}</span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <StatusBadge kind="job" status={job.status} />
                          <span className="status-viewed rounded-full px-2.5 py-0.5 text-xs font-semibold">
                            {JOB_TYPE_LABELS[job.type]}
                          </span>
                          {salary && (
                            <span className="status-offer rounded-full px-2.5 py-0.5 text-xs font-semibold">{salary}</span>
                          )}
                          {applied && job.myApplication && (
                            <StatusBadge kind="application" status={job.myApplication.status} />
                          )}
                        </div>
                        <p className="mt-3 line-clamp-2 text-sm text-muted">{job.description}</p>
                        {openNote === job.id && (
                          <textarea
                            value={notes[job.id] || ''}
                            aria-label={`Note for ${job.title}`}
                            placeholder="Why this role is worth another look"
                            rows={3}
                            className="mt-3 w-full rounded-xl border border-border bg-elevated px-3 py-2 text-sm"
                            onChange={(event) => remember({ ...notes, [job.id]: event.target.value })}
                          />
                        )}
                        {openNote !== job.id && notes[job.id] && (
                          <p className="mt-3 rounded-xl bg-[var(--peach-bg)] px-3 py-2 text-sm text-[var(--peach-fg)]">
                            {notes[job.id]}
                          </p>
                        )}
                        <div className="mt-3 flex flex-wrap gap-2">
                          {job.status === 'OPEN' && !applied && (
                            <Link href={`/jobs/${job.id}/apply`} className={buttonClasses('primary', 'sm')}>
                              Apply
                            </Link>
                          )}
                          {applied && job.myApplication && (
                            <Link href={`/applications/${job.myApplication.id}`} className={buttonClasses('secondary', 'sm')}>
                              View application
                            </Link>
                          )}
                          <Link href={`/jobs/${job.id}`} className={buttonClasses('secondary', 'sm')}>
                            Open role
                          </Link>
                          <button
                            type="button"
                            className={buttonClasses('ghost', 'sm')}
                            onClick={() => setOpenNote((current) => (current === job.id ? null : job.id))}
                          >
                            {openNote === job.id ? 'Hide note' : 'Note'}
                          </button>
                          <button type="button" className={buttonClasses('ghost', 'sm')} onClick={() => void unsave(job.id)}>
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="text-xs text-subtle">Select up to three roles to compare them.</p>
        </>
      )}
    </div>
  );
}

function CompareRow({ label, values }: { label: string; values: string[] }) {
  return (
    <tr className="border-t border-border">
      <th className="px-4 py-2 text-xs font-medium text-subtle">{label}</th>
      {values.map((value, index) => (
        <td key={`${label}-${index}`} className="px-4 py-2 text-foreground">
          {value}
        </td>
      ))}
    </tr>
  );
}

function SavedCandidates() {
  const toast = useToast();
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  useEffect(() => {
    recruitmentService
      .savedCandidates()
      .then((res) => setCandidates(res.candidates))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load saved candidates'))
      .finally(() => setLoading(false));
  }, []);

  const visible = candidates.filter((candidate) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${candidate.username} ${candidate.profile?.headline || ''} ${candidate.profile?.location || ''}`
      .toLowerCase()
      .includes(q);
  });

  async function unsave(candidateId: string) {
    const previous = candidates;
    setCandidates((current) => current.filter((candidate) => candidate.id !== candidateId));
    try {
      await recruitmentService.unsaveCandidate(candidateId);
      toast.success('Candidate removed');
    } catch (err) {
      setCandidates(previous);
      toast.error(err instanceof Error ? err.message : 'Could not remove this candidate');
    }
  }

  if (loading) return <Skeleton className="h-40" />;
  if (error) return <EmptyState title="Could not load saved candidates" description={error} />;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border bg-surface p-4">
        <h1 className="text-2xl font-semibold text-foreground">Saved candidates</h1>
        <p className="mt-1 text-sm text-muted">{candidates.length} people kept for a later conversation.</p>
      </div>
      {candidates.length > 0 && (
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name, headline, or location"
          aria-label="Search saved candidates"
          className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm focus-ring"
        />
      )}
      {candidates.length === 0 ? (
        <EmptyState
          title="No saved candidates"
          description="Save a candidate from their profile while you are hiring."
          icon={<JobsIllustration />}
        />
      ) : visible.length === 0 ? (
        <EmptyState title="Nothing matches" description="Try another name or location." />
      ) : (
        <ul className="space-y-3">
          {visible.map((candidate) => {
            const name = candidate.profile?.headline || `@${candidate.username}`;
            return (
              <li key={candidate.id} className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-4">
                <Avatar src={candidate.profile?.avatarUrl} name={name} size="md" />
                <div className="min-w-0 flex-1">
                  <Link href={`/profile/${candidate.username}`} className="font-medium text-foreground hover:underline">
                    @{candidate.username}
                  </Link>
                  <p className="truncate text-sm text-muted">{candidate.profile?.headline || 'No headline'}</p>
                  {candidate.profile?.location && <p className="text-xs text-subtle">{candidate.profile.location}</p>}
                </div>
                <Link href={`/messages?to=${encodeURIComponent(candidate.username)}`} className={buttonClasses('secondary', 'sm')}>
                  Message
                </Link>
                <button type="button" className={buttonClasses('ghost', 'sm')} onClick={() => void unsave(candidate.id)}>
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
