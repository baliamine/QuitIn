'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button, buttonClasses } from '@/components/ui/Button';
import { recruitmentService, type CvProfile, type CvReport } from '@/lib/services';

const SECTION_LABELS: Record<string, string> = {
  contact: 'Contact',
  summary: 'Summary',
  experience: 'Experience',
  education: 'Education',
  skills: 'Skills',
  projects: 'Projects',
  languages: 'Languages',
  certifications: 'Certifications',
};

export function ReportView({ report, documentId }: { report: CvReport; documentId?: string }) {
  const profile = report.profile;
  const entries = Object.entries(report.signals);
  const score = profile?.ats.score ?? sectionScore(report);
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

  const offersHref = documentId
    ? `/ai/matches?documentId=${encodeURIComponent(documentId)}`
    : '/ai/matches';

  if (profile && profile.isCv === false) {
    return (
      <section className="rounded-2xl border border-border bg-surface p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Not a CV</p>
        <h2 className="mt-2 text-xl font-semibold text-foreground">This file is not a résumé</h2>
        <p className="mt-2 max-w-xl text-sm text-muted">
          {profile.rejectReason || 'The reader did not find résumé sections in this file. Upload a CV in PDF or DOCX.'}
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-4">
      <section className="grid gap-4 rounded-3xl border border-border bg-[radial-gradient(circle_at_top_left,var(--lavender-bg),transparent_40%),var(--surface)] p-5 lg:grid-cols-[180px_1fr]">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-wide text-subtle">ATS score</p>
          {score == null ? (
            <p className="mt-4 text-sm text-muted">No score. This file has no readable text.</p>
          ) : (
            <p className={`mx-auto mt-3 flex h-24 w-24 items-center justify-center rounded-full border-4 border-current text-3xl font-semibold tabular-nums ${scoreTone(score)}`}>
              {score}
            </p>
          )}
          {report.narrative.provider ? (
            <p className="status-shortlisted mx-auto mt-3 w-fit rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
              {report.narrative.provider}
            </p>
          ) : (
            <p className="mx-auto mt-3 w-fit rounded-full bg-elevated px-2.5 py-0.5 text-[11px] font-semibold text-muted">
              Text read
            </p>
          )}
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Best next role</p>
          <h2 className="mt-1 text-2xl font-semibold text-foreground">{profile?.bestRole || 'Upload a text CV to see a role'}</h2>
          {profile && (profile.seniority || profile.yearsExperience != null) && (
            <p className="mt-1 text-sm text-muted">
              {[profile.seniority, profile.yearsExperience != null ? `${profile.yearsExperience} years` : null]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          {!!profile?.targetRoles.length && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {profile.targetRoles.map((role) => (
                <li key={role}>
                  <Link
                    href={
                      documentId
                        ? `/ai/matches?documentId=${encodeURIComponent(documentId)}&role=${encodeURIComponent(role)}`
                        : `/ai/matches?role=${encodeURIComponent(role)}`
                    }
                    className="status-shortlisted inline-flex rounded-full px-2.5 py-1 text-xs font-medium"
                  >
                    {role}
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href={offersHref} className={`${buttonClasses('primary', 'sm')} mt-4 inline-flex`}>
            Recommend offers
          </Link>
        </div>
      </section>

      {profile && <PersonCard profile={profile} />}

      {profile && (profile.ats.strengths.length > 0 || profile.ats.issues.length > 0 || profile.ats.keywordTips.length > 0) && (
        <section className="grid gap-3 md:grid-cols-3">
          <AtsList title="ATS will like" items={profile.ats.strengths} tone="status-hired" />
          <AtsList title="ATS will miss" items={profile.ats.issues} tone="status-rejected" />
          <AtsList title="Keyword tips" items={profile.ats.keywordTips} tone="status-interview" />
        </section>
      )}

      {report.match && (
        <section className="rounded-2xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-foreground">Fit for this offer</h2>
            <span className={`${scoreTone(report.match.score)} rounded-full px-2.5 py-1 text-sm font-semibold tabular-nums`}>
              {report.match.score}
            </span>
          </div>
          <p className="mt-2 text-sm text-foreground">{report.match.basis}</p>
        </section>
      )}

      {profile && profile.experience.length > 0 && (
        <section className="rounded-2xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold text-foreground">Experience</h2>
          <ul className="mt-3 space-y-4">
            {profile.experience.map((item, index) => (
              <li key={`${item.company}-${item.title}-${index}`}>
                <p className="font-medium text-foreground">{item.title || 'Role'}</p>
                <p className="text-sm text-muted">
                  {[item.company, item.location, range(item.start, item.end)].filter(Boolean).join(' · ')}
                </p>
                {item.bullets.length > 0 && (
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-foreground">
                    {item.bullets.map((bullet) => (
                      <li key={bullet}>{bullet}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {profile && profile.education.length > 0 && (
        <section className="rounded-2xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold text-foreground">Education</h2>
          <ul className="mt-3 space-y-2">
            {profile.education.map((item, index) => (
              <li key={`${item.school}-${index}`}>
                <p className="font-medium text-foreground">{item.school}</p>
                <p className="text-sm text-muted">
                  {[item.degree, item.field, range(item.start, item.end)].filter(Boolean).join(' · ')}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!!profile?.skills.length && (
        <section className="rounded-2xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold text-foreground">Skills</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {profile.skills.map((skill) => (
              <li key={skill} className="status-shortlisted rounded-full px-2.5 py-1 text-xs font-medium">
                {skill}
              </li>
            ))}
          </ul>
        </section>
      )}

      {profile && (profile.projects.length > 0 || profile.languages.length > 0 || profile.certifications.length > 0) && (
        <div className="grid gap-3 md:grid-cols-3">
          {profile.projects.length > 0 && (
            <section className="rounded-2xl border border-border bg-surface p-4">
              <h2 className="text-sm font-semibold text-foreground">Projects</h2>
              <ul className="mt-2 space-y-2 text-sm">
                {profile.projects.map((project) => (
                  <li key={project.name}>
                    <p className="font-medium text-foreground">{project.name}</p>
                    {project.description && <p className="text-muted">{project.description}</p>}
                    {project.technologies.length > 0 && (
                      <p className="text-xs text-subtle">{project.technologies.join(', ')}</p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {profile.languages.length > 0 && (
            <section className="rounded-2xl border border-border bg-surface p-4">
              <h2 className="text-sm font-semibold text-foreground">Languages</h2>
              <ul className="mt-2 space-y-1 text-sm text-foreground">
                {profile.languages.map((language) => (
                  <li key={language.name}>
                    {language.name}
                    {language.level ? ` · ${language.level}` : ''}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {profile.certifications.length > 0 && (
            <section className="rounded-2xl border border-border bg-surface p-4">
              <h2 className="text-sm font-semibold text-foreground">Certifications</h2>
              <ul className="mt-2 space-y-1 text-sm text-foreground">
                {profile.certifications.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      <section className="rounded-2xl border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-foreground">Sections found</h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {entries.map(([key, present]) => (
            <li
              key={key}
              className={`flex items-center justify-between rounded-xl px-3 py-2 text-sm ${
                present ? 'status-hired' : 'status-rejected'
              }`}
            >
              <span className="font-medium">{SECTION_LABELS[key] || key}</span>
              <span>{present ? 'Present' : 'Missing'}</span>
            </li>
          ))}
        </ul>
      </section>

      {report.narrative.text && (
        <section className="rounded-2xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold text-foreground">ATS notes</h2>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground">{report.narrative.text}</p>
          {!report.narrative.provider && report.narrative.error && (
            <p className="mt-2 text-xs text-subtle">{report.narrative.error}</p>
          )}
        </section>
      )}

      {documentId && report.readable && (
        <section className="rounded-2xl border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold text-foreground">Rewrite from the CV text</h2>
          <p className="mt-1 text-xs text-subtle">Suggestions stay inside facts that are already in the file.</p>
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
            <div className="mt-3 space-y-2 rounded-xl bg-[var(--lavender-bg)] p-3 text-[var(--lavender-fg)]">
              <p className="whitespace-pre-wrap text-sm">{rewrite}</p>
              <Button size="sm" variant="ghost" onClick={() => void navigator.clipboard.writeText(rewrite)}>
                Copy suggestion
              </Button>
            </div>
          )}
        </section>
      )}
      {report.advisory && <p className="text-xs text-subtle">{report.advisory}</p>}
    </div>
  );
}

function PersonCard({ profile }: { profile: CvProfile }) {
  const contact = [profile.email, profile.phone, profile.location].filter(Boolean);
  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <h2 className="text-lg font-semibold text-foreground">{profile.fullName || 'Name not found in the file'}</h2>
      {profile.headline && <p className="mt-1 text-sm text-muted">{profile.headline}</p>}
      {contact.length > 0 && <p className="mt-2 text-sm text-foreground">{contact.join(' · ')}</p>}
      {profile.links.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {profile.links.map((link) => (
            <li key={link}>
              <a href={link} target="_blank" rel="noreferrer" className="text-sm text-accent underline">
                {link.replace(/^https?:\/\//, '')}
              </a>
            </li>
          ))}
        </ul>
      )}
      {profile.summary && <p className="mt-3 text-sm leading-relaxed text-foreground">{profile.summary}</p>}
    </section>
  );
}

function AtsList({ title, items, tone }: { title: string; items: string[]; tone: string }) {
  if (!items.length) return null;
  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <h2 className={`w-fit rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone}`}>{title}</h2>
      <ul className="mt-3 space-y-2 text-sm text-foreground">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </section>
  );
}

function range(start: string | null, end: string | null) {
  if (start && end) return `${start} – ${end}`;
  return start || end;
}

function sectionScore(report: CvReport) {
  const entries = Object.values(report.signals);
  if (!report.readable || !entries.length) return null;
  return Math.round((entries.filter(Boolean).length / entries.length) * 100);
}

function scoreTone(score: number) {
  if (score >= 70) return 'status-hired';
  if (score >= 40) return 'status-interview';
  return 'status-rejected';
}
