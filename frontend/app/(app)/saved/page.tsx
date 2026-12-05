'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';
import { useAuth } from '@/hooks/useAuth';
import { recruitmentService } from '@/lib/services';
import type { Job } from '@/types';

export default function SavedPage() {
  const { user } = useAuth();
  const company = user?.role === 'COMPANY';
  const [jobs, setJobs] = useState<Job[]>([]);
  const [candidates, setCandidates] = useState<{ id: string; username: string; profile: { headline: string | null; location: string | null } | null }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const request = company
      ? recruitmentService.savedCandidates().then((res) => setCandidates(res.candidates))
      : recruitmentService.savedJobs().then((res) => setJobs(res.jobs));
    request
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not load saved items'))
      .finally(() => setLoading(false));
  }, [company]);

  if (loading) return <Skeleton className="h-32" />;
  if (error) return <EmptyState title="Could not load saved items" description={error} />;

  if (company) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold text-foreground">Saved candidates</h1>
        {candidates.length === 0 ? (
          <EmptyState title="No saved candidates" description="Save a candidate from their profile while you are hiring." />
        ) : (
          <ul className="space-y-2">
            {candidates.map((candidate) => (
              <li key={candidate.id} className="rounded-xl border border-border bg-surface p-4">
                <Link href={`/profile/${candidate.username}`} className="font-medium hover:underline">
                  @{candidate.username}
                </Link>
                <p className="text-sm text-muted">{candidate.profile?.headline || 'No headline'}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-foreground">Saved jobs</h1>
      {jobs.length === 0 ? (
        <EmptyState title="No saved jobs" description="Save a role from the job page and it will stay here." />
      ) : (
        <ul className="space-y-2">
          {jobs.map((job) => (
            <li key={job.id} className="rounded-xl border border-border bg-surface p-4">
              <Link href={`/jobs/${job.id}`} className="font-medium hover:underline">
                {job.title}
              </Link>
              <p className="text-sm text-muted">{job.company.profile?.company || `@${job.company.username}`}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
