export function Stepper({
  steps,
  current,
}: {
  steps: string[];
  current: number;
}) {
  return (
    <ol className="flex gap-2 overflow-x-auto pb-1" aria-label="Application steps">
      {steps.map((label, index) => {
        const state = index < current ? 'done' : index === current ? 'current' : 'upcoming';
        return (
          <li key={label} className="min-w-[7.5rem] flex-1">
            <div
              className={`h-1 rounded-full ${
                state === 'upcoming' ? 'bg-elevated' : 'bg-accent'
              }`}
            />
            <p
              className={`mt-2 text-xs font-medium ${
                state === 'current' ? 'text-foreground' : 'text-subtle'
              }`}
            >
              <span className="sr-only">{state === 'current' ? 'Current: ' : ''}</span>
              {index + 1}. {label}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
