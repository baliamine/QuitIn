import { forwardRef, useId } from 'react';
import { cn } from '@/lib/utils';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, label, error, hint, id, type = 'text', ...props },
  ref,
) {
  const generatedId = useId();
  const inputId = id || props.name || generatedId;
  return (
    <div className="w-full">
      {label && (
        <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-foreground">
          {label}
        </label>
      )}
      <input
        ref={ref}
        id={inputId}
        className={cn(
          'h-10 w-full rounded-lg border bg-elevated px-3 text-sm text-foreground placeholder:text-subtle',
          'transition-colors focus:outline-none focus:ring-2 focus:ring-accent/60',
          error ? 'border-red-500/60' : 'border-border hover:border-strong',
          className,
        )}
        {...props}
        type={type}
      />
      {error ? (
        <p className="mt-1.5 text-xs text-danger">{error}</p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-subtle">{hint}</p>
      ) : null}
    </div>
  );
});

/** Always masked. Callers cannot switch this field to visible text. */
export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputProps, 'type'>>(
  function PasswordInput({ className, autoComplete = 'current-password', ...props }, ref) {
    return (
      <Input
        ref={ref}
        {...props}
        type="password"
        autoComplete={autoComplete}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        className={cn('tracking-[0.2em] placeholder:tracking-normal', className)}
      />
    );
  },
);

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { className, label, error, id, ...props },
  ref,
) {
  const generatedId = useId();
  const inputId = id || props.name || generatedId;
  return (
    <div className="w-full">
      {label && (
        <label htmlFor={inputId} className="mb-1.5 block text-sm font-medium text-foreground">
          {label}
        </label>
      )}
      <textarea
        ref={ref}
        id={inputId}
        className={cn(
          'wrap-anywhere w-full resize-none rounded-lg border bg-elevated px-3 py-2.5 text-sm text-foreground placeholder:text-subtle',
          'transition-colors focus:outline-none focus:ring-2 focus:ring-accent/60',
          error ? 'border-red-500/60' : 'border-border hover:border-strong',
          className,
        )}
        {...props}
      />
      {error && <p className="mt-1.5 text-xs text-danger">{error}</p>}
    </div>
  );
});
