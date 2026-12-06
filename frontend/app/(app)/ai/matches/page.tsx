'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconFile } from '@/components/layout/icons';
import { buttonClasses } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';
import { JobsIllustration, MatchIllustration } from '@/components/ui/Illustrations';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useAuth } from '@/hooks/useAuth';
import { useLocale } from '@/components/i18n/LocaleProvider';
import { documentsService, jobsService, recruitmentService, type CvReport, type JobMatches } from '@/lib/services';
import { ReportView } from '@/components/ai/CvReportView';
import type { Job } from '@/types';

export default function MatchesPage() {
  const { user, loading } = useAuth();
  if (loading) return <Skeleton className="h-40" />;
  if (user?.role === 'COMPANY') return <CompanyMatches />;
  return <CandidateMatches />;
}

function CandidateMatches() {
  const { t } = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const documentId = searchParams.get('documentId') || undefined;
  const [data, setData] = useState<JobMatches | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [type, setType] = useState('');
  const [location, setLocation] = useState('');
  const [minScore, setMinScore] = useState(0);
  const [role, setRole] = useState(searchParams.get('role') ?? '');
  const [requiredSkills, setRequiredSkills] = useState<string[]>([]);

  useEffect(() => {
    setRole(searchParams.get('role') ?? '');
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    recruitmentService
      .matches(documentId)
      .then((next) => {
        if (!active) return;
        setData(next);
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Could not rank jobs');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [documentId]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    const name = file.name.toLowerCase();
    if (!name.endsWith('.pdf') && !name.endsWith('.docx')) {
      setError('Use a PDF or DOCX file. A photo of a CV cannot be read.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('CV must be 5 MB or smaller.');
      return;
    }
    setUploading(true);
    setError(null);
    setFileName(file.name);
    try {
      const uploaded = await documentsService.cv(file);
      const params = new URLSearchParams();
      params.set('documentId', uploaded.id);
      if (role) params.set('role', role);
      router.replace(`/ai/matches?${params.toString()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read this CV');
    } finally {
      setUploading(false);
    }
  }

  const roles = useMemo(() => {
    const profile = data?.profile;
    if (!profile) return [];
    return [...new Set([profile.bestRole, ...profile.targetRoles].filter((item): item is string => Boolean(item)))];
  }, [data]);

  const jobs = useMemo(() => {
    if (!data) return [];
    const place = location.trim().toLowerCase();
    return data.jobs.filter((job) => {
      if (type && job.type !== type) return false;
      if (place && !job.location.toLowerCase().includes(place)) return false;
      if (job.score < minScore) return false;
      if (role && !roleMatches(role, job.title)) return false;
      if (requiredSkills.some((skill) => !job.matched.some((term) => term.toLowerCase() === skill.toLowerCase()) && !job.title.toLowerCase().includes(skill.toLowerCase()))) {
        return false;
      }
      return true;
    });
  }, [data, type, location, minScore, role, requiredSkills]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 sm:flex-row sm:items-center">
        <MatchIllustration className="hidden h-20 w-28 shrink-0 sm:block" />
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-semibold text-foreground">{t.nav.recommended}</h1>
              <p className="mt-1 text-sm text-muted">
                {data?.profile.bestRole
                  ? `Best fit from this CV: ${data.profile.bestRole}. Offers below are ranked against the extracted skills and experience.`
                  : 'Upload a CV, or use the latest one on your account. Offers are ranked from the sections we can read.'}
              </p>
              {data?.profile.fullName && (
                <p className="mt-1 text-sm text-foreground">
                  {[data.profile.fullName, data.profile.location, data.profile.seniority].filter(Boolean).join(' · ')}
                </p>
              )}
              <Link href="/discover" className={`${buttonClasses('secondary', 'sm')} mt-3 inline-flex`}>
                {t.nav.swipeJobs}
              </Link>
            </div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-border px-3 py-2 text-sm text-foreground">
          <IconFile className="h-4 w-4 text-muted" />
          <span>{uploading ? 'Reading CV…' : fileName || data?.documentName || 'Use a CV'}</span>
          <input
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="sr-only"
            disabled={uploading}
            onChange={(event) => void onFile(event.target.files?.[0])}
          />
        </label>
      </div>

      {!loading && data?.profile.isCv === false && (
        <EmptyState
          title="This file is not a CV"
          description={data.profile.rejectReason || 'Upload a résumé in PDF or DOCX so the offers can be ranked from real experience and skills.'}
          icon={<JobsIllustration />}
          action={
            <Link href="/ai/cv" className={buttonClasses('primary', 'sm')}>
              Analyze a CV
            </Link>
          }
        />
      )}

      {!loading && data && data.profile.isCv !== false && !data.sourceReady && (
        <p className="rounded-xl bg-[var(--peach-bg)] px-3 py-2 text-sm text-[var(--peach-fg)]">
          This file did not contain enough text. Add a PDF or DOCX with a real text layer, or fill in your profile.
        </p>
      )}

      {data?.profile.isCv !== false && <div className="grid gap-2 rounded-2xl border border-border bg-surface p-3 sm:grid-cols-2 lg:grid-cols-4">
        <select aria-label="Target role" value={role} onChange={(event) => setRole(event.target.value)} className="h-10 rounded-xl border border-border bg-elevated px-3 text-sm">
          <option value="">All recommended roles</option>
          {roles.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <select aria-label="Employment type" value={type} onChange={(event) => setType(event.target.value)} className="h-10 rounded-xl border border-border bg-elevated px-3 text-sm">
          <option value="">Any type</option>
          <option value="FULL_TIME">Full-time</option>
          <option value="PART_TIME">Part-time</option>
          <option value="CONTRACT">Contract</option>
          <option value="INTERNSHIP">Internship</option>
        </select>
        <input
          aria-label="Location"
          value={location}
          onChange={(event) => setLocation(event.target.value)}
          placeholder="City or country"
          className="h-10 rounded-xl border border-border bg-elevated px-3 text-sm"
        />
        <select aria-label="Minimum match" value={String(minScore)} onChange={(event) => setMinScore(Number(event.target.value))} className="h-10 rounded-xl border border-border bg-elevated px-3 text-sm">
          <option value="0">Any match</option>
          <option value="40">40 and up</option>
          <option value="60">60 and up</option>
          <option value="75">75 and up</option>
        </select>
      </div>}

      {data?.profile.isCv !== false && !!data?.profile.skills.length && (
        <ul className="flex flex-wrap gap-1.5">
          {data.profile.skills.slice(0, 16).map((skill) => {
            const on = requiredSkills.some((item) => item.toLowerCase() === skill.toLowerCase());
            return (
              <li key={skill}>
                <button
                  type="button"
                  onClick={() =>
                    setRequiredSkills((current) =>
                      on ? current.filter((item) => item.toLowerCase() !== skill.toLowerCase()) : [...current, skill],
                    )
                  }
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${on ? 'status-hired' : 'status-viewed'}`}
                >
                  {skill}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {loading && (
        <div className="space-y-2" aria-busy="true">
          <p className="text-sm text-muted">Reading the CV and ranking open offers…</p>
          <Skeleton className="h-40" />
        </div>
      )}
      {error && <EmptyState title="Matching unavailable" description={error} />}
      {!loading && data && data.profile.isCv !== false && data.jobs.length === 0 && (
        <EmptyState
          title="No open roles to compare"
          description="When companies publish jobs, recommendations from this CV will show here."
          icon={<JobsIllustration />}
          action={
            <Link href="/ai/cv" className={buttonClasses('primary', 'sm')}>
              Analyze a CV
            </Link>
          }
        />
      )}
      {!loading && data && data.profile.isCv !== false && data.jobs.length > 0 && jobs.length === 0 && (
        <EmptyState
          title="No offers match these filters"
          description="Clear a role, a skill, or the location to see the rest of the ranking."
          icon={<JobsIllustration />}
        />
      )}
      {data?.profile.isCv !== false && jobs.length > 0 && (
        <ul className="space-y-3">
          {jobs.map((job) => (
            <li key={job.id} className="rounded-2xl border border-border bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Link href={`/jobs/${job.id}`} className="font-medium text-foreground hover:underline">
                    {job.title}
                  </Link>
                  <p className="text-sm text-muted">
                    {job.company} · {job.location} · {TYPE_LABELS[job.type] || job.type}
                    {pay(job.salaryMin, job.salaryMax) ? ` · ${pay(job.salaryMin, job.salaryMax)}` : ''}
                  </p>
                </div>
                <ScorePill score={job.score} />
              </div>
              <p className="mt-2 text-sm text-foreground">{job.why}</p>
              {job.matched.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-1.5">
                  {job.matched.slice(0, 8).map((term) => (
                    <li key={term} className="status-shortlisted rounded-full px-2 py-0.5 text-[11px] font-medium">
                      {term}
                    </li>
                  ))}
                </ul>
              )}
              <Link href={`/jobs/${job.id}`} className={`${buttonClasses('secondary', 'sm')} mt-3 inline-flex`}>
                View role
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const TYPE_LABELS: Record<string, string> = {
  FULL_TIME: 'Full-time',
  PART_TIME: 'Part-time',
  CONTRACT: 'Contract',
  INTERNSHIP: 'Internship',
};

const ROLE_NOISE = new Set([
  'developer', 'engineer', 'manager', 'specialist', 'consultant', 'officer', 'lead', 'senior',
  'junior', 'intern', 'mid', 'staff', 'principal', 'associate', 'assistant', 'head',
]);

function roleMatches(role: string, title: string) {
  const words = role.toLowerCase().split(/[^a-z0-9+#]+/).filter((word) => word.length > 2);
  const specific = words.filter((word) => !ROLE_NOISE.has(word));
  const usable = specific.length ? specific : words;
  if (!usable.length) return true;
  const hay = title.toLowerCase();
  return usable.some((word) => hay.includes(word));
}

function pay(min: number | null, max: number | null) {
  if (min == null && max == null) return null;
  if (min != null && max != null) return `$${min} – $${max}`;
  if (min != null) return `From $${min}`;
  return `Up to $${max}`;
}

function CompanyMatches() {
  const { t } = useLocale();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobId, setJobId] = useState('');
  const [ranked, setRanked] = useState<Awaited<ReturnType<typeof recruitmentService.rank>> | null>(null);
  const [report, setReport] = useState<CvReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    jobsService
      .mine()
      .then((res) => {
        setJobs(res.jobs);
        setError(null);
      })
      .catch(() => setError('Could not load your jobs'));
  }, []);

  async function rank(nextId: string) {
    setJobId(nextId);
    setReport(null);
    setRanked(null);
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
      <div className="flex items-center gap-4 rounded-2xl border border-border bg-surface p-4">
        <MatchIllustration className="hidden h-20 w-28 shrink-0 sm:block" />
        <div>
          <h1 className="text-2xl font-semibold text-foreground">{t.nav.candidateMatching}</h1>
          <p className="mt-1 text-sm text-muted">
            Scores count words that appear in both the job and the candidate materials. They never reject anyone.
          </p>
          <Link href="/talent" className={`${buttonClasses('secondary', 'sm')} mt-3 inline-flex`}>
            {t.nav.swipeTalent}
          </Link>
        </div>
      </div>
      <label className="block text-sm font-medium text-foreground">
        Job offer
        <select
          aria-label="Job offer"
          value={jobId}
          onChange={(event) => void rank(event.target.value)}
          className="mt-1.5 h-10 w-full max-w-md rounded-xl border border-border bg-surface px-3 text-sm"
        >
          <option value="">Choose a job offer</option>
          {jobs.map((job) => (
            <option key={job.id} value={job.id}>
              {job.title}
            </option>
          ))}
        </select>
      </label>
      {loading && <Skeleton className="h-24" />}
      {error && <EmptyState title="Matching unavailable" description={error} />}
      {ranked && (
        <ul className="space-y-3">
          <p className="text-xs text-subtle">{ranked.advisory}</p>
          {ranked.applicants.length === 0 && (
            <EmptyState title="No applicants yet" description="Applications for this role will be ranked here." icon={<JobsIllustration />} />
          )}
          {ranked.applicants.map((applicant) => (
            <li key={applicant.applicationId} className="rounded-2xl border border-border bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <Link href={`/applications/${applicant.applicationId}`} className="font-medium hover:underline">
                    @{applicant.username}
                  </Link>
                  <p className="text-sm text-muted">{applicant.headline || 'No headline'}</p>
                  <div className="mt-2">
                    <StatusBadge kind="application" status={applicant.status} />
                  </div>
                </div>
                <ScorePill score={applicant.score} />
              </div>
              <p className="mt-2 text-sm">{applicant.why}</p>
              <button
                type="button"
                className={`${buttonClasses('secondary', 'sm')} mt-3`}
                onClick={() =>
                  void recruitmentService
                    .analyzeApplication(applicant.applicationId)
                    .then(setReport)
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Could not analyze this CV'))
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

function ScorePill({ score }: { score: number }) {
  const tone = score >= 60 ? 'status-hired' : score >= 30 ? 'status-interview' : 'status-viewed';
  return (
    <span className={`${tone} rounded-full px-2.5 py-1 text-sm font-semibold tabular-nums`} title="Match score">
      {score}
    </span>
  );
}
