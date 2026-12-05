'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ReportView } from '@/components/ai/CvReportView';
import { buttonClasses } from '@/components/ui/Button';
import { EmptyState, Skeleton } from '@/components/ui/Feedback';
import { documentsService, recruitmentService, type CvReport } from '@/lib/services';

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
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">AI CV analyzer</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Scores come from text extracted from your PDF or DOCX. If a file has no readable text, nothing is guessed.
          </p>
        </div>
        <Link href="/ai/matches" className={buttonClasses('secondary', 'sm')}>
          Compare with jobs
        </Link>
      </div>
      <label
        className={`flex cursor-pointer flex-col items-center gap-2 rounded-2xl border border-dashed px-6 py-10 text-center ${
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
        <span className="text-sm font-medium text-foreground">Drop a CV here, or browse</span>
        <span className="text-xs text-subtle">PDF or DOCX, up to 5 MB</span>
        <input
          type="file"
          accept=".pdf,.docx,application/pdf"
          className="mt-2 text-sm"
          disabled={busy}
          onChange={(event) => void onFile(event.target.files?.[0])}
        />
        {fileName && <span className="text-sm text-foreground">{fileName}</span>}
        {fileName && (
          <button
            type="button"
            className="text-xs text-muted underline"
            onClick={(event) => {
              event.preventDefault();
              setReport(null);
              setFileName(null);
              setDocumentId(null);
            }}
          >
            Remove file
          </button>
        )}
      </label>
      {busy && <Skeleton className="h-40" />}
      {error && <EmptyState title="Analysis failed" description={error} />}
      {report && documentId && <ReportView report={report} documentId={documentId} />}
    </div>
  );
}
