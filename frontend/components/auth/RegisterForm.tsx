'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { OAuthButtons } from '@/components/auth/OAuthButtons';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/hooks/useAuth';
import { useLocale } from '@/components/i18n/LocaleProvider';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';

interface FormState {
  name: string;
  email: string;
  username: string;
  password: string;
  confirmPassword: string;
  role: 'JOBSEEKER' | 'COMPANY';
}

function passwordScore(password: string) {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  return Math.min(score, 4);
}

const STRENGTH_LABELS = ['Too short', 'Weak', 'Okay', 'Good', 'Strong'];
const STRENGTH_COLORS = [
  'bg-red-500',
  'bg-orange-500',
  'bg-amber-500',
  'bg-lime-500',
  'bg-emerald-500',
];

export function RegisterForm() {
  const { register } = useAuth();
  const { t } = useLocale();
  const a = t.auth;
  const toast = useToast();
  const router = useRouter();
  const [form, setForm] = useState<FormState>({
    name: '',
    email: '',
    username: '',
    password: '',
    confirmPassword: '',
    role: 'JOBSEEKER',
  });
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const submitLock = useRef(false);

  const score = useMemo(() => passwordScore(form.password), [form.password]);

  useEffect(() => {
    router.prefetch('/feed');
  }, [router]);

  function validate() {
    const next: Partial<Record<keyof FormState, string>> = {};
    if (form.name.trim().length < 2) next.name = 'Please enter your name';
    else if (form.name.trim().length > 60) next.name = 'Name must be 60 characters or fewer';
    if (!/^\S+@\S+\.\S+$/.test(form.email)) next.email = 'Enter a valid email';
    if (!/^[a-zA-Z0-9_]{3,30}$/.test(form.username))
      next.username = '3–30 letters, numbers or underscores';
    if (form.password.length < 8) next.password = 'At least 8 characters';
    else if (form.password.length > 72) next.password = 'Password must be 72 characters or fewer';
    if (form.confirmPassword !== form.password) next.confirmPassword = 'Passwords do not match';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!validate() || submitLock.current) return;
    submitLock.current = true;
    setSubmitting(true);
    try {
      await register(form);
      toast.success('Welcome to QUITIN!');
      router.push('/feed');
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not create your account');
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <OAuthButtons action="Sign up" />

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {formError && (
          <div role="alert" className="alert-error rounded-lg px-3 py-2 text-sm">
            {formError}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Full name"
            name="name"
            placeholder="Ada Lovelace"
            autoComplete="name"
            value={form.name}
            error={errors.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <Input
            label="Username"
            name="username"
            placeholder="ada"
            autoComplete="username"
            value={form.username}
            error={errors.username}
            hint="How others find you"
            onChange={(e) => setForm({ ...form, username: e.target.value })}
          />
        </div>

        <Input
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={form.email}
          error={errors.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
        />

        <div>
          <p className="mb-1.5 text-sm font-medium text-foreground">{a.joining}</p>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                {
                  value: 'JOBSEEKER',
                  label: a.seeker,
                  hint: a.seekerHint,
                  active: 'border-role-jobseeker-border bg-role-jobseeker text-role-jobseeker-foreground',
                  idle: 'border-role-jobseeker-border/50 bg-role-jobseeker/30 hover:bg-role-jobseeker/50',
                },
                {
                  value: 'COMPANY',
                  label: a.company,
                  hint: a.companyHint,
                  active: 'border-role-company-border bg-role-company text-role-company-foreground',
                  idle: 'border-role-company-border/50 bg-role-company/30 hover:bg-role-company/50',
                },
              ] as const
            ).map((option) => {
              const selected = form.role === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setForm({ ...form, role: option.value })}
                  className={cn(
                    'rounded-lg border p-3 text-left transition-colors',
                    selected ? option.active : option.idle,
                  )}
                >
                  <span className={cn('block text-sm font-medium', selected ? 'text-inherit' : 'text-foreground')}>
                    {option.label}
                  </span>
                  <span className={cn('block text-xs', selected ? 'opacity-80' : 'text-subtle')}>
                    {option.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="password" className="text-sm font-medium text-foreground">
              Password
            </label>
            {form.password && (
              <span
                className={cn(
                  'text-xs font-medium',
                  score >= 3 ? 'text-emerald-500' : score >= 2 ? 'text-amber-500' : 'text-danger',
                )}
              >
                {STRENGTH_LABELS[score]}
              </span>
            )}
          </div>
          <div className="relative">
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="At least 8 characters"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="h-10 w-full rounded-lg border border-border bg-elevated px-3 pr-12 text-sm text-foreground placeholder:text-subtle focus:outline-none focus:ring-2 focus:ring-accent/60"
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-1.5 py-1 text-xs font-medium text-subtle hover:text-foreground"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </div>
          {form.password && (
            <div className="mt-1.5 flex gap-1">
              {[0, 1, 2, 3].map((index) => (
                <span
                  key={index}
                  className={cn(
                    'h-1 flex-1 rounded-full',
                    index < score ? STRENGTH_COLORS[score] : 'bg-border',
                  )}
                />
              ))}
            </div>
          )}
          {errors.password && <p className="mt-1 text-xs text-danger">{errors.password}</p>}
        </div>

        <Input
          label="Confirm password"
          name="confirmPassword"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="Repeat your password"
          value={form.confirmPassword}
          error={errors.confirmPassword}
          onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
        />

        <p className="text-xs leading-relaxed text-subtle">
          By creating an account you agree to keep QUITIN a respectful place for everyone. You can
          change your privacy settings at any time.
        </p>

        <Button type="submit" className="w-full" size="lg" loading={submitting}>
          Create account
        </Button>

        <p className="text-center text-sm text-subtle">
          Already have an account?{' '}
          <Link href="/login" className="font-medium text-accent hover:underline">
            Log in
          </Link>
        </p>
      </form>
    </div>
  );
}
