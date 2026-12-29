export default function RootLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background" aria-busy="true" aria-label="Loading page">
      <span className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-border border-t-foreground" />
    </div>
  );
}
