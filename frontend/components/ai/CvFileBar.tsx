'use client';

import { useState } from 'react';
import { IconFile } from '@/components/layout/icons';
import { Button, buttonClasses } from '@/components/ui/Button';
import { documentsService } from '@/lib/services';
import { formatBytes } from '@/lib/utils';

export interface CvFile {
  id: string;
  name: string;
  size?: number;
  createdAt?: string;
}

export function CvFileBar({
  file,
  busy,
  onReplace,
  onDropped,
  onAnalyze,
}: {
  file: CvFile | null;
  busy?: boolean;
  onReplace: (file: File) => void;
  onDropped: () => void;
  onAnalyze?: () => void;
}) {
  const [dragOver, setDragOver] = useState(false);
  const [confirmDrop, setConfirmDrop] = useState(false);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function openFile() {
    if (!file) return;
    setOpening(true);
    setError(null);
    try {
      const signed = await documentsService.signedUrl(file.id);
      window.open(signed.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open this CV');
    } finally {
      setOpening(false);
    }
  }

  async function dropFile() {
    if (!file) return;
    setError(null);
    try {
      await documentsService.deleteCv(file.id);
      setConfirmDrop(false);
      onDropped();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not drop this CV');
    }
  }

  return (
    <div
      className={`rounded-2xl border border-dashed p-4 transition-colors ${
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
        const next = event.dataTransfer.files?.[0];
        if (next) onReplace(next);
      }}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--lavender-bg)] text-[var(--lavender-fg)]">
            <IconFile className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">
              {file ? file.name : 'Drop a CV here, or browse'}
            </p>
            <p className="mt-0.5 text-xs text-subtle">
              {file
                ? [file.size != null ? formatBytes(file.size) : null, 'PDF or DOCX, up to 5 MB']
                    .filter(Boolean)
                    .join(' · ')
                : 'PDF or DOCX, up to 5 MB. Drop a new file any time to replace it.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className={`${buttonClasses('secondary', 'sm')} cursor-pointer`}>
            {file ? 'Replace CV' : 'Browse'}
            <input
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="sr-only"
              disabled={busy}
              onChange={(event) => {
                const next = event.target.files?.[0];
                if (next) onReplace(next);
                event.target.value = '';
              }}
            />
          </label>
          {file && onAnalyze && (
            <Button size="sm" disabled={busy} onClick={onAnalyze}>
              Analyze
            </Button>
          )}
          {file && (
            <Button size="sm" variant="ghost" loading={opening} onClick={() => void openFile()}>
              Open
            </Button>
          )}
          {file && !confirmDrop && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmDrop(true)}>
              Drop CV
            </Button>
          )}
          {file && confirmDrop && (
            <>
              <Button size="sm" variant="danger" disabled={busy} onClick={() => void dropFile()}>
                Confirm drop
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmDrop(false)}>
                Keep
              </Button>
            </>
          )}
        </div>
      </div>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}
