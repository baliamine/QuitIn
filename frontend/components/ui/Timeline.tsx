export function Timeline({
  items,
}: {
  items: { id: string; at: string; label: string; detail?: string | null }[];
}) {
  if (items.length === 0) {
    return <p className="text-sm text-subtle">No activity yet.</p>;
  }
  return (
    <ol className="space-y-4">
      {items.map((item, index) => (
        <li key={item.id} className="relative pl-5">
          {index < items.length - 1 && (
            <span className="absolute left-[5px] top-3 h-[calc(100%+8px)] w-px bg-border" aria-hidden />
          )}
          <span className="absolute left-0 top-1.5 h-2.5 w-2.5 rounded-full bg-accent" aria-hidden />
          <p className="text-sm font-medium text-foreground">{item.label}</p>
          <p className="text-xs text-subtle">
            {new Date(item.at).toLocaleString(undefined, {
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            })}
          </p>
          {item.detail && <p className="mt-1 text-sm text-muted">{item.detail}</p>}
        </li>
      ))}
    </ol>
  );
}
