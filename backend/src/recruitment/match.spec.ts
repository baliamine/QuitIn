import { scoreMatch } from './match';

describe('scoreMatch', () => {
  it('scores overlap and lists only terms that are actually missing', () => {
    const report = scoreMatch(
      'TypeScript React engineer with PostgreSQL experience',
      'We need a TypeScript React engineer. GraphQL is required.',
    );
    expect(report.matched).toEqual(expect.arrayContaining(['typescript', 'react', 'engineer']));
    expect(report.missing).toContain('graphql');
    expect(report.missing).not.toContain('typescript');
    expect(report.score).toBeGreaterThan(0);
    expect(report.score).toBeLessThan(100);
  });

  it('returns zero when the job text has no usable terms', () => {
    expect(scoreMatch('React', 'and the of')).toMatchObject({ score: 0, matched: [], missing: [] });
  });
});
