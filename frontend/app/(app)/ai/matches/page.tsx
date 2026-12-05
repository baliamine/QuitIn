'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';
import { useAuth } from '@/hooks/useAuth';
import { jobsService, recruitmentService, type CvReport } from '@/lib/services';
import { ReportView } from '@/components/ai/CvReportView';
import type { Job } from '@/types';

export default function MatchesPage() {
  const { user } = useAuth();
  if (user?.role === 'COMPANY') return <CompanyMatches />;
  return <CandidateMatches />;
}

function CandidateMatches() {
  const [data, setData] = useState<Awaited<ReturnType<typeof recruitmentService.matches>> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    recruitmentService
      .matches()
      .then(setData)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not rank jobs'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Skeleton className="h-40" />;
  if (error) return <EmptyState title="Matching unavailable" description={error} />;
  if (!data?.jobs.length) {
    return (
      <EmptyState
        title="No open roles to compare"
        description="When companies publish jobs, recommendations based on your profile and CV will show here."
        action={
          <Link href="/ai/cv" className={buttonClasses('primary', 'sm')}>
            Analyze a CV
          </Link>
        }
      />
    );
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-foreground">Recommended jobs</h1>
      {!data.sourceReady && (
        <p className="text-sm text-muted">Add a headline, skills, or a CV so the match has more than a job title to compare.</p>
      )}
      <ul className="space-y-3">
        {data.jobs.map((job) => (
          <li key={job.id} className="rounded-xl border border-border bg-surface p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Link href={`/jobs/${job.id}`} className="font-medium text-foreground hover:underline">
                  {job.title}
                </Link>
                <p className="text-sm text-muted">{job.company} · {job.location}</p>
              </div>
              <span className="rounded-full bg-elevated px-2 py-1 text-sm font-semibold tabular-nums">{job.score}</span>
            </div>
            <p className="mt-2 text-sm text-foreground">{job.why}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CompanyMatches() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobId, setJobId] = useState('');
  const [ranked, setRanked] = useState<Awaited<ReturnType<typeof recruitmentService.rank>> | null>(null);
  const [report, setReport] = useState<CvReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    jobsService.mine().then((res) => setJobs(res.jobs)).catch(() => setError('Could not load your jobs'));
  }, []);

  async function rank(nextId: string) {
    setJobId(nextId);
    setReport(null);
    if (!nextId) return;
    setLoading(true);
    try {
      setRanked(await recruitmentService.rank(nextId));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rank applicants');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-foreground">Candidate matching</h1>
      <p className="text-sm text-muted">Scores count words that appear in both the job and the candidate materials. They never reject anyone.</p>
      <select
        aria-label="Job offer"
        value={jobId}
        onChange={(event) => void rank(event.target.value)}
        className="h-10 rounded-xl border border-border bg-surface px-3 text-sm"
      >
        <option value="">Choose a job offer</option>
        {jobs.map((job) => (
          <option key={job.id} value={job.id}>
            {job.title}
          </option>
        ))}
      </select>
      {loading && <Skeleton className="h-24" />}
      {error && <EmptyState title="Matching unavailable" description={error} />}
      {ranked && (
        <ul className="space-y-3">
          <p className="text-xs text-subtle">{ranked.advisory}</p>
          {ranked.applicants.length === 0 && <EmptyState title="No applicants yet" description="Applications for this role will be ranked here." />}
          {ranked.applicants.map((applicant) => (
            <li key={applicant.applicationId} className="rounded-xl border border-border bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Link href={`/applications/${applicant.applicationId}`} className="font-medium hover:underline">
                    @{applicant.username}
                  </Link>
                  <p className="text-sm text-muted">{applicant.headline || 'No headline'}</p>
                </div>
                <span className="rounded-full bg-elevated px-2 py-1 text-sm font-semibold tabular-nums">{applicant.score}</span>
              </div>
              <p className="mt-2 text-sm">{applicant.why}</p>
              <button
                type="button"
                className={`${buttonClasses('secondary', 'sm')} mt-3`}
                onClick={() =>
                  void recruitmentService.analyzeApplication(applicant.applicationId).then(setReport).catch((err: unknown) =>
                    setError(err instanceof Error ? err.message : 'Could not analyze this CV'),
                  )
                }
              >
                Analyze CV
              </button>
            </li>
          ))}
        </ul>
      )}
      {report && <ReportView report={report} />}
    </div>
  );
}
