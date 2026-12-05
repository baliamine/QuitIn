'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import Link from 'next/link';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';
import { Textarea } from '@/components/ui/Input';
import { Markdown } from '@/components/ui/Markdown';
import { Stepper } from '@/components/ui/Stepper';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/hooks/useAuth';
import { APPLICATION_LABELS } from '@/lib/applicationStatus';
import { applicationsService, documentsService, jobsService } from '@/lib/services';
import type { ApplicationStatus, Job, ScreeningQuestion } from '@/types';

const TEMPLATES = [
  {
    label: 'Direct',
    body: 'I am applying for this role. My recent work lines up with the skills in the description, and I can start a conversation this week.',
  },
  {
    label: 'Skills first',
    body: 'The requirements that match my background are listed on my profile. I would like to walk through one project that used those skills.',
  },
];

const MAX_CV = 5 * 1024 * 1024;

interface DraftShape {
  id: string;
  status: ApplicationStatus;
  coverLetter: string | null;
  currentStep?: number;
  documents?: { id: string; kind: string; name: string; mimeType: string }[];
  screeningAnswers?: { questionId: string; answer: string }[];
}

export function ApplyWizard({ jobId }: { jobId: string }) {
  const toast = useToast();
  const { user } = useAuth();
  const letterRef = useRef<HTMLTextAreaElement>(null);
  const selectionRef = useRef({ start: 0, end: 0 });
  const [job, setJob] = useState<Job | null>(null);
  const [draft, setDraft] = useState<DraftShape | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const [letter, setLetter] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [cv, setCv] = useState<{ id: string; name: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState<{ id: string; at: string } | null>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const ready = useRef(false);

  const questions = job?.screeningQuestions ?? [];
  const steps = useMemo(() => {
    const labels = ['Profile', 'CV', 'Cover letter'];
    if (questions.length) labels.push('Questions');
    labels.push('Review');
    return labels;
  }, [questions.length]);
  const reviewIndex = steps.length - 1;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await jobsService.get(jobId);
      setJob(data);
      const existing = data.myApplication ?? data.applications?.[0] ?? null;
      if (existing && (existing.status === 'DRAFT' || existing.status === 'WITHDRAWN')) {
        const full = (await applicationsService.get(existing.id)) as unknown as DraftShape;
        setDraft(full);
        setLetter(full.coverLetter ?? '');
        setStep(full.currentStep ?? 0);
        const cvDoc = full.documents?.find((document) => document.kind === 'CV');
        if (cvDoc) setCv({ id: cvDoc.id, name: cvDoc.name });
        const nextAnswers: Record<string, string> = {};
        for (const answer of full.screeningAnswers ?? []) nextAnswers[answer.questionId] = answer.answer;
        setAnswers(nextAnswers);
      } else if (existing) {
        setDraft({ id: existing.id, status: existing.status, coverLetter: null });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open this application');
    } finally {
      setLoading(false);
      ready.current = true;
    }
  }, [jobId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!ready.current || !job || user?.role === 'COMPANY') return;
    if (draft && draft.status !== 'DRAFT' && draft.status !== 'WITHDRAWN') return;
    const timer = window.setTimeout(() => {
      void (async () => {
        setSaving(true);
        try {
          const saved = (await applicationsService.saveDraft({
            jobId,
            step,
            coverLetter: letter,
            documentId: cv?.id,
            answers: Object.entries(answers).map(([questionId, answer]) => ({ questionId, answer })),
          })) as unknown as DraftShape;
          setDraft(saved);
          setSavedAt('Saved');
        } catch (err) {
          setSavedAt(null);
          toast.error(err instanceof Error ? err.message : 'Could not save the draft');
        } finally {
          setSaving(false);
        }
      })();
    }, 800);
    return () => window.clearTimeout(timer);
    // Draft id is read inside the timeout; including `draft` here retriggers a save after every save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [letter, answers, cv?.id, step, jobId, job, toast, user?.role]);

  async function onCv(file: File | undefined) {
    if (!file) return;
    const ext = file.name.toLowerCase();
    if (!ext.endsWith('.pdf') && !ext.endsWith('.docx')) {
      toast.error('Upload a PDF or DOCX file');
      return;
    }
    if (file.size > MAX_CV) {
      toast.error('CV must be 5 MB or smaller');
      return;
    }
    try {
      const uploaded = await documentsService.cv(file);
      setCv({ id: uploaded.id, name: uploaded.name });
      toast.success('CV uploaded');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not upload the CV');
    }
  }

  function rememberSelection() {
    const field = letterRef.current;
    if (!field) return;
    selectionRef.current = { start: field.selectionStart ?? 0, end: field.selectionEnd ?? 0 };
  }

  useEffect(() => {
    const field = letterRef.current;
    if (!field) return;
    const onChange = () => {
      if (document.activeElement === field) rememberSelection();
    };
    document.addEventListener('selectionchange', onChange);
    return () => document.removeEventListener('selectionchange', onChange);
  }, [step]);

  function wrapSelection(marker: string) {
    const field = letterRef.current;
    const saved = selectionRef.current;
    const live = field
      ? { start: field.selectionStart ?? saved.start, end: field.selectionEnd ?? saved.end }
      : saved;
    const { start, end } = live.start !== live.end ? live : saved.start !== saved.end ? saved : live;
    const selected = letter.slice(start, end);
    const before = letter.slice(Math.max(0, start - marker.length), start);
    const after = letter.slice(end, end + marker.length);
    let next: string;
    let cursor: number;
    if (before === marker && after === marker) {
      next = `${letter.slice(0, start - marker.length)}${selected}${letter.slice(end + marker.length)}`;
      cursor = start - marker.length + selected.length;
    } else {
      const inner = selected || 'text';
      next = `${letter.slice(0, start)}${marker}${inner}${marker}${letter.slice(end)}`;
      cursor = start + marker.length + inner.length;
    }
    setLetter(next);
    window.requestAnimationFrame(() => {
      const field = letterRef.current;
      if (!field) return;
      field.focus();
      field.setSelectionRange(cursor, cursor);
      selectionRef.current = { start: cursor, end: cursor };
    });
  }

  function onLetterKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!(event.metaKey || event.ctrlKey)) return;
    const key = event.key.toLowerCase();
    if (key === 'b') {
      event.preventDefault();
      rememberSelection();
      wrapSelection('**');
    } else if (key === 'i') {
      event.preventDefault();
      rememberSelection();
      wrapSelection('*');
    } else if (key === 'u') {
      event.preventDefault();
      rememberSelection();
      wrapSelection('++');
    }
  }

  function missingRequired() {
    return questions.filter((question) => question.required && !answers[question.id]?.trim());
  }

  async function submit() {
    if (!cv) {
      toast.error('Upload a CV before submitting');
      setStep(1);
      return;
    }
    const missing = missingRequired();
    if (missing.length) {
      toast.error('Answer the required screening questions');
      setStep(steps.indexOf('Questions'));
      return;
    }
    setSaving(true);
    try {
      const saved = (await applicationsService.saveDraft({
        jobId,
        step: reviewIndex,
        coverLetter: letter,
        documentId: cv.id,
        answers: Object.entries(answers).map(([questionId, answer]) => ({ questionId, answer })),
      })) as unknown as DraftShape;
      await applicationsService.submit(saved.id);
      setSubmitted({ id: saved.id, at: new Date().toISOString() });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not submit');
    } finally {
      setSaving(false);
    }
  }

  if (submitted && job) {
    const company = job.company.profile?.company || `@${job.company.username}`;
    return (
      <Card className="mx-auto max-w-2xl space-y-3 p-6">
        <h1 className="text-xl font-semibold text-foreground">Application submitted</h1>
        <p className="text-sm text-muted">
          {job.title} at {company} is now {APPLICATION_LABELS.PENDING}. The company has been notified.
        </p>
        <p className="text-sm text-foreground">Submitted {new Date(submitted.at).toLocaleString()}</p>
        <Link href={`/applications/${submitted.id}`} className={buttonClasses('primary', 'md')}>
          View application progress
        </Link>
      </Card>
    );
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl space-y-3" aria-busy="true">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40" />
      </div>
    );
  }

  if (error || !job) {
    return (
      <EmptyState
        title="Could not open the application"
        description={error || 'This role is unavailable.'}
        action={
          <button type="button" className={buttonClasses('secondary', 'sm')} onClick={() => void load()}>
            Retry
          </button>
        }
      />
    );
  }

  if (user?.role === 'COMPANY') {
    return <EmptyState title="Company accounts cannot apply" description="Switch to a candidate account to apply." />;
  }

  if (draft && draft.status !== 'DRAFT' && draft.status !== 'WITHDRAWN') {
    return (
      <EmptyState
        title="You already applied"
        description={`Status: ${APPLICATION_LABELS[draft.status]}. Duplicate applications are blocked.`}
        action={
          <Link href={`/applications/${draft.id}`} className={buttonClasses('primary', 'sm')}>
            View application
          </Link>
        }
      />
    );
  }

  const headline = user?.profile?.headline?.trim();

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5">
      <div>
        <Link href={`/jobs/${job.id}`} className="text-sm text-muted hover:text-foreground hover:underline">
          Back to {job.title}
        </Link>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">Apply</h1>
        <p className="mt-1 text-sm text-subtle">{saving ? 'Saving…' : savedAt || 'Drafts save automatically.'}</p>
      </div>
      <Stepper steps={steps} current={Math.min(step, reviewIndex)} />
      <Card>
        {steps[step] === 'Profile' && (
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-foreground">{job.title}</h2>
            <p className="text-sm text-muted">
              {job.company.profile?.company || `@${job.company.username}`} · {job.location} · {job.type.replaceAll('_', ' ').toLowerCase()}
            </p>
            <p className="line-clamp-4 text-sm text-foreground">{job.description}</p>
            <h2 className="text-base font-semibold text-foreground">Your profile</h2>
            <p className="text-sm text-muted">
              {headline ? headline : 'Add a headline so companies can see who you are.'}
            </p>
            {user?.profile?.location && <p className="text-sm text-subtle">{user.profile.location}</p>}
            <Link href={`/profile/${user?.username ?? ''}`} className={buttonClasses('secondary', 'sm')}>
              Edit profile
            </Link>
          </div>
        )}
        {steps[step] === 'CV' && (
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-foreground">CV</h2>
            <p className="text-sm text-muted">PDF or DOCX, up to 5 MB.</p>
            <input
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              aria-label="Upload CV"
              className="block w-full text-sm text-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-elevated file:px-3 file:py-2"
              onChange={(event) => void onCv(event.target.files?.[0])}
            />
            {cv && <p className="text-sm text-foreground">Attached: {cv.name}</p>}
          </div>
        )}
        {steps[step] === 'Cover letter' && (
          <div className="space-y-3">
            <h2 className="text-base font-semibold text-foreground">Cover letter</h2>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onMouseDown={(event) => {
                  if (document.activeElement === letterRef.current) rememberSelection();
                  event.preventDefault();
                }}
                onClick={() => wrapSelection('**')}
              >
                Bold
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onMouseDown={(event) => {
                  if (document.activeElement === letterRef.current) rememberSelection();
                  event.preventDefault();
                }}
                onClick={() => wrapSelection('*')}
              >
                Italic
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onMouseDown={(event) => {
                  if (document.activeElement === letterRef.current) rememberSelection();
                  event.preventDefault();
                }}
                onClick={() => wrapSelection('++')}
              >
                Underline
              </Button>
              {TEMPLATES.map((template) => (
                <Button key={template.label} type="button" size="sm" variant="ghost" onClick={() => setLetter(template.body)}>
                  {template.label} template
                </Button>
              ))}
            </div>
            <Textarea
              ref={letterRef}
              name="cover-letter"
              label="Letter"
              rows={8}
              value={letter}
              onSelect={rememberSelection}
              onKeyUp={rememberSelection}
              onClick={rememberSelection}
              onKeyDown={onLetterKey}
              onChange={(event) => setLetter(event.target.value)}
            />
            <p className="text-xs text-subtle">{letter.trim() ? letter.trim().split(/\s+/).length : 0} words. Ctrl+B, Ctrl+I, and Ctrl+U format the selection.</p>
            {letter && <Markdown content={letter} />}
          </div>
        )}
        {steps[step] === 'Questions' && (
          <div className="space-y-4">
            <h2 className="text-base font-semibold text-foreground">Screening questions</h2>
            {questions.map((question: ScreeningQuestion) => (
              <Textarea
                key={question.id}
                name={question.id}
                label={`${question.prompt}${question.required ? '' : ' (optional)'}`}
                rows={3}
                required={question.required}
                value={answers[question.id] ?? ''}
                onChange={(event) =>
                  setAnswers((current) => ({ ...current, [question.id]: event.target.value }))
                }
              />
            ))}
          </div>
        )}
        {steps[step] === 'Review' && (
          <div className="space-y-3 text-sm">
            <h2 className="text-base font-semibold text-foreground">Review and submit</h2>
            <p className="text-muted">{job.title}</p>
            <p>{cv ? `CV: ${cv.name}` : 'No CV attached.'}</p>
            {letter ? <Markdown content={letter} /> : <p className="text-muted">No cover letter.</p>}
            {questions.map((question) => (
              <p key={question.id}>
                <span className="font-medium text-foreground">{question.prompt}</span>
                <br />
                <span className="text-muted">{answers[question.id] || 'No answer'}</span>
              </p>
            ))}
          </div>
        )}
        <div className="mt-6 flex justify-between gap-2">
          <Button type="button" variant="ghost" disabled={step === 0} onClick={() => setStep((current) => current - 1)}>
            Back
          </Button>
          {step < reviewIndex ? (
            <Button
              type="button"
              disabled={steps[step] === 'Profile' && !headline}
              onClick={() => setStep((current) => current + 1)}
            >
              Continue
            </Button>
          ) : (
            <Button type="button" loading={saving} onClick={() => void submit()}>
              Confirm and submit
            </Button>
          )}
        </div>
      </Card>
    </div>
  );
}
