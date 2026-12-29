'use client';

import { useState } from 'react';
import { IconFile } from '@/components/layout/icons';
import { Button, buttonClasses } from '@/components/ui/Button';
import { documentsService } from '@/lib/services';
import { formatBytes, formatDate } from '@/lib/utils';

export interface CvRecord {
  id: string;
  name: string;
  size?: number;
  createdAt?: string;
  active?: boolean;
}

export function CvLibrary({
  files,
  activeId,
  busy,
  compact,
  onSelect,
  onUpload,
  onReplace,
  onDelete,
}: {
  files: CvRecord[];
  activeId: string | null;
  busy?: boolean;
  compact?: boolean;
  onSelect: (id: string) => void;
  onUpload: (file: File) => void;
  onReplace: (id: string, file: File) => void;
  onDelete: (id: string) => void;
}) {
  const [dragOver, setDragOver] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function openFile(id: string) {
    setOpeningId(id);
    setError(null);
    try {
      const signed = await documentsService.signedUrl(id);
      window.open(signed.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open this CV');
    } finally {
      setOpeningId(null);
    }
  }

  return (
    <section
      className={`rounded-3xl border p-4 transition-colors ${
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
        if (next) onUpload(next);
      }}
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-subtle">CV library</p>
          <h2 className="mt-1 text-lg font-semibold text-foreground">Choose the CV that represents you</h2>
          <p className="mt-1 text-sm text-muted">
            Only one CV is active. Analysis, swipe, and recommendations all use that file.
          </p>
        </div>
        <label className={`${buttonClasses('primary', 'sm')} cursor-pointer`}>
          Add a CV
          <input
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="sr-only"
            disabled={busy}
            onChange={(event) => {
              const next = event.target.files?.[0];
              if (next) onUpload(next);
              event.target.value = '';
            }}
          />
        </label>
      </div>

      {files.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-dashed border-border px-4 py-8 text-center">
          <p className="text-sm font-medium text-foreground">Drop a PDF or DOCX here</p>
          <p className="mt-1 text-xs text-subtle">Up to 5 MB. You can keep several versions and pick one.</p>
        </div>
      ) : (
        <ul className={`mt-4 grid gap-3 ${compact ? '' : 'md:grid-cols-2'}`}>
          {files.map((file) => {
            const active = file.id === activeId;
            return (
              <li
                key={file.id}
                className={`rounded-2xl border p-3 ${
                  active ? 'border-[var(--lavender-fg)] bg-[var(--lavender-bg)]/40' : 'border-border bg-elevated'
                }`}
              >
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--lavender-bg)] text-[var(--lavender-fg)]">
                    <IconFile className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate text-sm font-medium text-foreground">{file.name}</p>
                      {active && (
                        <span className="status-shortlisted shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-subtle">
                      {[file.size != null ? formatBytes(file.size) : null, file.createdAt ? formatDate(file.createdAt) : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {!active && (
                    <Button size="sm" disabled={busy} onClick={() => onSelect(file.id)}>
                      Use this CV
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" loading={openingId === file.id} onClick={() => void openFile(file.id)}>
                    Open
                  </Button>
                  <label className={`${buttonClasses('secondary', 'sm')} cursor-pointer`}>
                    Replace
                    <input
                      type="file"
                      accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      className="sr-only"
                      disabled={busy}
                      onChange={(event) => {
                        const next = event.target.files?.[0];
                        if (next) onReplace(file.id, next);
                        event.target.value = '';
                      }}
                    />
                  </label>
                  {confirmId !== file.id ? (
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmId(file.id)}>
                      Delete
                    </Button>
                  ) : (
                    <>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busy}
                        onClick={() => {
                          setConfirmId(null);
                          onDelete(file.id);
                        }}
                      >
                        Confirm delete
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmId(null)}>
                        Keep
                      </Button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
    </section>
  );
}
