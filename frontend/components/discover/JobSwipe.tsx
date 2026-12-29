'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { buttonClasses } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';
import { JobsIllustration } from '@/components/ui/Illustrations';
import { SwipeDeck, type SwipeDirection } from '@/components/ui/SwipeDeck';
import { useLocale } from '@/components/i18n/LocaleProvider';
import { useToast } from '@/components/ui/Toast';
import { readMemory, writeMemory } from '@/lib/swipeMemory';
import { recruitmentService, type JobMatches } from '@/lib/services';
import type { JobType } from '@/types';

const PASS_KEY = 'quitin-passed-jobs';

type MatchJob = JobMatches['jobs'][number];
type Decision =
  | { kind: 'pass'; job: MatchJob }
  | { kind: 'save'; job: MatchJob; alreadySaved: boolean };

const TYPES: { id: '' | JobType; key: 'any' | JobType }[] = [
  { id: '', key: 'any' },
  { id: 'FULL_TIME', key: 'FULL_TIME' },
  { id: 'PART_TIME', key: 'PART_TIME' },
  { id: 'CONTRACT', key: 'CONTRACT' },
  { id: 'INTERNSHIP', key: 'INTERNSHIP' },
];

function pay(min: number | null, max: number | null) {
  if (min == null && max == null) return null;
  if (min != null && max != null) return `$${min.toLocaleString()} – $${max.toLocaleString()}`;
  if (min != null) return `From $${min.toLocaleString()}`;
  return `Up to $${max?.toLocaleString()}`;
}

export function JobSwipe() {
  const router = useRouter();
  const toast = useToast();
  const { t } = useLocale();
  const [data, setData] = useState<JobMatches | null>(null);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [passed, setPassed] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refining, setRefining] = useState(false);
  const [type, setType] = useState<'' | JobType>('');
  const [minScore, setMinScore] = useState(0);
  const [history, setHistory] = useState<Decision[]>([]);
  const [undoing, setUndoing] = useState(false);

  useEffect(() => {
    setPassed(readMemory(PASS_KEY));
    setReady(true);
    let active = true;
    Promise.all([recruitmentService.matches(undefined, true), recruitmentService.savedJobs().catch(() => ({ jobs: [] }))])
      .then(([matches, saved]) => {
        if (!active) return;
        setData(matches);
        setSavedIds(saved.jobs.map((job) => job.id));
        setError(null);
        setLoading(false);
        setRefining(true);
        return recruitmentService.matches().catch(() => null);
      })
      .then((full) => {
        if (!active || !full) return;
        setData(full);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Could not load roles');
      })
      .finally(() => {
        if (active) {
          setLoading(false);
          setRefining(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  function rememberPass(ids: string[]) {
    setPassed(ids);
    writeMemory(PASS_KEY, ids);
  }

  const queue = useMemo(() => {
    if (!data) return [];
    const hidden = new Set([...passed, ...savedIds]);
    return data.jobs.filter((job) => {
      if (hidden.has(job.id)) return false;
      if (type && job.type !== type) return false;
      if (job.score < minScore) return false;
      return true;
    });
  }, [data, passed, savedIds, type, minScore]);

  async function onSwipe(job: MatchJob, direction: SwipeDirection) {
    if (direction === 'up') {
      router.push(`/jobs/${job.id}`);
      return 'stay' as const;
    }
    if (direction === 'left') {
      rememberPass([...passed, job.id]);
      const decision: Decision = { kind: 'pass', job };
      setHistory((current) => [decision, ...current].slice(0, 12));
      return;
    }
    const alreadySaved = savedIds.includes(job.id);
    try {
      await recruitmentService.saveJob(job.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save this job');
      return 'stay' as const;
    }
    setSavedIds((current) => (current.includes(job.id) ? current : [job.id, ...current]));
    const decision: Decision = { kind: 'save', job, alreadySaved };
    setHistory((current) => [decision, ...current].slice(0, 12));
    toast.success(alreadySaved ? t.swipe.alreadySaved : t.swipe.savedToast(job.title));
  }

  async function undo() {
    const last = history[0];
    if (!last || undoing) return;
    setUndoing(true);
    try {
      if (last.kind === 'pass') {
        rememberPass(passed.filter((id) => id !== last.job.id));
      } else if (!last.alreadySaved) {
        await recruitmentService.unsaveJob(last.job.id);
        setSavedIds((current) => current.filter((id) => id !== last.job.id));
      } else {
        setSavedIds((current) => current.filter((id) => id !== last.job.id));
      }
      setHistory((current) => current.slice(1));
      toast.info(t.swipe.broughtBack(last.job.title));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.swipe.undoError);
    } finally {
      setUndoing(false);
    }
  }

  if (loading || !ready) return <Skeleton className="h-96" />;
  if (error) return <EmptyState title="Swipe jobs unavailable" description={error} />;

  const filteredCount = (data?.jobs ?? []).filter((job) => (!type || job.type === type) && job.score >= minScore).length;
  const best = data?.profile.bestRole;
  const top = queue[0];

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-3xl border border-border bg-[radial-gradient(circle_at_top_left,var(--mint-bg),transparent_40%),var(--surface)] p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--mint-fg)]">Swipe studio</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-foreground">{t.swipe.jobsTitle}</h1>
            <p className="mt-2 max-w-xl text-sm text-muted">
              {best ? t.swipe.jobsLeadRanked(best) : t.swipe.jobsLead}
            </p>
            {data?.documentName && (
              <p className="mt-2 text-xs text-subtle">
                Ranked from <span className="font-medium text-foreground">{data.documentName}</span>
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className={buttonClasses('secondary', 'sm')}
              disabled={!history.length || undoing}
              onClick={() => void undo()}
            >
              {t.swipe.undo}
            </button>
            <Link href="/ai/cv" className={buttonClasses('ghost', 'sm')}>
              Change CV
            </Link>
            <Link href="/ai/matches" className={buttonClasses('primary', 'sm')}>
              {t.swipe.fullList}
            </Link>
          </div>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_280px]">
        <div className="space-y-4">
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {TYPES.map((option) => (
              <button
                key={option.id || 'any'}
                type="button"
                onClick={() => setType(option.id)}
                className={
                  type === option.id
                    ? 'shrink-0 rounded-full bg-[var(--lavender-bg)] px-3 py-1 text-xs font-medium text-[var(--lavender-fg)]'
                    : 'shrink-0 rounded-full border border-border px-3 py-1 text-xs text-muted transition-colors hover:text-foreground'
                }
              >
                {t.jobType[option.key]}
              </button>
            ))}
          </div>

          <label className="flex items-center gap-3 text-xs text-muted">
            <span className="shrink-0">{t.swipe.match} {minScore}+</span>
            <input
              type="range"
              min={0}
              max={80}
              step={10}
              value={minScore}
              onChange={(event) => setMinScore(Number(event.target.value))}
              className="w-full accent-[var(--lavender-fg)]"
              aria-label={t.swipe.match}
            />
          </label>

          {!data?.sourceReady && (
            <p className="rounded-xl bg-[var(--peach-bg)] px-3 py-2 text-sm text-[var(--peach-fg)]">
              Add a CV so these roles can be ranked from your experience.{' '}
              <Link href="/ai/cv" className="font-medium underline">
                Open the CV analyzer
              </Link>
            </p>
          )}
          {refining && (
            <p className="text-xs text-subtle" aria-live="polite">
              Showing roles from the CV text. Refining the ranking…
            </p>
          )}

          <p className="text-xs text-subtle" aria-live="polite">
            {t.swipe.inDeck(queue.length)}
            {passed.length > 0 ? ` · ${t.swipe.passed(passed.length)}` : ''}
          </p>

          <SwipeDeck
            tall
            items={queue}
            itemKey={(job) => job.id}
            labels={{ left: t.swipe.pass, right: t.swipe.save, up: t.swipe.open }}
            onSwipe={onSwipe}
            empty={
              filteredCount === 0 ? (
                <EmptyState
                  title={t.swipe.filtersEmptyTitle}
                  description={t.swipe.filtersEmptyBody}
                  icon={<JobsIllustration />}
                  action={
                    <button
                      type="button"
                      className={buttonClasses('secondary', 'sm')}
                      onClick={() => {
                        setType('');
                        setMinScore(0);
                      }}
                    >
                      {t.swipe.resetFilters}
                    </button>
                  }
                />
              ) : (
                <EmptyState
                  title={t.swipe.caughtUpTitle}
                  description={t.swipe.caughtUpBody}
                  icon={<JobsIllustration />}
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      {passed.length > 0 && (
                        <button type="button" className={buttonClasses('secondary', 'sm')} onClick={() => rememberPass([])}>
                          {t.swipe.showPassed}
                        </button>
                      )}
                      <Link href="/saved" className={buttonClasses('primary', 'sm')}>
                        {t.swipe.savedJobs}
                      </Link>
                    </div>
                  }
                />
              )
            }
            renderCard={(job) => (
              <article className="flex h-full flex-col">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--lavender-bg)] text-sm font-semibold text-[var(--lavender-fg)]">
                      {job.company.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-xl font-semibold leading-tight text-foreground">{job.title}</h2>
                      <p className="mt-1 text-sm text-muted">
                        {job.company} · {job.location}
                      </p>
                    </div>
                  </div>
                  <ScoreRing score={job.score} />
                </div>
                <p className="mt-4 text-sm leading-relaxed text-foreground">{job.why}</p>
                <p className="mt-3 text-xs text-muted">
                  {t.jobType[job.type]}
                  {pay(job.salaryMin, job.salaryMax) ? ` · ${pay(job.salaryMin, job.salaryMax)}` : ''}
                </p>
                {job.matched.length > 0 && (
                  <ul className="mt-4 flex flex-wrap gap-1.5">
                    {job.matched.slice(0, 8).map((term) => (
                      <li key={term} className="status-shortlisted rounded-full px-2 py-0.5 text-[11px] font-medium">
                        {term}
                      </li>
                    ))}
                  </ul>
                )}
                {job.missing.length > 0 && (
                  <p className="mt-3 text-xs text-subtle">{t.swipe.notOnCv(job.missing.slice(0, 4).join(', '))}</p>
                )}
                <p className="mt-auto pt-4 text-[11px] text-subtle">{t.swipe.releaseHint}</p>
              </article>
            )}
          />
        </div>

        <aside className="space-y-3">
          <section className="rounded-3xl border border-border bg-surface p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle">This pass</p>
            <p className="mt-2 text-lg font-semibold text-foreground">{top?.title || 'Deck complete'}</p>
            <p className="mt-1 text-sm text-muted">{top ? `${top.company} · ${top.score} match` : 'No more roles in this filter.'}</p>
            {data?.profile.fullName && (
              <p className="mt-3 text-xs text-subtle">
                {[data.profile.fullName, data.profile.headline, data.profile.location].filter(Boolean).join(' · ')}
              </p>
            )}
          </section>
          <section className="rounded-3xl border border-border bg-surface p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle">Up next</p>
            <ul className="mt-3 space-y-2">
              {queue.slice(1, 4).map((job) => (
                <li key={job.id} className="rounded-2xl bg-elevated px-3 py-2">
                  <p className="truncate text-sm font-medium text-foreground">{job.title}</p>
                  <p className="text-xs text-muted">{job.company} · {job.score}</p>
                </li>
              ))}
              {queue.length <= 1 && <li className="text-sm text-muted">This is the last card in the deck.</li>}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}

function ScoreRing({ score }: { score: number }) {
  const tone = score >= 60 ? 'text-[var(--mint-fg)]' : score >= 30 ? 'text-[var(--peach-fg)]' : 'text-muted';
  return (
    <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-current text-lg font-semibold tabular-nums ${tone}`}>
      {score}
    </span>
  );
}
