import { buildCvProfile, fitJob, roleMatchesTitle } from './cv-profile';

const CV = `Ada Lovelace
ada@analytical.dev
+216 55 123 456
Tunis, Tunisia

Summary
Mathematician and programmer who wrote the first algorithm for the analytical engine.

Experience
Analyst at Analytical Engines | 2019 - 2022
- Wrote the first computer algorithm
- Documented the analytical engine in detail

Education
University of London Mathematics 2016 - 2019

Skills
Mathematics, Algorithms, Programming, Analysis, SQL

Languages
English - Fluent
French - Professional

Projects
Analytical Engine notes
`;

describe('buildCvProfile', () => {
  it('drops facts the model invented and keeps facts that are in the CV', () => {
    const raw = JSON.stringify({
      fullName: 'Ada Lovelace',
      email: 'ada@google.com',
      phone: '+1 000 000',
      location: 'Paris',
      summary: 'Invented a new search engine at Google in 2024 with no basis in the file.',
      experience: [
        { title: 'Analyst', company: 'Analytical Engines', start: '2019', end: '2022', bullets: ['Wrote the first computer algorithm'] },
        { title: 'Director', company: 'Google', start: '2024', end: '2025', bullets: ['Led a secret lab'] },
      ],
      education: [{ school: 'University of London', degree: 'Mathematics', field: 'Mathematics' }],
      skills: ['Mathematics', 'Kubernetes', 'SQL'],
      languages: [{ name: 'English', level: 'Fluent' }, { name: 'Mandarin', level: 'Native' }],
      projects: [{ name: 'Analytical Engine notes', technologies: ['SQL'] }],
      bestRole: 'Data analyst',
      targetRoles: ['Research analyst', 'Data analyst'],
      seniority: 'senior',
      ats: { score: 80, strengths: ['Clear experience bullets'], issues: ['Short skills list'], keywordTips: ['Add the tools used in each role'] },
    });
    const profile = buildCvProfile(raw, CV);
    expect(profile.fullName).toBe('Ada Lovelace');
    expect(profile.email).toBe('ada@analytical.dev');
    expect(profile.phone).toContain('216');
    expect(profile.location).toContain('Tunis');
    expect(profile.experience.map((item) => item.company)).toEqual(['Analytical Engines']);
    expect(profile.skills).toEqual(expect.arrayContaining(['Mathematics', 'SQL']));
    expect(profile.skills).not.toContain('Kubernetes');
    expect(profile.languages.map((item) => item.name)).toEqual(['English']);
    expect(profile.education[0]?.school).toBe('University of London');
    expect(profile.projects[0]?.name).toBe('Analytical Engine notes');
    expect(profile.bestRole).toBe('Data analyst');
    expect(profile.targetRoles).toEqual(['Research analyst']);
    expect(profile.provider).toBeNull();
    expect(profile.ats.score).toBeGreaterThan(40);
    expect(profile.ats.score).toBeLessThanOrEqual(100);
  });

  it('reads sections from the CV text when the model returns nothing', () => {
    const profile = buildCvProfile('not json', CV);
    expect(profile.extractedBy).toBe('text');
    expect(profile.email).toBe('ada@analytical.dev');
    expect(profile.skills).toEqual(expect.arrayContaining(['Mathematics', 'SQL']));
    expect(profile.experience[0]?.title).toContain('Analyst');
    expect(profile.education[0]?.school.toLowerCase()).toContain('university of london');
    expect(profile.languages.map((item) => item.name)).toEqual(expect.arrayContaining(['English']));
    expect(profile.bestRole?.toLowerCase()).toContain('analyst');
  });
});

describe('buildCvProfile documents that are not CVs', () => {
  it('does not invent a candidate from an invoice', () => {
    const invoice = 'Invoice 1042\nBill to Acme Corp\nTotal due 400\nPayment terms 30 days\nThank you for your business.';
    const profile = buildCvProfile(
      JSON.stringify({
        isCv: false,
        documentKind: 'other',
        rejectReason: 'This is an invoice.',
        fullName: 'Ada Lovelace',
        skills: ['React'],
        experience: [{ title: 'Engineer', company: 'Acme Corp', bullets: [] }],
      }),
      invoice,
    );
    expect(profile.isCv).toBe(false);
    expect(profile.fullName).toBeNull();
    expect(profile.skills).toEqual([]);
    expect(profile.experience).toEqual([]);
    expect(profile.rejectReason).toBe('This is an invoice.');
  });
});

describe('fitJob', () => {
  it('ranks a matching offer above an unrelated one', () => {
    const profile = buildCvProfile('', CV);
    const close = fitJob(
      profile,
      { title: 'Data analyst', description: 'SQL, analysis, mathematics, and programming.', location: 'Tunis' },
      CV,
    );
    const far = fitJob(
      profile,
      { title: 'Pastry chef', description: 'Bake bread and decorate cakes in a hotel kitchen.', location: 'Lyon' },
      CV,
    );
    expect(close.score).toBeGreaterThan(far.score);
    expect(close.matched.map((term) => term.toLowerCase())).toEqual(expect.arrayContaining(['sql']));
  });

  it('keeps a role filter on the words that name the craft', () => {
    expect(roleMatchesTitle('Data analyst', 'Junior data analyst')).toBe(true);
    expect(roleMatchesTitle('Data analyst', 'Pastry chef')).toBe(false);
  });
});
