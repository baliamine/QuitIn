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

  it('reads a designed PDF whose headings and dates were extracted as spaced letters', () => {
    const designed = `French
English
Faculty of Economics and Management Sciences of Tunis FSEGT
Licence in Business Intelligence
2020-2023
F U N D A M E N T A L S K I L L S
Programming languages: Java Swing, C, PHP, JavaScript, Python.
L A N G U A G E S
E D U C A T I O N
J U N I O R W E B D E V E L O P E R
Farah Bali
Tunis
farah@example.com
53 260 984
PROFESSIONAL EXPERIENCES
Novencia- Zone4code
Full-stack JavaScript developer
j u l - P r e s e n t
Developed CRUD Functionality for Events Club API
Technologies : React.js, Node.js, MongoDB
A B O U T M E
I've recently graduated with a degree in Business Intelligence. My proficiency spans React, Node.js, MongoDB, PostgreSQL, and TypeScript.`;
    const profile = buildCvProfile('', designed);
    expect(profile.fullName).toBe('Farah Bali');
    expect(profile.email).toBe('farah@example.com');
    expect(profile.skills).toEqual(expect.arrayContaining(['JavaScript', 'React', 'Node.js', 'MongoDB']));
    expect(profile.experience[0]?.title.toLowerCase()).toContain('developer');
    expect(profile.experience[0]?.company).toMatch(/Novencia/i);
    expect(profile.education.some((item) => /faculty|fsegt/i.test(item.school))).toBe(true);
    expect(profile.languages.map((item) => item.name)).toEqual(expect.arrayContaining(['French', 'English']));
    expect(profile.ats.score).toBeGreaterThan(50);
    expect(profile.isCv).toBe(true);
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
