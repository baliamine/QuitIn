'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CvLibrary, type CvRecord } from '@/components/ai/CvLibrary';
import { ReportView } from '@/components/ai/CvReportView';
import { buttonClasses } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';
import { documentsService, recruitmentService, type CvReport } from '@/lib/services';
import { RoleGate } from '@/components/layout/RoleGate';

const MAX_CV = 5 * 1024 * 1024;

export default function CvAnalyzerPage() {
  const [report, setReport] = useState<CvReport | null>(null);
  const [files, setFiles] = useState<CvRecord[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refining, setRefining] = useState(false);
  const [loadingLatest, setLoadingLatest] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const active = files.find((file) => file.id === activeId) ?? null;

  useEffect(() => {
    let alive = true;
    void refreshLibrary()
      .then((library) => {
        if (!alive || !library.activeId) return;
        void analyze(library.activeId);
      })
      .finally(() => {
        if (alive) setLoadingLatest(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  async function refreshLibrary() {
    const library = await documentsService.listCvs();
    setFiles(library.items);
    setActiveId(library.activeId);
    return library;
  }

  async function analyze(documentId: string) {
    setBusy(true);
    setError(null);
    try {
      const local = await recruitmentService.analyzeCv(documentId, true);
      setReport(local);
      setBusy(false);
      setRefining(true);
      try {
        setReport(await recruitmentService.analyzeCv(documentId, false));
      } catch {
        // The local report stays on screen if the model is slow or unavailable.
      } finally {
        setRefining(false);
      }
    } catch (err) {
      setReport(null);
      setError(err instanceof Error ? err.message : 'Could not analyze this CV');
      setBusy(false);
      setRefining(false);
    }
  }

  function validFile(file: File) {
    const name = file.name.toLowerCase();
    if (!name.endsWith('.pdf') && !name.endsWith('.docx')) {
      setError('Use a PDF or DOCX file. Images of a CV cannot be read.');
      return false;
    }
    if (file.size > MAX_CV) {
      setError('CV must be 5 MB or smaller.');
      return false;
    }
    return true;
  }

  async function onUpload(file: File) {
    if (!validFile(file)) return;
    setBusy(true);
    setError(null);
    try {
      const uploaded = await documentsService.cv(file);
      await refreshLibrary();
      await analyze(uploaded.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not upload this CV');
      setBusy(false);
    }
  }

  async function onSelect(id: string) {
    setBusy(true);
    setError(null);
    try {
      await documentsService.selectCv(id);
      await refreshLibrary();
      await analyze(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not select this CV');
      setBusy(false);
    }
  }

  async function onReplace(id: string, file: File) {
    if (!validFile(file)) return;
    setBusy(true);
    setError(null);
    try {
      const uploaded = await documentsService.cv(file);
      try {
        await documentsService.deleteCv(id);
      } catch {
        // Keep the old file if it is attached to an application.
      }
      await refreshLibrary();
      await analyze(uploaded.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not replace this CV');
      setBusy(false);
    }
  }

  async function onDelete(id: string) {
    setBusy(true);
    setError(null);
    try {
      await documentsService.deleteCv(id);
      const library = await refreshLibrary();
      if (library.activeId) await analyze(library.activeId);
      else {
        setReport(null);
        setBusy(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete this CV');
      setBusy(false);
    }
  }

  return (
    <RoleGate role="JOBSEEKER" fallback="/jobs">
      <div className="space-y-5">
        <section className="overflow-hidden rounded-3xl border border-border bg-[radial-gradient(circle_at_top_right,var(--lavender-bg),transparent_42%),var(--surface)] p-5 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--lavender-fg)]">ATS studio</p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-foreground">Read the CV the way a recruiter system does</h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
                Keep every version, pick one active file, then see the extracted name, roles, skills, and ATS score.
                The first read is local and fast. AI refines it after that.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href={active ? `/ai/matches?documentId=${encodeURIComponent(active.id)}` : '/ai/matches'}
                className={buttonClasses('primary', 'sm')}
              >
                Recommend offers
              </Link>
              <Link href="/discover" className={buttonClasses('secondary', 'sm')}>
                Swipe jobs
              </Link>
            </div>
          </div>
          {report?.profile && report.profile.isCv !== false && (
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              <Stat label="ATS score" value={String(report.profile.ats.score)} />
              <Stat label="Best next role" value={report.profile.bestRole || 'Still reading'} />
              <Stat label="Active CV" value={active?.name || 'None selected'} />
            </div>
          )}
        </section>

        {loadingLatest ? (
          <Skeleton className="h-40" />
        ) : (
          <CvLibrary
            files={files}
            activeId={activeId}
            busy={busy}
            onSelect={(id) => void onSelect(id)}
            onUpload={(file) => void onUpload(file)}
            onReplace={(id, file) => void onReplace(id, file)}
            onDelete={(id) => void onDelete(id)}
          />
        )}

        {busy && (
          <div className="space-y-2" aria-busy="true">
            <p className="text-sm text-muted">Reading every section and scoring the CV…</p>
            <Skeleton className="h-40" />
          </div>
        )}
        {refining && !busy && (
          <p className="text-xs text-subtle" aria-live="polite">
            Showing the text read. Refining the score with AI…
          </p>
        )}
        {error && <EmptyState title="Analysis failed" description={error} />}
        {report && active && <ReportView report={report} documentId={active.id} />}
      </div>
    </RoleGate>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border/70 bg-surface/80 px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle">{label}</p>
      <p className="mt-1 truncate text-sm font-semibold text-foreground">{value}</p>
    </div>
  );
}
