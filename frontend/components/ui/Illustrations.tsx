export function CvIllustration({ className = 'h-28 w-36' }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 120" className={className} aria-hidden>
      <rect x="28" y="10" width="78" height="100" rx="12" fill="var(--lavender-bg)" />
      <rect x="46" y="18" width="78" height="100" rx="12" fill="var(--surface)" stroke="var(--border)" />
      <rect x="60" y="34" width="36" height="6" rx="3" fill="var(--mint-bg)" />
      <rect x="60" y="48" width="48" height="4" rx="2" fill="var(--blue-bg)" />
      <rect x="60" y="58" width="40" height="4" rx="2" fill="var(--peach-bg)" />
      <rect x="60" y="74" width="50" height="4" rx="2" fill="var(--blush-bg)" />
      <rect x="60" y="84" width="32" height="4" rx="2" fill="var(--cyan-bg)" />
      <circle cx="118" cy="86" r="16" fill="var(--mint-bg)" />
      <path d="M111 86.5 116 91.5 126 80" fill="none" stroke="var(--mint-fg)" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function JobsIllustration({ className = 'h-28 w-36' }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 120" className={className} aria-hidden>
      <rect x="18" y="28" width="124" height="74" rx="16" fill="var(--blue-bg)" />
      <rect x="38" y="16" width="28" height="16" rx="6" fill="var(--peach-bg)" />
      <rect x="46" y="42" width="68" height="8" rx="4" fill="var(--surface)" />
      <rect x="46" y="58" width="52" height="6" rx="3" fill="var(--lavender-bg)" />
      <rect x="46" y="72" width="40" height="14" rx="7" fill="var(--mint-bg)" />
      <circle cx="122" cy="78" r="14" fill="var(--blush-bg)" />
      <path d="M122 71 v14 M115 78 h14" stroke="var(--blush-fg)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function OfferIllustration({ className = 'h-24 w-32' }: { className?: string }) {
  return (
    <svg viewBox="0 0 140 110" className={className} aria-hidden>
      <rect x="16" y="22" width="108" height="72" rx="16" fill="var(--peach-bg)" />
      <rect x="32" y="36" width="76" height="44" rx="10" fill="var(--surface)" />
      <path d="M48 50 h28 M48 60 h40 M48 70 h22" stroke="var(--peach-fg)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="104" cy="28" r="12" fill="var(--mint-bg)" />
      <path d="M99 28.2 102.5 32 110 24" fill="none" stroke="var(--mint-fg)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function SuccessIllustration({ className = 'h-28 w-36' }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 120" className={className} aria-hidden>
      <circle cx="80" cy="60" r="36" fill="var(--mint-bg)" />
      <circle cx="80" cy="60" r="22" fill="var(--surface)" />
      <path d="M70 61.5 77 68.5 92 52" fill="none" stroke="var(--mint-fg)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="36" cy="34" r="6" fill="var(--lavender-bg)" />
      <circle cx="126" cy="30" r="5" fill="var(--peach-bg)" />
      <circle cx="122" cy="92" r="7" fill="var(--cyan-bg)" />
    </svg>
  );
}

export function MatchIllustration({ className = 'h-28 w-36' }: { className?: string }) {
  return (
    <svg viewBox="0 0 160 120" className={className} aria-hidden>
      <circle cx="58" cy="60" r="28" fill="var(--lavender-bg)" />
      <circle cx="102" cy="60" r="28" fill="var(--cyan-bg)" />
      <circle cx="80" cy="60" r="10" fill="var(--surface)" />
      <path d="M76 60.5 79 63.5 85 56.5" fill="none" stroke="var(--mint-fg)" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
