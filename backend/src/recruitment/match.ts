const STOP = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'in', 'into', 'is', 'it',
  'of', 'on', 'or', 'our', 'that', 'the', 'their', 'this', 'to', 'we', 'with', 'you', 'your',
  'will', 'have', 'has', 'not', 'but', 'can', 'able', 'using', 'use', 'work', 'working',
  'role', 'job', 'team', 'about', 'who', 'what', 'when', 'where', 'years', 'year', 'plus',
]);

/** Generic recruiting words. They stay out of the score so a long description cannot bury a real skill match. */
const FILLER = new Set([
  'need', 'needs', 'needed', 'required', 'requirement', 'requirements', 'looking', 'join',
  'including', 'include', 'strong', 'good', 'great', 'new', 'per', 'within', 'across', 'such',
  'well', 'also', 'other', 'more', 'than', 'over', 'preferred', 'must', 'should', 'ability',
  'responsibilities', 'responsibility', 'qualifications', 'qualification', 'benefits', 'benefit',
  'opportunity', 'opportunities', 'company', 'candidate', 'candidates', 'experience', 'experienced',
  'knowledge', 'based', 'etc', 'please', 'apply', 'application', 'position', 'positions',
  'responsible', 'responsibly', 'skills', 'skill', 'duties', 'duty', 'ideal', 'successful',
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
 * Title words count more than the rest of the description, and filler words
 * do not dilute the score. A term is "missing" only when it appears in the job
 * and not in the candidate text.
 */
export function scoreMatch(candidateText: string, jobText: string): MatchReport {
  const candidateTerms = new Set(keywords(candidateText));
  const jobTerms = keywords(jobText);
  const matched = jobTerms.filter((term) => candidateTerms.has(term));
  const missing = jobTerms.filter((term) => !candidateTerms.has(term));

  const lines = jobText.split('\n');
  const hasTitle = lines.length > 1 && lines[0].trim().length > 0;
  const titleTerms = hasTitle ? keywords(lines[0]) : [];
  const focusSource = hasTitle ? lines.slice(1).join('\n') : jobText;
  const focus = [...new Set(keywords(focusSource).filter((term) => !FILLER.has(term)))];
  const focusHits = focus.filter((term) => candidateTerms.has(term));
  const titleHits = titleTerms.filter((term) => candidateTerms.has(term)).length;
  const denom = Math.min(Math.max(focus.length, 1), 18);
  const coverage = focus.length === 0 ? 0 : Math.min(1, focusHits.length / denom);
  const titleCoverage = titleTerms.length ? titleHits / titleTerms.length : coverage;
  const score =
    focus.length === 0 && titleTerms.length === 0
      ? 0
      : Math.round((hasTitle ? titleCoverage * 0.55 + coverage * 0.45 : coverage) * 100);

  return {
    score,
    matched: matched.slice(0, 16),
    missing: missing.slice(0, 16),
    basis: 'Shared words between the job and the profile or CV, with the job title weighted higher. Nothing is inferred beyond those texts.',
  };
}
