'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { recruitmentService, type CvReport } from '@/lib/services';

export function ReportView({ report, documentId }: { report: CvReport; documentId?: string }) {
  const entries = Object.entries(report.signals);
  const found = entries.filter(([, present]) => present).length;
  const score = report.readable && entries.length ? Math.round((found / entries.length) * 100) : null;
  const [rewrite, setRewrite] = useState<string | null>(null);
  const [rewriteError, setRewriteError] = useState<string | null>(null);
  const [rewriting, setRewriting] = useState(false);

  async function improve(section: 'summary' | 'experience' | 'skills') {
    if (!documentId) return;
    setRewriting(true);
    setRewriteError(null);
    try {
      const result = await recruitmentService.improveCv(documentId, section);
      if (!result.narrative.available || !result.narrative.text) {
        setRewrite(null);
        setRewriteError(result.narrative.error || 'The AI provider did not return a rewrite.');
      } else {
        setRewrite(result.narrative.text);
      }
    } catch (err) {
      setRewriteError(err instanceof Error ? err.message : 'Could not rewrite this section');
    } finally {
      setRewriting(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[220px_1fr]">
      <section className="rounded-xl border border-border bg-surface p-4 text-center">
        <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Extracted sections</p>
        {score == null ? (
          <p className="mt-4 text-sm text-muted">No score. The file did not contain readable text.</p>
        ) : (
          <>
            <p className="mt-3 text-4xl font-semibold tabular-nums text-foreground">{score}</p>
            <p className="mt-1 text-xs text-muted">
              {found} of {entries.length} sections were found in the extracted text. This is not a vendor ATS score.
            </p>
          </>
        )}
      </section>
      <div className="space-y-4">
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold text-foreground">Sections detected</h2>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {entries.map(([key, present]) => (
              <li key={key} className="rounded-lg bg-elevated px-3 py-2 text-sm">
                <span className="font-medium capitalize text-foreground">{key}</span>
                <span className="ml-2 text-muted">{present ? 'Present' : 'Not found in the text'}</span>
              </li>
            ))}
          </ul>
          {report.missing.length > 0 && (
            <p className="mt-3 text-sm text-muted">Missing from the extract: {report.missing.join(', ')}.</p>
          )}
        </section>
        <section className="rounded-xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold text-foreground">Notes</h2>
          {report.narrative.available && report.narrative.text ? (
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground">{report.narrative.text}</p>
          ) : (
            <p className="mt-2 text-sm text-muted">
              {report.narrative.error || 'AI commentary is unavailable. The section checks above still stand.'}
            </p>
          )}
        </section>
        {documentId && report.readable && (
          <section className="rounded-xl border border-border bg-surface p-4">
            <h2 className="text-sm font-semibold text-foreground">Rewrite from the CV text</h2>
            <p className="mt-1 text-xs text-subtle">Suggestions may only use facts present in the file.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" loading={rewriting} onClick={() => void improve('summary')}>
                Summary
              </Button>
              <Button size="sm" variant="secondary" loading={rewriting} onClick={() => void improve('experience')}>
                Experience
              </Button>
              <Button size="sm" variant="secondary" loading={rewriting} onClick={() => void improve('skills')}>
                Skills
              </Button>
            </div>
            {rewriteError && <p className="mt-3 text-sm text-danger">{rewriteError}</p>}
            {rewrite && (
              <div className="mt-3 space-y-2">
                <p className="whitespace-pre-wrap text-sm text-foreground">{rewrite}</p>
                <Button size="sm" variant="ghost" onClick={() => void navigator.clipboard.writeText(rewrite)}>
                  Copy suggestion
                </Button>
              </div>
            )}
          </section>
        )}
        {report.advisory && <p className="text-xs text-subtle">{report.advisory}</p>}
      </div>
    </div>
  );
}
