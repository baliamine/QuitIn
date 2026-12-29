'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { IconBriefcase, IconClock, IconFile, IconPin, IconQuestion, IconSalary } from '@/components/layout/icons';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { OfferIllustration } from '@/components/ui/Illustrations';
import { Input, Textarea } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/hooks/useAuth';
import { jobsService } from '@/lib/services';
import type { JobType } from '@/types';

function parseSalary(value: string) {
  if (!value.trim()) return undefined;
  const amount = Number(value);
  if (!Number.isInteger(amount) || amount < 0) {
    throw new Error('Salary must be a whole number');
  }
  return amount;
}

const TYPES: { value: JobType; label: string; hint: string }[] = [
  { value: 'FULL_TIME', label: 'Full-time', hint: 'Ongoing role' },
  { value: 'PART_TIME', label: 'Part-time', hint: 'Fewer hours' },
  { value: 'CONTRACT', label: 'Contract', hint: 'Fixed term' },
  { value: 'INTERNSHIP', label: 'Internship', hint: 'Early career' },
];

export default function NewJobPage() {
  const router = useRouter();
  const toast = useToast();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && user?.role !== 'COMPANY') router.replace('/jobs');
  }, [loading, user, router]);

  const [form, setForm] = useState({
    title: '',
    description: '',
    location: '',
    type: 'FULL_TIME' as JobType,
    salaryMin: '',
    salaryMax: '',
  });
  const [questions, setQuestions] = useState<string[]>(['']);
  const [saving, setSaving] = useState(false);

  if (loading || user?.role !== 'COMPANY') return null;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const job = await jobsService.create({
        title: form.title,
        description: form.description,
        location: form.location,
        type: form.type,
        salaryMin: parseSalary(form.salaryMin),
        salaryMax: parseSalary(form.salaryMax),
        questions: questions
          .map((prompt) => prompt.trim())
          .filter(Boolean)
          .map((prompt) => ({ prompt: prompt.slice(0, 300), required: true })),
      });
      toast.success('Job offer posted');
      router.push(`/jobs/${job.id}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not post the job');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5">
      <div className="flex items-center gap-4">
        <OfferIllustration className="h-20 w-28 shrink-0" />
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Post a job offer</h1>
          <p className="mt-1 text-sm text-muted">
            A clear title, location, and description is what candidates and the matcher compare against.
          </p>
        </div>
      </div>
      <Card>
        <form onSubmit={submit} className="space-y-5">
          <Field icon={<IconBriefcase className="h-4 w-4" />} label="Role">
            <Input
              name="title"
              label="Job title"
              required
              placeholder="Product designer"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </Field>
          <Field icon={<IconPin className="h-4 w-4" />} label="Where">
            <Input
              name="location"
              label="Location"
              required
              placeholder="Tunis · Hybrid"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
            />
          </Field>
          <fieldset>
            <legend className="mb-2 flex items-center gap-2 text-sm font-medium text-foreground">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--peach-bg)] text-[var(--peach-fg)]">
                <IconClock className="h-4 w-4" />
              </span>
              Employment type
            </legend>
            <div className="grid grid-cols-2 gap-2">
              {TYPES.map((option) => {
                const selected = form.type === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setForm({ ...form, type: option.value })}
                    className={`rounded-xl border px-3 py-2 text-left text-sm transition-colors ${
                      selected
                        ? 'border-transparent bg-[var(--lavender-bg)] text-[var(--lavender-fg)]'
                        : 'border-border bg-elevated text-foreground hover:border-strong'
                    }`}
                    aria-pressed={selected}
                  >
                    <span className="block font-medium">{option.label}</span>
                    <span className={`block text-xs ${selected ? 'opacity-80' : 'text-subtle'}`}>{option.hint}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>
          <Field icon={<IconSalary className="h-4 w-4" />} label="Pay range">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                name="salaryMin"
                label="Minimum salary (optional)"
                type="number"
                min={0}
                step={1}
                value={form.salaryMin}
                onChange={(e) => setForm({ ...form, salaryMin: e.target.value })}
              />
              <Input
                name="salaryMax"
                label="Maximum salary (optional)"
                type="number"
                min={0}
                step={1}
                value={form.salaryMax}
                onChange={(e) => setForm({ ...form, salaryMax: e.target.value })}
              />
            </div>
          </Field>
          <Field icon={<IconFile className="h-4 w-4" />} label="The offer">
            <Textarea
              name="description"
              label="Description"
              required
              rows={10}
              placeholder="What the person will do, and which skills must already be in their profile."
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </Field>
          <fieldset className="space-y-2">
            <legend className="flex items-center gap-2 text-sm font-medium text-foreground">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--cyan-bg)] text-[var(--cyan-fg)]">
                <IconQuestion className="h-4 w-4" />
              </span>
              Screening questions
            </legend>
            <p className="text-xs text-subtle">Optional. Candidates answer these before they submit.</p>
            {questions.map((question, index) => (
              <Input
                key={index}
                name={`question-${index}`}
                aria-label={`Screening question ${index + 1}`}
                value={question}
                placeholder="Ask something specific about the role"
                onChange={(event) =>
                  setQuestions((current) =>
                    current.map((item, itemIndex) => (itemIndex === index ? event.target.value : item)),
                  )
                }
              />
            ))}
            {questions.length < 8 && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setQuestions((current) => [...current, ''])}>
                Add question
              </Button>
            )}
          </fieldset>
          <div className="flex justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="ghost" onClick={() => router.back()}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Publish job
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

function Field({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-subtle">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--blue-bg)] text-[var(--blue-fg)]">{icon}</span>
        {label}
      </p>
      {children}
    </section>
  );
}
