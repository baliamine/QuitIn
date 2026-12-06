'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Avatar } from '@/components/ui/Avatar';
import { buttonClasses } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';
import { JobsIllustration } from '@/components/ui/Illustrations';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { SwipeDeck, type SwipeDirection } from '@/components/ui/SwipeDeck';
import { useLocale } from '@/components/i18n/LocaleProvider';
import { useToast } from '@/components/ui/Toast';
import { readMemory, writeMemory } from '@/lib/swipeMemory';
import { jobsService, recruitmentService, usersService } from '@/lib/services';
import type { ApplicationStatus, Job, User } from '@/types';

const PASS_APPLICANTS = 'quitin-passed-applicants';
const PASS_TALENT = 'quitin-passed-talent';

type RankedApplicant = Awaited<ReturnType<typeof recruitmentService.rank>>['applicants'][number];

type ApplicantDecision =
  | { kind: 'pass'; id: string; applicant: RankedApplicant }
  | {
      kind: 'keep';
      id: string;
      applicant: RankedApplicant;
      jobId: string;
      shortlisted: boolean;
      previous: ApplicationStatus;
      saved: boolean;
    };

type TalentDecision = { kind: 'pass' | 'save'; person: User };

const CAN_SHORTLIST = new Set<ApplicationStatus>(['PENDING', 'REVIEWED']);

export function TalentSwipe() {
  const router = useRouter();
  const toast = useToast();
  const { t } = useLocale();
  const [mode, setMode] = useState<'applicants' | 'open'>('applicants');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobId, setJobId] = useState('');
  const [ranked, setRanked] = useState<RankedApplicant[] | null>(null);
  const [rankError, setRankError] = useState<string | null>(null);
  const [ranking, setRanking] = useState(false);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [passedApplicants, setPassedApplicants] = useState<string[]>([]);
  const [handledApplicants, setHandledApplicants] = useState<string[]>([]);
  const [passedTalent, setPassedTalent] = useState<string[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState<User[]>([]);
  const [peopleError, setPeopleError] = useState<string | null>(null);
  const [loadingPeople, setLoadingPeople] = useState(false);
  const [applicantHistory, setApplicantHistory] = useState<ApplicantDecision[]>([]);
  const [talentHistory, setTalentHistory] = useState<TalentDecision[]>([]);
  const [undoing, setUndoing] = useState(false);

  useEffect(() => {
    setPassedApplicants(readMemory(PASS_APPLICANTS));
    setPassedTalent(readMemory(PASS_TALENT));
    jobsService
      .mine()
      .then((res) => {
        const open = res.jobs.filter((job) => job.status === 'OPEN');
        setJobs(open.length ? open : res.jobs);
        setJobId((open[0] ?? res.jobs[0])?.id ?? '');
        setJobsError(null);
      })
      .catch(() => setJobsError('Could not load your job offers'));
    recruitmentService
      .savedCandidates()
      .then((res) => setSavedIds(res.candidates.map((person) => person.id)))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!jobId) {
      setRanked(null);
      return;
    }
    let active = true;
    setRanking(true);
    setRankError(null);
    recruitmentService
      .rank(jobId)
      .then((res) => {
        if (!active) return;
        setRanked(res.applicants);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setRankError(err instanceof Error ? err.message : 'Could not rank applicants');
        setRanked(null);
      })
      .finally(() => {
        if (active) setRanking(false);
      });
    return () => {
      active = false;
    };
  }, [jobId]);

  useEffect(() => {
    if (mode !== 'open') return;
    let active = true;
    const handle = window.setTimeout(() => {
      setLoadingPeople(true);
      usersService
        .search(query.trim(), 30, 'JOBSEEKER')
        .then((res) => {
          if (!active) return;
          setPeople(res.users);
          setPeopleError(null);
        })
        .catch((err: unknown) => {
          if (!active) return;
          setPeopleError(err instanceof Error ? err.message : 'Could not search people');
        })
        .finally(() => {
          if (active) setLoadingPeople(false);
        });
    }, 220);
    return () => {
      active = false;
      window.clearTimeout(handle);
    };
  }, [mode, query]);

  function rememberApplicants(ids: string[]) {
    setPassedApplicants(ids);
    writeMemory(PASS_APPLICANTS, ids);
  }

  function rememberTalent(ids: string[]) {
    setPassedTalent(ids);
    writeMemory(PASS_TALENT, ids);
  }

  const applicantQueue = useMemo(
    () =>
      (ranked ?? []).filter(
        (person) => !passedApplicants.includes(person.applicationId) && !handledApplicants.includes(person.applicationId),
      ),
    [ranked, passedApplicants, handledApplicants],
  );

  const talentQueue = useMemo(() => {
    const hidden = new Set([...passedTalent, ...savedIds]);
    return people.filter((person) => !hidden.has(person.id));
  }, [people, passedTalent, savedIds]);

  const topApplicant = applicantQueue[0];
  const applicantLabels = {
    left: t.swipe.pass,
    right: topApplicant && CAN_SHORTLIST.has(topApplicant.status) ? t.swipe.shortlist : t.swipe.save,
    up: t.swipe.open,
  };

  async function onApplicantSwipe(applicant: RankedApplicant, direction: SwipeDirection) {
    if (direction === 'up') {
      router.push(`/applications/${applicant.applicationId}`);
      return 'stay' as const;
    }
    if (direction === 'left') {
      rememberApplicants([...passedApplicants, applicant.applicationId]);
      const decision: ApplicantDecision = { kind: 'pass', id: applicant.applicationId, applicant };
      setApplicantHistory((current) => [decision, ...current].slice(0, 12));
      return;
    }
    const shortlist = CAN_SHORTLIST.has(applicant.status);
    if (shortlist) {
      await jobsService.setApplicationStatus(jobId, applicant.applicationId, 'SHORTLISTED');
    }
    const candidateId = applicant.candidateId || (await usersService.getProfile(applicant.username)).id;
    let saved = false;
    try {
      await recruitmentService.saveCandidate(candidateId);
      saved = true;
      setSavedIds((current) => (current.includes(candidateId) ? current : [candidateId, ...current]));
    } catch (err) {
      if (!shortlist) throw err;
      toast.info(err instanceof Error ? err.message : t.swipe.saveFailed);
    }
    setRanked((current) =>
      current?.map((row) =>
        row.applicationId === applicant.applicationId ? { ...row, status: shortlist ? 'SHORTLISTED' : row.status } : row,
      ) ?? null,
    );
    setHandledApplicants((current) => [...current, applicant.applicationId]);
    const decision: ApplicantDecision = {
      kind: 'keep',
      id: applicant.applicationId,
      applicant: { ...applicant, candidateId },
      jobId,
      shortlisted: shortlist,
      previous: applicant.status,
      saved,
    };
    setApplicantHistory((current) => [decision, ...current].slice(0, 12));
    toast.success(shortlist ? t.swipe.shortlisted(applicant.username) : t.swipe.savedPerson(applicant.username));
  }

  async function onTalentSwipe(person: User, direction: SwipeDirection) {
    if (direction === 'up') {
      router.push(`/profile/${person.username}`);
      return 'stay' as const;
    }
    if (direction === 'left') {
      rememberTalent([...passedTalent, person.id]);
      const decision: TalentDecision = { kind: 'pass', person };
      setTalentHistory((current) => [decision, ...current].slice(0, 12));
      return;
    }
    await recruitmentService.saveCandidate(person.id);
    setSavedIds((current) => (current.includes(person.id) ? current : [person.id, ...current]));
    const decision: TalentDecision = { kind: 'save', person };
    setTalentHistory((current) => [decision, ...current].slice(0, 12));
    toast.success(t.swipe.savedPerson(person.username));
  }

  async function undo() {
    if (undoing) return;
    setUndoing(true);
    try {
      if (mode === 'applicants') {
        const last = applicantHistory[0];
        if (!last) return;
        if (last.kind === 'pass') {
          rememberApplicants(passedApplicants.filter((id) => id !== last.id));
        } else {
          if (last.saved) {
            await recruitmentService.unsaveCandidate(last.applicant.candidateId);
            setSavedIds((current) => current.filter((id) => id !== last.applicant.candidateId));
          }
          if (last.shortlisted && last.previous === 'REVIEWED') {
            await jobsService.setApplicationStatus(last.jobId, last.applicant.applicationId, 'REVIEWED');
            setRanked((current) =>
              current?.map((row) =>
                row.applicationId === last.applicant.applicationId ? { ...row, status: 'REVIEWED' } : row,
              ) ?? null,
            );
          } else if (last.shortlisted) {
            toast.info(t.swipe.shortlistStays);
          }
          setHandledApplicants((current) => current.filter((id) => id !== last.id));
        }
        setApplicantHistory((current) => current.slice(1));
      } else {
        const last = talentHistory[0];
        if (!last) return;
        if (last.kind === 'pass') {
          rememberTalent(passedTalent.filter((id) => id !== last.person.id));
        } else {
          await recruitmentService.unsaveCandidate(last.person.id);
          setSavedIds((current) => current.filter((id) => id !== last.person.id));
        }
        setTalentHistory((current) => current.slice(1));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t.swipe.undoError);
    } finally {
      setUndoing(false);
    }
  }

  const historyLength = mode === 'applicants' ? applicantHistory.length : talentHistory.length;
  const selectedJob = jobs.find((job) => job.id === jobId);

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">{t.swipe.talentTitle}</h1>
          <p className="mt-1 text-sm text-muted">
            {mode === 'applicants' ? t.swipe.applicantsLead : t.swipe.openLead}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            className={buttonClasses('secondary', 'sm')}
            disabled={!historyLength || undoing}
            onClick={() => void undo()}
          >
            {t.swipe.undo}
          </button>
          <Link href={mode === 'applicants' ? '/ai/matches' : '/saved'} className={buttonClasses('ghost', 'sm')}>
            {mode === 'applicants' ? t.swipe.fullRanking : t.swipe.savedList}
          </Link>
        </div>
      </div>

      <div className="relative grid grid-cols-2 rounded-xl bg-elevated p-1 text-sm">
        <span
          className="absolute bottom-1 left-1 top-1 w-[calc(50%-4px)] rounded-lg bg-surface shadow-sm transition-transform duration-300"
          style={{ transform: mode === 'open' ? 'translateX(100%)' : 'translateX(0)' }}
          aria-hidden
        />
        <button
          type="button"
          className="relative z-10 rounded-lg px-3 py-1.5 font-medium text-foreground"
          onClick={() => setMode('applicants')}
        >
          {t.swipe.applicants}
        </button>
        <button
          type="button"
          className="relative z-10 rounded-lg px-3 py-1.5 font-medium text-foreground"
          onClick={() => setMode('open')}
        >
          {t.swipe.openTalent}
        </button>
      </div>

      {mode === 'applicants' ? (
        <>
          {jobsError && <EmptyState title={t.swipe.offersUnavailable} description={jobsError || t.swipe.offersError} />}
          {!jobsError && jobs.length === 0 && (
            <EmptyState
              title={t.swipe.postFirstTitle}
              description={t.swipe.postFirstBody}
              icon={<JobsIllustration />}
              action={
                <Link href="/jobs/new" className={buttonClasses('primary', 'sm')}>
                  {t.jobs.post}
                </Link>
              }
            />
          )}
          {jobs.length > 0 && (
            <label className="block text-sm font-medium text-foreground">
              {t.swipe.role}
              <select
                value={jobId}
                onChange={(event) => setJobId(event.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm"
                aria-label={t.swipe.roleLabel}
              >
                {jobs.map((job) => (
                  <option key={job.id} value={job.id}>
                    {job.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {ranking && <Skeleton className="h-96" />}
          {rankError && <EmptyState title={t.swipe.rankingUnavailable} description={rankError} />}
          {!ranking && !rankError && jobId && (
            <SwipeDeck
              items={applicantQueue}
              itemKey={(person) => person.applicationId}
              labels={applicantLabels}
              onSwipe={onApplicantSwipe}
              empty={
                <EmptyState
                  title={ranked?.length ? t.swipe.caughtApplicants : t.swipe.noApplicants}
                  description={
                    ranked?.length
                      ? t.swipe.caughtApplicantsBody
                      : t.swipe.noApplicantsBody(selectedJob?.title ?? t.swipe.thisRole)
                  }
                  icon={<JobsIllustration />}
                  action={
                    passedApplicants.length > 0 ? (
                      <button type="button" className={buttonClasses('secondary', 'sm')} onClick={() => rememberApplicants([])}>
                        {t.swipe.showPassedApplicants}
                      </button>
                    ) : undefined
                  }
                />
              }
              renderCard={(person) => (
                <article className="flex h-full flex-col">
                  <div className="flex items-start gap-3">
                    <Avatar src={person.avatarUrl} name={person.username} size="lg" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="truncate text-lg font-semibold text-foreground">@{person.username}</h2>
                        <span className="shrink-0 rounded-full bg-[var(--lavender-bg)] px-2.5 py-1 text-sm font-semibold tabular-nums text-[var(--lavender-fg)]">
                          {person.score}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-sm text-muted">{person.headline || t.swipe.noHeadline}</p>
                      <div className="mt-2">
                        <StatusBadge kind="application" status={person.status} />
                      </div>
                    </div>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-foreground">{person.why}</p>
                  {person.matched.length > 0 && (
                    <ul className="mt-3 flex flex-wrap gap-1.5">
                      {person.matched.slice(0, 8).map((term) => (
                        <li key={term} className="status-shortlisted rounded-full px-2 py-0.5 text-[11px] font-medium">
                          {term}
                        </li>
                      ))}
                    </ul>
                  )}
                  {person.missing.length > 0 && (
                    <p className="mt-3 text-xs text-subtle">{t.swipe.missingTerms(person.missing.slice(0, 4).join(', '))}</p>
                  )}
                  <p className="mt-auto pt-4 text-[11px] text-subtle">
                    {CAN_SHORTLIST.has(person.status) ? t.swipe.rightShortlists : t.swipe.rightSaves}
                    {person.hasCv ? t.swipe.hasCv : t.swipe.noCv}
                  </p>
                </article>
              )}
            />
          )}
        </>
      ) : (
        <>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t.swipe.searchTalent}
            aria-label={t.swipe.searchLabel}
            className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-foreground placeholder:text-subtle focus:outline-none focus:ring-2 focus:ring-accent/60"
          />
          {loadingPeople && people.length === 0 && <Skeleton className="h-96" />}
          {peopleError && <EmptyState title={t.swipe.searchUnavailable} description={peopleError} />}
          {!peopleError && (people.length > 0 || !loadingPeople) && (
            <SwipeDeck
              items={talentQueue}
              itemKey={(person) => person.id}
              labels={{ left: t.swipe.pass, right: t.swipe.save, up: t.swipe.profile }}
              onSwipe={onTalentSwipe}
              empty={
                <EmptyState
                  title={people.length ? t.swipe.noOneNew : t.swipe.noPeople}
                  description={people.length ? t.swipe.noOneNewBody : t.swipe.noPeopleBody}
                  action={
                    passedTalent.length > 0 ? (
                      <button type="button" className={buttonClasses('secondary', 'sm')} onClick={() => rememberTalent([])}>
                        {t.swipe.showPassedPeople}
                      </button>
                    ) : undefined
                  }
                />
              }
              renderCard={(person) => {
                const why = query.trim()
                  ? t.swipe.matchesQuery(query.trim())
                  : person.profile?.location
                    ? t.swipe.openProfileAt(person.profile.location)
                    : t.swipe.openProfile;
                return (
                  <article className="flex h-full flex-col">
                    <div className="flex items-start gap-3">
                      <Avatar src={person.profile?.avatarUrl} name={person.username} size="lg" />
                      <div className="min-w-0">
                        <h2 className="truncate text-lg font-semibold text-foreground">@{person.username}</h2>
                        <p className="mt-0.5 text-sm text-muted">{person.profile?.headline || t.swipe.noHeadline}</p>
                        {person.profile?.location && (
                          <p className="mt-1 text-xs text-subtle">{person.profile.location}</p>
                        )}
                      </div>
                    </div>
                    <p className="mt-3 text-sm text-foreground">{why}</p>
                    {person.profile?.bio && (
                      <p className="mt-2 line-clamp-4 text-sm leading-relaxed text-muted">{person.profile.bio}</p>
                    )}
                    <p className="mt-auto pt-4 text-[11px] text-subtle">
                      {t.swipe.saveDoesNotMessage}
                    </p>
                  </article>
                );
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
