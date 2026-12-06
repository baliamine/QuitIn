'use client';

import Link from "next/link";
import Image from "next/image";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { useLocale } from "@/components/i18n/LocaleProvider";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  screen,
}: {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  screen?: "login" | "register";
}) {
  const { t } = useLocale();
  const heading =
    screen === "login" ? t.auth.welcome : screen === "register" ? t.auth.join : (title ?? "");
  const lead =
    screen === "login"
      ? t.auth.welcomeBody
      : screen === "register"
        ? t.auth.joinBody
        : (subtitle ?? "");
  const foot =
    screen === "login" ? (
      <>
        {t.auth.help} <span className="font-medium text-muted">support@quitin.dev</span>
      </>
    ) : (
      footer
    );

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      <aside className="hidden border-r border-border bg-surface px-12 py-12 lg:flex lg:flex-col">
        <Link
          href="/"
          className="text-2xl font-bold tracking-tight text-foreground"
        >
          QUITIN
        </Link>

        <div className="flex flex-1 flex-col justify-center py-10">
          <div className="max-w-md">
            <h2 className="text-3xl font-semibold leading-tight text-foreground">
              {t.auth.heroTitle}
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-muted">{t.auth.heroBody}</p>
          </div>

          <div className="mt-10 w-full max-w-lg">
            <Image
              src="/img/jobHunt03.png"
              alt={t.auth.heroAlt}
              width={1040}
              height={720}
              className="h-auto w-full rounded-2xl object-contain"
              priority
            />
          </div>
        </div>
      </aside>

      <main className="relative flex min-h-screen flex-col px-5 py-8 sm:px-10">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="text-xl font-bold tracking-tight text-foreground lg:hidden"
          >
            QUITIN
          </Link>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-md">
            <div className="mb-7">
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                {heading}
              </h1>
              <p className="mt-2 text-sm text-muted">{lead}</p>
            </div>
            {children}
          </div>
        </div>

        {foot && <div className="text-center text-xs text-subtle">{foot}</div>}
      </main>
    </div>
  );
}
