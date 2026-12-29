'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ReportView } from '@/components/ai/CvReportView';
import { IconFile } from '@/components/layout/icons';
import { buttonClasses } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';
import { CvIllustration } from '@/components/ui/Illustrations';
import { documentsService, recruitmentService, type CvReport } from '@/lib/services';
import { RoleGate } from '@/components/layout/RoleGate';

const MAX_CV = 5 * 1024 * 1024;

export default function CvAnalyzerPage() {
  const [report, setReport] = useState<CvReport | null>(null);
  const [documentId, setDocumentId] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  async function onFile(file: File | undefined) {
    if (!file) return;
    const name = file.name.toLowerCase();
    if (!name.endsWith('.pdf') && !name.endsWith('.docx')) {
      setError('Use a PDF or DOCX file. Images of a CV cannot be read.');
      return;
    }
    if (file.size > MAX_CV) {
      setError('CV must be 5 MB or smaller.');
      return;
    }
    setBusy(true);
    setError(null);
    setFileName(file.name);
    try {
      const uploaded = await documentsService.cv(file);
      setDocumentId(uploaded.id);
      setReport(await recruitmentService.analyzeCv(uploaded.id));
    } catch (err) {
      setReport(null);
      setError(err instanceof Error ? err.message : 'Could not analyze this CV');
    } finally {
      setBusy(false);
    }
  }

  return (
    <RoleGate role="JOBSEEKER" fallback="/jobs">
    <div className="space-y-5">
      <div className="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <CvIllustration className="hidden h-24 w-32 shrink-0 sm:block" />
          <div>
            <h1 className="text-2xl font-semibold text-foreground">AI CV analyzer</h1>
            <p className="mt-1 max-w-xl text-sm text-muted">
              Reads the text in your PDF or DOCX, pulls out every section, and scores it the way an ATS would. Then you can open the offers that fit.
            </p>
          </div>
        </div>
        <Link
          href={documentId ? `/ai/matches?documentId=${encodeURIComponent(documentId)}` : '/ai/matches'}
          className={buttonClasses('secondary', 'sm')}
        >
          {documentId ? 'Recommend offers' : 'Compare with jobs'}
        </Link>
      </div>
      <label
        className={`flex cursor-pointer flex-col items-center gap-3 rounded-2xl border border-dashed px-6 py-10 text-center transition-colors ${
          dragOver ? 'border-accent bg-accent/10' : 'border-border bg-surface'
        }`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          void onFile(event.dataTransfer.files?.[0]);
        }}
      >
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--lavender-bg)] text-[var(--lavender-fg)]">
          <IconFile className="h-6 w-6" />
        </span>
        <span className="text-sm font-medium text-foreground">Drop a CV here, or browse</span>
        <span className="text-xs text-subtle">PDF or DOCX, up to 5 MB</span>
        <input
          type="file"
          accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="mt-1 text-sm text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--lavender-bg)] file:px-3 file:py-2 file:text-sm file:font-medium file:text-[var(--lavender-fg)]"
          disabled={busy}
          onChange={(event) => void onFile(event.target.files?.[0])}
        />
        {fileName && <span className="text-sm font-medium text-foreground">{fileName}</span>}
        {fileName && (
          <button
            type="button"
            className="text-xs text-muted underline"
            onClick={(event) => {
              event.preventDefault();
              setReport(null);
              setFileName(null);
              setDocumentId(null);
              setError(null);
            }}
          >
            Remove file
          </button>
        )}
      </label>
      {busy && (
        <div className="space-y-2" aria-busy="true">
          <p className="text-sm text-muted">Reading every section and scoring the CV…</p>
          <Skeleton className="h-40" />
        </div>
      )}
      {error && <EmptyState title="Analysis failed" description={error} />}
      {report && documentId && <ReportView report={report} documentId={documentId} />}
    </div>
    </RoleGate>
  );
}
