'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { OAuthButtons } from '@/components/auth/OAuthButtons';
import { useAuth } from '@/hooks/useAuth';
import { useLocale } from '@/components/i18n/LocaleProvider';
import { ApiError } from '@/lib/api';

export function LoginForm({
  redirectTo,
  notice,
}: {
  redirectTo?: string;
  notice?: string;
}) {
  const { login } = useAuth();
  const { t } = useLocale();
  const a = t.auth;
  const router = useRouter();
  const [form, setForm] = useState({ email: '', password: '', rememberMe: true });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const submitLock = useRef(false);

  useEffect(() => {
    router.prefetch(redirectTo || '/feed');
  }, [router, redirectTo]);

  function validate() {
    const next: Record<string, string> = {};
    if (!form.email.trim()) next.email = a.emailRequired;
    else if (!/^\S+@\S+\.\S+$/.test(form.email)) next.email = a.emailInvalid;
    if (!form.password) next.password = a.passwordRequired;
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
      await login(form);
      router.push(redirectTo || '/feed');
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not log you in');
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      {notice && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-200">
          {notice}
        </div>
      )}

      <OAuthButtons action={a.login} />

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {formError && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-danger">
            {formError}
          </div>
        )}

        <Input
          label={a.email}
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={form.email}
          error={errors.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
        />

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="password" className="text-sm font-medium text-foreground">
              {a.password}
            </label>
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-accent hover:underline"
            >
              {a.forgot}
            </Link>
          </div>
          <div className="relative">
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="••••••••"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="h-10 w-full rounded-lg border border-border bg-elevated px-3 pr-12 text-sm text-foreground placeholder:text-subtle focus:outline-none focus:ring-2 focus:ring-accent/60"
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded px-1.5 py-1 text-xs font-medium text-subtle hover:text-foreground"
            >
              {showPassword ? a.hide : a.show}
            </button>
          </div>
          {errors.password && <p className="mt-1 text-xs text-danger">{errors.password}</p>}
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-sm text-muted">
          <input
            type="checkbox"
            checked={form.rememberMe}
            onChange={(e) => setForm({ ...form, rememberMe: e.target.checked })}
            className="h-4 w-4 rounded border-border bg-elevated accent-accent"
          />
          {a.remember}
        </label>

        <Button type="submit" className="w-full" size="lg" loading={submitting}>
          {a.login}
        </Button>

        <p className="text-center text-sm text-subtle">
          {a.noAccount}{' '}
          <Link href="/register" className="font-medium text-accent hover:underline">
            {a.create}
          </Link>
        </p>
      </form>
    </div>
  );
}
