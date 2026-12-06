/** Splits a query so "junior react tunis" matches each word, not only the full phrase. */
export function searchTokens(raw: string | undefined): string[] {
  const query = (raw ?? '').trim();
  if (!query) return [];
  const parts = query
    .split(/\s+/)
    .map((part) => part.replace(/^@+/, '').trim())
    .filter((part) => part.length > 0);
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const key = part.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(part);
    if (unique.length === 5) break;
  }
  return unique.length ? unique : [query];
}
