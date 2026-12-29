import Image from 'next/image';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/Button';
import { CvIllustration, JobsIllustration, MatchIllustration, OfferIllustration } from '@/components/ui/Illustrations';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

const PATHS = [
  {
    title: 'For candidates',
    body: 'Keep a profile, save roles, and apply with the same CV the analyzer reads.',
    points: ['Recommended jobs from your skills', 'Application status you can actually see', 'Interview times in your timezone'],
    href: '/register',
    label: 'Create a candidate account',
    art: <JobsIllustration className="h-24 w-32" />,
  },
  {
    title: 'For companies',
    body: 'Post an offer, move people through a pipeline, and rank applicants without auto-rejecting anyone.',
    points: ['Job offers with screening questions', 'A board for every status', 'CV notes that stay advisory'],
    href: '/register',
    label: 'Create a company account',
    art: <OfferIllustration className="h-24 w-32" />,
  },
];

const STEPS = [
  {
    step: '01',
    title: 'Show the work',
    body: 'A headline, skills, and a PDF or DOCX are enough for matching to start.',
  },
  {
    step: '02',
    title: 'Read the CV',
    body: 'The analyzer pulls text from the file and asks Gemini, with Grok as a backup, to comment only on what is there.',
  },
  {
    step: '03',
    title: 'Move the process',
    body: 'Save a role, apply, then follow submitted, interview, offer, and hired as colored statuses.',
  },
];

const FEATURES = [
  {
    title: 'CV analyzer',
    body: 'Section checks come from the document. Written notes come from Gemini, then Grok if Gemini is unavailable.',
    tone: 'bg-[var(--lavender-bg)] text-[var(--lavender-fg)]',
  },
  {
    title: 'Job recommendations',
    body: 'Scores weigh the job title and the words that actually appear in your profile or CV.',
    tone: 'bg-[var(--cyan-bg)] text-[var(--cyan-fg)]',
  },
  {
    title: 'Saved roles',
    body: 'Compare up to three offers, leave a private note, and drop roles that have closed.',
    tone: 'bg-[var(--peach-bg)] text-[var(--peach-fg)]',
  },
  {
    title: 'Pipeline',
    body: 'Companies move candidates by status. Each status has its own pastel chip, not just a text color.',
    tone: 'bg-[var(--mint-bg)] text-[var(--mint-fg)]',
  },
  {
    title: 'Interviews',
    body: 'Invitations, responses, and calendar files live next to the application.',
    tone: 'bg-[var(--blush-bg)] text-[var(--blush-fg)]',
  },
  {
    title: 'Messages',
    body: 'Talk to a company or a candidate without leaving the hiring thread.',
    tone: 'bg-[var(--blue-bg)] text-[var(--blue-fg)]',
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
          <Link href="/" className="flex min-w-0 items-center gap-2 text-xl font-bold tracking-tight text-foreground">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--lavender-bg)] text-sm text-[var(--lavender-fg)]">
              Q
            </span>
            <span className="hidden min-[360px]:inline">QUITIN</span>
          </Link>
          <nav className="hidden items-center gap-6 text-sm text-muted md:flex">
            <a href="#paths" className="hover:text-foreground">
              Who it is for
            </a>
            <a href="#how" className="hover:text-foreground">
              How it works
            </a>
            <a href="#product" className="hover:text-foreground">
              Product
            </a>
          </nav>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <ThemeToggle />
            <Link href="/login" className={buttonClasses('ghost', 'sm', 'whitespace-nowrap px-2 sm:px-3')}>
              Log in
            </Link>
            <Link href="/register" className={buttonClasses('primary', 'sm', 'whitespace-nowrap px-2 sm:px-3')}>
              Get started
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-16 md:grid-cols-[1.05fr_0.95fr] md:py-24">
          <div>
            <p className="mb-4 inline-flex rounded-full bg-[var(--lavender-bg)] px-3 py-1 text-xs font-semibold text-[var(--lavender-fg)]">
              Hiring workspace for candidates and companies
            </p>
            <h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
              Grow your tech career, from a saved role to a signed offer.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-muted">
              QUITIN is where a candidate keeps a CV, compares jobs, and tracks every status, and where a company posts an offer and moves people through the pipeline.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/register" className={buttonClasses('primary', 'lg')}>
                Create an account
              </Link>
              <Link href="/login" className={buttonClasses('secondary', 'lg')}>
                Log in
              </Link>
            </div>
            <dl className="mt-10 grid grid-cols-3 gap-3">
              {[
                ['CV', 'Read from the file'],
                ['Match', 'Title-weighted'],
                ['Status', 'Color and label'],
              ].map(([title, body]) => (
                <div key={title} className="rounded-2xl border border-border bg-surface px-3 py-3">
                  <dt className="text-sm font-semibold text-foreground">{title}</dt>
                  <dd className="mt-1 text-xs text-muted">{body}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="relative">
            <div className="overflow-hidden rounded-[28px] border border-border bg-surface shadow-[var(--shadow)]">
              <Image
                src="/img/jobHunt03.png"
                alt="Illustration of someone preparing an application"
                width={1040}
                height={720}
                priority
                className="h-auto w-full object-cover"
              />
            </div>
            <div className="absolute -bottom-5 left-5 right-5 flex items-center gap-3 rounded-2xl border border-border bg-surface/95 p-3 shadow-[var(--shadow)] backdrop-blur sm:left-auto sm:w-72">
              <MatchIllustration className="h-14 w-20 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-foreground">Match stays advisory</p>
                <p className="text-xs text-muted">A score never rejects a candidate on its own.</p>
              </div>
            </div>
          </div>
        </section>

        <section id="paths" className="mx-auto grid max-w-6xl gap-4 px-6 pb-8 pt-10 md:grid-cols-2">
          {PATHS.map((path) => (
            <article key={path.title} className="rounded-3xl border border-border bg-surface p-6">
              {path.art}
              <h2 className="mt-4 text-xl font-semibold text-foreground">{path.title}</h2>
              <p className="mt-2 text-sm leading-6 text-muted">{path.body}</p>
              <ul className="mt-4 space-y-2">
                {path.points.map((point) => (
                  <li key={point} className="flex items-center gap-2 text-sm text-foreground">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--mint-fg)]" />
                    {point}
                  </li>
                ))}
              </ul>
              <Link href={path.href} className={`${buttonClasses('secondary', 'sm')} mt-5`}>
                {path.label}
              </Link>
            </article>
          ))}
        </section>

        <section id="how" className="border-y border-border bg-surface/60">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 py-16 md:grid-cols-2">
            <div className="grid grid-cols-2 gap-3">
              <Image
                src="/img/jobHunt.png"
                alt="People reviewing opportunities together"
                width={640}
                height={480}
                className="h-40 w-full rounded-2xl object-cover sm:h-52"
              />
              <Image
                src="/img/jobHunt02.png"
                alt="A desk prepared for an interview"
                width={640}
                height={480}
                className="mt-6 h-40 w-full rounded-2xl object-cover sm:h-52"
              />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-subtle">How it works</p>
              <h2 className="mt-2 text-3xl font-semibold text-foreground">Three steps, then the status is visible.</h2>
              <ol className="mt-6 space-y-4">
                {STEPS.map((item) => (
                  <li key={item.step} className="flex gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--lavender-bg)] text-xs font-semibold text-[var(--lavender-fg)]">
                      {item.step}
                    </span>
                    <div>
                      <p className="font-medium text-foreground">{item.title}</p>
                      <p className="mt-1 text-sm leading-6 text-muted">{item.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section id="product" className="mx-auto max-w-6xl px-6 py-16">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Inside the product</p>
              <h2 className="mt-2 text-3xl font-semibold text-foreground">Built for the hiring loop, not a generic feed.</h2>
            </div>
            <CvIllustration className="h-20 w-28" />
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => (
              <article key={feature.title} className="rounded-2xl border border-border bg-surface p-5">
                <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${feature.tone}`}>
                  {feature.title}
                </span>
                <p className="mt-3 text-sm leading-6 text-muted">{feature.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 pb-16">
          <div className="overflow-hidden rounded-3xl border border-border bg-surface md:grid md:grid-cols-[1.1fr_0.9fr]">
            <div className="p-8 sm:p-10">
              <h2 className="text-3xl font-semibold text-foreground">Open QUITIN and keep the next role moving.</h2>
              <p className="mt-3 max-w-md text-sm leading-6 text-muted">
                Candidates and companies use the same statuses, so “under review” means the same thing on both sides.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/register" className={buttonClasses('primary', 'lg')}>
                  Get started
                </Link>
                <Link href="/login" className={buttonClasses('secondary', 'lg')}>
                  I already have an account
                </Link>
              </div>
            </div>
            <Image
              src="/img/jobHunt01.jpg"
              alt="A calm workspace for reviewing applications"
              width={900}
              height={700}
              className="h-full max-h-80 w-full object-cover md:max-h-none"
            />
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-6 py-8 text-sm text-subtle sm:flex-row sm:items-center sm:justify-between">
          <span>© {new Date().getFullYear()} QUITIN</span>
          <div className="flex gap-4">
            <Link href="/login" className="hover:text-foreground">
              Log in
            </Link>
            <Link href="/register" className="hover:text-foreground">
              Create account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
