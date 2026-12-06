'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';
import { Input, Textarea } from '@/components/ui/Input';
import { Markdown } from '@/components/ui/Markdown';
import { Timeline } from '@/components/ui/Timeline';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/hooks/useAuth';
import { APPLICATION_LABELS, STATUS_CHIP, canCompanySet } from '@/lib/applicationStatus';
import { applicationsService, interviewsService, jobsService } from '@/lib/services';
import { getSocket } from '@/lib/socket';
import type { ApplicationStatus } from '@/types';

interface ApplicationViewModel {
  id: string;
  status: ApplicationStatus;
  coverLetter: string | null;
  rating: number | null;
  job: { id: string; title: string; companyId: string; screeningQuestions?: { id: string; prompt: string }[] };
  applicant?: { id: string; username: string; profile?: { headline?: string | null; bio?: string | null; location?: string | null } | null };
  documents: { id: string; kind: string; name: string; mimeType: string }[];
  screeningAnswers: { questionId: string; answer: string }[];
  notes: { id: string; body: string; createdAt: string }[];
  timeline: { id: string; at: string; label: string; detail?: string | null }[];
  messages: { id: string; content: string; createdAt: string; sender: { username: string }; attachments?: { name: string; url: string }[] }[];
}

export function ApplicationDetail({ applicationId }: { applicationId: string }) {
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState<ApplicationViewModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [when, setWhen] = useState('');
  const [offer, setOffer] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const next = (await applicationsService.get(applicationId)) as unknown as ApplicationViewModel;
      setData(next);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load this application');
    } finally {
      setLoading(false);
    }
  }, [applicationId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const socket = getSocket();
    const refresh = () => void load();
    socket.on('application:updated', refresh);
    socket.on('notification:new', refresh);
    const timer = window.setInterval(refresh, 20_000);
    return () => {
      socket.off('application:updated', refresh);
      socket.off('notification:new', refresh);
      window.clearInterval(timer);
    };
  }, [load]);

  const isCompany = Boolean(data && user && data.job.companyId === user.id);
  const cv = data?.documents.find((document) => document.kind === 'CV');

  async function openCv() {
    if (!cv) return;
    const response = await fetch(`/api/documents/${cv.id}/file`, { credentials: 'include' });
    if (!response.ok) {
      toast.error('Could not open the CV');
      return;
    }
    const blob = await response.blob();
    setPreview(URL.createObjectURL(blob));
  }

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    try {
      await action();
      toast.success(success);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update the application');
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-3" aria-busy="true">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-48" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <EmptyState
        title="Could not load this application"
        description={error || 'It may have been removed.'}
        action={
          <button type="button" className={buttonClasses('secondary', 'sm')} onClick={() => void load()}>
            Retry
          </button>
        }
      />
    );
  }

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="space-y-4">
        <div>
          <Link href={isCompany ? `/jobs/${data.job.id}/applicants` : '/applications'} className="text-sm text-muted hover:underline">
            Back
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold text-foreground">{data.job.title}</h1>
            <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_CHIP[data.status]}`}>
              {APPLICATION_LABELS[data.status]}
            </span>
          </div>
          {isCompany && data.applicant && (
            <Link href={`/profile/${data.applicant.username}`} className="text-sm text-muted hover:underline">
              @{data.applicant.username}
              {data.applicant.profile?.headline ? ` · ${data.applicant.profile.headline}` : ''}
            </Link>
          )}
        </div>

        <Card>
          <h2 className="text-sm font-semibold text-foreground">CV</h2>
          {cv ? (
            <div className="mt-2 space-y-2">
              <p className="text-sm text-muted">{cv.name}</p>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => void openCv()}>
                  Preview
                </Button>
                <a className={buttonClasses('ghost', 'sm')} href={`/api/documents/${cv.id}/file`} download>
                  Download
                </a>
              </div>
              {preview && cv.mimeType === 'application/pdf' && (
                <iframe title="CV preview" src={preview} className="h-96 w-full rounded-xl border border-border" />
              )}
              {preview && cv.mimeType !== 'application/pdf' && (
                <p className="text-sm text-subtle">DOCX files download instead of previewing in the browser.</p>
              )}
            </div>
          ) : (
            <p className="mt-2 text-sm text-subtle">No CV attached.</p>
          )}
        </Card>

        <Card>
          <h2 className="text-sm font-semibold text-foreground">Cover letter</h2>
          {data.coverLetter ? (
            <div className="mt-2">
              <Markdown content={data.coverLetter} />
            </div>
          ) : (
            <p className="mt-2 text-sm text-subtle">None provided.</p>
          )}
        </Card>

        {!!data.screeningAnswers.length && (
          <Card>
            <h2 className="text-sm font-semibold text-foreground">Screening answers</h2>
            <div className="mt-3 space-y-3">
              {data.screeningAnswers.map((answer) => {
                const prompt = data.job.screeningQuestions?.find((question) => question.id === answer.questionId)?.prompt;
                return (
                  <p key={answer.questionId} className="text-sm">
                    <span className="font-medium text-foreground">{prompt || 'Question'}</span>
                    <br />
                    <span className="text-muted">{answer.answer}</span>
                  </p>
                );
              })}
            </div>
          </Card>
        )}

        <Card>
          <h2 className="text-sm font-semibold text-foreground">Messages</h2>
          <div className="mt-3 space-y-3">
            {data.messages.length === 0 && <p className="text-sm text-subtle">No messages on this application.</p>}
            {data.messages.map((item) => (
              <div key={item.id} className="rounded-xl bg-elevated px-3 py-2">
                <p className="text-xs text-subtle">@{item.sender.username}</p>
                <p className="text-sm text-foreground">{item.content}</p>
                {item.attachments?.map((file) => (
                  <a key={file.url} href={file.url} className="text-xs text-accent hover:underline">
                    {file.name}
                  </a>
                ))}
              </div>
            ))}
            <Textarea label="Reply" rows={3} value={message} onChange={(event) => setMessage(event.target.value)} />
            <Button
              size="sm"
              disabled={!message.trim()}
              loading={busy}
              onClick={() =>
                void run(async () => {
                  await applicationsService.postMessage(data.id, { content: message.trim() });
                  setMessage('');
                }, 'Message sent')
              }
            >
              Send
            </Button>
          </div>
        </Card>

        {isCompany && (
          <Card>
            <h2 className="text-sm font-semibold text-foreground">Company actions</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {(['REVIEWED', 'SHORTLISTED', 'REJECTED'] as ApplicationStatus[]).map((status) => (
                <Button
                  key={status}
                  size="sm"
                  variant="secondary"
                  disabled={!canCompanySet(data.status, status)}
                  onClick={() => void run(() => jobsService.setApplicationStatus(data.job.id, data.id, status), 'Status updated')}
                >
                  {APPLICATION_LABELS[status]}
                </Button>
              ))}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Input label="Interview time" type="datetime-local" value={when} onChange={(event) => setWhen(event.target.value)} />
              <Button
                className="self-end"
                disabled={!when}
                onClick={() =>
                  void run(
                    () =>
                      interviewsService.schedule({
                        applicationId: data.id,
                        scheduledAt: new Date(when).toISOString(),
                        message: 'Interview',
                      }),
                    'Interview scheduled',
                  )
                }
              >
                Schedule interview
              </Button>
            </div>
            <Textarea className="mt-3" label="Offer message" rows={3} value={offer} onChange={(event) => setOffer(event.target.value)} />
            <Button
              className="mt-2"
              size="sm"
              disabled={!offer.trim() || !canCompanySet(data.status, 'ACCEPTED')}
              onClick={() =>
                void run(
                  () => jobsService.sendOffer(data.job.id, data.id, { message: offer.trim() }),
                  'Offer sent',
                )
              }
            >
              Send offer
            </Button>
            <div className="mt-4 space-y-2">
              <p className="text-xs font-medium text-subtle">Private notes</p>
              {data.notes.map((item) => (
                <p key={item.id} className="text-sm text-muted">{item.body}</p>
              ))}
              <Textarea label="Add a note" rows={2} value={note} onChange={(event) => setNote(event.target.value)} />
              <div className="flex gap-2">
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-label={`Rate ${value} of 5`}
                    className="focus-ring h-8 w-8 rounded-lg border border-border text-sm"
                    onClick={() => void run(() => applicationsService.review(data.id, { rating: value }), 'Rating saved')}
                  >
                    {value}
                  </button>
                ))}
              </div>
              <Button
                size="sm"
                variant="secondary"
                disabled={!note.trim()}
                onClick={() =>
                  void run(async () => {
                    await applicationsService.review(data.id, { note: note.trim() });
                    setNote('');
                  }, 'Note saved')
                }
              >
                Save note
              </Button>
            </div>
          </Card>
        )}

        {!isCompany && data.status !== 'WITHDRAWN' && data.status !== 'DRAFT' && (
          <Button
            variant="secondary"
            onClick={() => void run(() => jobsService.withdraw(data.job.id), 'Application withdrawn')}
          >
            Withdraw application
          </Button>
        )}
      </div>
      <Card>
        <h2 className="mb-4 text-sm font-semibold text-foreground">Timeline</h2>
        <Timeline items={data.timeline} />
      </Card>
    </div>
  );
}
