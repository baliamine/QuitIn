const STOP = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'in', 'into', 'is', 'it',
  'of', 'on', 'or', 'our', 'that', 'the', 'their', 'this', 'to', 'we', 'with', 'you', 'your',
  'will', 'have', 'has', 'not', 'but', 'can', 'able', 'using', 'use', 'work', 'working',
  'role', 'job', 'team', 'about', 'who', 'what', 'when', 'where', 'years', 'year', 'plus',
]);

export function keywords(text: string): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const raw of text.toLowerCase().split(/[^a-z0-9+#.]/)) {
    const term = raw.replace(/^\.+|\.+$/g, '');
    if (term.length < 2 || term.length > 32 || STOP.has(term) || seen.has(term)) continue;
    seen.add(term);
    terms.push(term);
  }
  return terms;
}

export interface MatchReport {
  score: number;
  matched: string[];
  missing: string[];
  basis: string;
}

/**
 * Scores overlap between text the candidate actually supplied and the job text.
 * A term is "missing" only when it appears in the job and not in the candidate text.
 */
export function scoreMatch(candidateText: string, jobText: string): MatchReport {
  const jobTerms = keywords(jobText);
  const candidateTerms = new Set(keywords(candidateText));
  const matched = jobTerms.filter((term) => candidateTerms.has(term));
  const missing = jobTerms.filter((term) => !candidateTerms.has(term));
  const score = jobTerms.length === 0 ? 0 : Math.round((matched.length / jobTerms.length) * 100);
  return {
    score,
    matched: matched.slice(0, 16),
    missing: missing.slice(0, 16),
    basis: 'Shared words between the job text and the profile or CV. Nothing is inferred beyond those texts.',
  };
}
