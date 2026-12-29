import { keywords, scoreMatch } from './match';

export interface CvExperience {
  title: string;
  company: string;
  location: string | null;
  start: string | null;
  end: string | null;
  bullets: string[];
}

export interface CvEducation {
  school: string;
  degree: string | null;
  field: string | null;
  start: string | null;
  end: string | null;
}

export interface CvProject {
  name: string;
  description: string | null;
  technologies: string[];
}

export interface CvLanguage {
  name: string;
  level: string | null;
}

export interface CvAts {
  score: number;
  strengths: string[];
  issues: string[];
  keywordTips: string[];
}

export interface CvProfile {
  fullName: string | null;
  headline: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  links: string[];
  summary: string | null;
  experience: CvExperience[];
  education: CvEducation[];
  skills: string[];
  languages: CvLanguage[];
  certifications: string[];
  projects: CvProject[];
  seniority: string | null;
  yearsExperience: number | null;
  targetRoles: string[];
  bestRole: string | null;
  ats: CvAts;
  provider: string | null;
  extractedBy: 'model' | 'text';
  isCv: boolean;
  documentKind: string | null;
  rejectReason: string | null;
}

export const CV_EXTRACT_SYSTEM = `You are an ATS résumé parser for QUITIN.
Return one JSON object and nothing else. No markdown.
The text may be English or French. Headings may be Summary, Work Experiences, Skills, Projects, Education, Certifications, Languages, or Résumé, Expériences, Compétences, Projets, Formation, Certifications, Langues.
Extract every section that is present: every job, every school, every skill (including skills grouped under languages, frontend, backend, databases, or tools), every project, every certification, and every language.
A company or city line often sits directly above the job title. Attach it to that job.
Some PDF fonts glue words together, such as "BaliFULL". Split the name from the headline.
Copy facts from the text. If a fact is absent, use null or [].
Never invent a name, email, phone, employer, school, date, skill, language, certification, or project.
You may infer only these fields from the copied facts: seniority, yearsExperience, targetRoles, bestRole, and ats.
bestRole is the single job title this person is best qualified for next.
targetRoles is up to five other titles they could apply to.
ats.score is an integer from 0 to 100 for how well this CV would pass an applicant tracking system.
If the document is not a résumé or CV (invoice, contract, article, brochure, letter, or unrelated file), set isCv to false, documentKind to "other", explain why in rejectReason, and leave the person arrays empty.

Schema:
{
  "isCv": boolean,
  "documentKind": "cv" | "other",
  "rejectReason": string | null,
  "fullName": string | null,
  "headline": string | null,
  "email": string | null,
  "phone": string | null,
  "location": string | null,
  "links": string[],
  "summary": string | null,
  "experience": [{"title": string, "company": string, "location": string | null, "start": string | null, "end": string | null, "bullets": string[]}],
  "education": [{"school": string, "degree": string | null, "field": string | null, "start": string | null, "end": string | null}],
  "skills": string[],
  "languages": [{"name": string, "level": string | null}],
  "certifications": string[],
  "projects": [{"name": string, "description": string | null, "technologies": string[]}],
  "seniority": "intern" | "junior" | "mid" | "senior" | "lead" | null,
  "yearsExperience": number | null,
  "targetRoles": string[],
  "bestRole": string | null,
  "ats": {"score": number, "strengths": string[], "issues": string[], "keywordTips": string[]}
}`;

const SENIORITY = new Set(['intern', 'junior', 'mid', 'senior', 'lead']);

const ROLE_NOISE = new Set([
  'developer', 'engineer', 'manager', 'specialist', 'consultant', 'officer', 'lead', 'senior',
  'junior', 'intern', 'mid', 'staff', 'principal', 'associate', 'assistant', 'head', 'job',
  'role', 'the', 'and',
]);

/** Skills an ATS looks for. Used so "missing" means a real requirement, not a random word. */
const LEXICON = new Set([
  'javascript', 'typescript', 'react', 'nextjs', 'vue', 'angular', 'node', 'nodejs',
  'python', 'java', 'kotlin', 'swift', 'golang', 'rust', 'php', 'ruby', 'csharp',
  'sql', 'postgres', 'postgresql', 'mysql', 'mongodb', 'redis', 'graphql', 'api',
  'html', 'css', 'sass', 'tailwind', 'docker', 'kubernetes', 'aws', 'azure', 'gcp', 'linux',
  'git', 'figma', 'sketch', 'photoshop', 'illustrator', 'excel', 'powerpoint',
  'salesforce', 'sap', 'jira', 'agile', 'scrum', 'kanban', 'devops', 'terraform',
  'ansible', 'spark', 'hadoop', 'airflow', 'dbt', 'tableau', 'powerbi', 'looker', 'excel',
  'pandas', 'numpy', 'pytorch', 'tensorflow', 'sklearn', 'nlp', 'llm',
  'analytics', 'statistics', 'etl', 'snowflake', 'bigquery',
  'marketing', 'seo', 'sem', 'copywriting', 'sales', 'crm', 'negotiation',
  'recruiting', 'recruitment', 'payroll', 'accounting', 'finance', 'audit',
  'budget', 'forecasting', 'leadership', 'mentoring',
  'roadmap', 'ux', 'ui', 'qa', 'cypress', 'jest', 'selenium',
  'oauth', 'hospitality', 'logistics',
  'procurement', 'pmp',
  'french', 'english', 'arabic', 'spanish', 'german',
  'reactjs', 'express', 'nestjs', 'fastify', 'playwright', 'keycloak', 'ionic', 'capacitor',
  'swagger', 'postman', 'knex', 'redux', 'storybook', 'firebase', 'socketio',
  'spring', 'django', 'flask', 'laravel', 'rails',
  'android', 'ios', 'flutter', 'reactnative', 'unity', 'blender', 'autocad',
  'photoshop', 'canva', 'wordpress', 'shopify', 'hubspot', 'mailchimp',
]);

const HEADINGS: { key: string; re: RegExp }[] = [
  { key: 'summary', re: /^(professional\s+)?(summary|resume|profile|profil|objective|objectif|about(\s+me)?)\b/ },
  { key: 'experience', re: /^(work\s+|professional\s+)?(experiences?|employment|work history|parcours|internships?)(\s+professionnelles?)?\b/ },
  { key: 'education', re: /^(education|formation|etudes|academic)\b/ },
  { key: 'skills', re: /^(fundamental\s+|technical\s+|key\s+)?(skills|competences|tech stack)(\s+techniques)?\b/ },
  { key: 'projects', re: /^(projects?(\s+accomplished)?|projets?|portfolio|web pfa project)\b/ },
  { key: 'certifications', re: /^(certifications?|certificats?|licenses?|licences?)\b/ },
  { key: 'languages', re: /^(languages|langues)\b/ },
  { key: 'social', re: /^(social\s+experiences?|associative)\b/ },
];

const COMPACT_HEADINGS: { key: string; re: RegExp }[] = [
  { key: 'summary', re: /^(aboutme|summary|profile|objective|objectif)$/ },
  { key: 'experience', re: /^(professionalexperiences?|workexperience|experience|experiences|internships?|summmerinternships|summerinternships)$/ },
  { key: 'education', re: /^(education|formation|etudes)$/ },
  { key: 'skills', re: /^(fundamentalskills|technicalskills|keyskills|skills|competences)$/ },
  { key: 'projects', re: /^(projectsaccomplished|projects?|webpfaproject|portfolio)$/ },
  { key: 'certifications', re: /^(certifications?|certificats?)$/ },
  { key: 'languages', re: /^(languages|langues)$/ },
  { key: 'social', re: /^(socialexperiences?)$/ },
];

export function buildCvProfile(modelRaw: string, source: string): CvProfile {
  const text = prepareCvText(source);
  const parsed = parseModelJson(modelRaw);
  const fallback = fallbackProfile(text);
  source = text;
  if (!parsed || typeof parsed !== 'object') {
    return finalize(fallback, source, null);
  }
  const grounded = ground(parsed as Record<string, unknown>, source, fallback);
  return finalize(grounded, source, atsDraft(parsed as Record<string, unknown>));
}

export function sectionFlags(profile: CvProfile): Record<string, boolean> {
  return {
    contact: Boolean(profile.email || profile.phone || profile.links.length),
    summary: Boolean(profile.summary && profile.summary.length > 20),
    experience: profile.experience.length > 0,
    education: profile.education.length > 0,
    skills: profile.skills.length > 0,
    projects: profile.projects.length > 0,
    languages: profile.languages.length > 0,
    certifications: profile.certifications.length > 0,
  };
}

export function narrativeFrom(profile: CvProfile): string {
  const lines: string[] = [];
  const who = [profile.fullName, profile.headline].filter(Boolean).join(' — ');
  if (who) lines.push(who);
  if (profile.bestRole) lines.push(`Best next role: ${profile.bestRole}.`);
  if (profile.targetRoles.length) lines.push(`Other roles that fit: ${profile.targetRoles.join(', ')}.`);
  if (profile.seniority || profile.yearsExperience != null) {
    const bits = [
      profile.seniority ? `${profile.seniority} level` : '',
      profile.yearsExperience != null ? `${profile.yearsExperience} years in the dated roles` : '',
    ].filter(Boolean);
    lines.push(bits.join(', ') + '.');
  }
  if (profile.ats.strengths.length) lines.push(`What an ATS will like:\n- ${profile.ats.strengths.join('\n- ')}`);
  if (profile.ats.issues.length) lines.push(`What an ATS will miss:\n- ${profile.ats.issues.join('\n- ')}`);
  if (profile.ats.keywordTips.length) lines.push(`Keyword tips:\n- ${profile.ats.keywordTips.join('\n- ')}`);
  return lines.join('\n\n');
}

export function profileToText(profile: CvProfile): string {
  return [
    profile.bestRole,
    ...profile.targetRoles,
    profile.headline,
    profile.summary,
    profile.location,
    ...profile.skills,
    ...profile.experience.flatMap((item) => [item.title, item.company, item.location, ...item.bullets]),
    ...profile.education.flatMap((item) => [item.school, item.degree, item.field]),
    ...profile.projects.flatMap((item) => [item.name, item.description, ...item.technologies]),
    ...profile.certifications,
    ...profile.languages.map((item) => item.name),
  ]
    .filter((part): part is string => Boolean(part))
    .join('\n');
}

export interface JobFit {
  score: number;
  matched: string[];
  missing: string[];
  why: string;
}

export function fitJob(
  profile: CvProfile,
  job: { title: string; description: string; location: string },
  rawText = '',
): JobFit {
  const jobText = `${job.title}\n${job.description}`;
  const lexical = scoreMatch([profileToText(profile), rawText].filter(Boolean).join('\n'), jobText);
  const structured = structuredScore(profile, job);
  const blended = Math.round(lexical.score * 0.4 + structured.score * 0.6);
  const score = Math.max(lexical.score, blended);
  const matched = unique([...structured.matched, ...lexical.matched.filter((term) => term.length > 2)]).slice(0, 12);
  const missing = structured.missing.filter((term) => !matched.includes(term)).slice(0, 6);
  return { score, matched, missing, why: explainFit(profile, matched, missing) };
}

/** A chosen target role keeps offers whose title shares a meaningful word with that role. */
export function roleMatchesTitle(role: string, jobTitle: string): boolean {
  const terms = keywords(role).filter((term) => !ROLE_NOISE.has(term));
  const usable = terms.length ? terms : keywords(role).filter((term) => term.length > 2);
  if (!usable.length) return true;
  const title = jobTitle.toLowerCase();
  return usable.some((term) => title.includes(term));
}

function structuredScore(profile: CvProfile, job: { title: string; description: string; location: string }) {
  const hay = `${job.title}\n${job.description}`.toLowerCase();
  const hayNorm = compact(hay);
  const matched = profile.skills.filter((skill) => skillInText(skill, hay, hayNorm));
  const have = new Set<string>();
  for (const skill of profile.skills) {
    have.add(skill.toLowerCase());
    have.add(compact(skill));
    for (const part of keywords(skill)) have.add(part);
  }
  for (const term of keywords(profileToText(profile))) {
    if (LEXICON.has(term)) have.add(term);
  }
  const jobSkills = unique(keywords(`${job.title}\n${job.description}`).filter((term) => LEXICON.has(term)));
  const missing = jobSkills.filter((term) => !have.has(term) && !have.has(compact(term)));
  const denom = Math.min(Math.max(jobSkills.length, matched.length, 1), 10);
  const skillScore = Math.min(1, matched.length / denom);
  const titleTokens = keywords(job.title).filter((term) => !ROLE_NOISE.has(term));
  const roleTokens = new Set(
    keywords(
      [profile.bestRole, ...profile.targetRoles, ...profile.experience.map((item) => item.title)]
        .filter(Boolean)
        .join(' '),
    ),
  );
  const titleHits = titleTokens.filter((term) => roleTokens.has(term));
  const titleScore = titleTokens.length ? titleHits.length / titleTokens.length : skillScore;
  let score = Math.round(titleScore * 50 + skillScore * 50);
  if (locationOverlap(profile.location, job.location)) score = Math.min(100, score + 5);
  return { score, matched: unique(matched).slice(0, 12), missing: missing.slice(0, 8) };
}

function explainFit(profile: CvProfile, matched: string[], missing: string[]) {
  const role = profile.bestRole ? `Closest role on this CV: ${profile.bestRole}. ` : '';
  const hits = matched.slice(0, 6);
  const gaps = missing.slice(0, 4);
  const hitText = hits.length
    ? `Shared with the offer: ${hits.join(', ')}. `
    : 'Little of this offer appears on the CV. ';
  const gapText = gaps.length ? `The offer also asks for ${gaps.join(', ')}.` : '';
  return `${role}${hitText}${gapText}`.trim();
}

function finalize(profile: CvProfile, source: string, modelAts: CvAts | null): CvProfile {
  if (
    !profile.isCv ||
    (!looksLikeCv(source) && !profile.experience.length && !profile.skills.length && !profile.education.length)
  ) {
    return rejectDocument(profile, profile.rejectReason || 'This file is not a CV.');
  }
  profile.experience = cleanExperience(profile.experience);
  profile.education = cleanEducation(profile.education);
  profile.projects = cleanProjects(profile.projects);
  profile.certifications = cleanCertifications(profile.certifications);
  profile.languages = cleanLanguages(profile.languages);
  const years = yearsFromExperience(profile.experience) ?? profile.yearsExperience;
  profile.yearsExperience = years;
  profile.seniority = profile.seniority ?? guessSeniority(source, years);
  if (!profile.bestRole) {
    profile.bestRole = profile.targetRoles[0] || profile.experience[0]?.title || profile.headline || null;
  }
  profile.targetRoles = profile.targetRoles
    .filter((role) => role.toLowerCase() !== (profile.bestRole ?? '').toLowerCase())
    .slice(0, 5);
  profile.ats = blendAts(profile, modelAts);
  return profile;
}

function ground(raw: Record<string, unknown>, source: string, fallback: CvProfile): CvProfile {
  const sourceLower = source.toLowerCase();
  const sourceNorm = compact(sourceLower);
  const email = groundedContact(str(raw.email, 120), source, findEmail(source));
  const phone = groundedContact(str(raw.phone, 40), source, findPhone(source));
  const links = unique([
    ...strList(raw.links, 8, 180).filter((link) => sourceLower.includes(link.toLowerCase())),
    ...fallback.links,
  ]).slice(0, 8);
  const experience = experiences(raw.experience, sourceLower, sourceNorm);
  const education = educations(raw.education, sourceLower, sourceNorm);
  const modelSkills = unique(
    strList(raw.skills, 48, 48).filter((skill) => skillInText(skill, sourceLower, sourceNorm)),
  );
  const skills = (modelSkills.length ? modelSkills : fallback.skills).slice(0, 48);
  const languages = languagesOf(raw.languages, sourceLower, sourceNorm);
  const certifications = strList(raw.certifications, 16, 180).filter((item) =>
    mentioned(item, sourceLower, sourceNorm),
  );
  const projects = projectsOf(raw.projects, sourceLower, sourceNorm);
  const summary = groundedParagraph(str(raw.summary, 800), sourceLower) || fallback.summary;
  const headline = groundedParagraph(str(raw.headline, 160), sourceLower) || fallback.headline;
  const fullName = nameOf(str(raw.fullName, 80), sourceLower, source);
  const location = mentioned(str(raw.location, 80) || '', sourceLower, sourceNorm)
    ? str(raw.location, 80)
    : fallback.location;
  const seniorityRaw = str(raw.seniority, 20)?.toLowerCase() ?? null;
  const seniority =
    seniorityRaw && SENIORITY.has(seniorityRaw) && sourceLower.includes(seniorityRaw)
      ? seniorityRaw
      : null;
  const yearsRaw = typeof raw.yearsExperience === 'number' ? Math.round(raw.yearsExperience) : null;
  const yearsExperience = yearsRaw != null && yearsRaw >= 0 && yearsRaw <= 50 ? yearsRaw : null;
  const targetRoles = strList(raw.targetRoles, 5, 80);
  const bestRole = str(raw.bestRole, 80);
  const looks = looksLikeCv(source);
  const isCv = raw.isCv === false ? looks : true;
  const rejectReason = isCv ? null : str(raw.rejectReason, 240) || 'This file is not a CV.';

  return {
    fullName: fullName || fallback.fullName,
    headline,
    email: email || fallback.email,
    phone: phone || fallback.phone,
    location,
    links,
    summary,
    experience: (experience.length ? experience : fallback.experience).slice(0, 12),
    education: (education.length ? education : fallback.education).slice(0, 8),
    skills,
    languages: (languages.length ? languages : fallback.languages).slice(0, 8),
    certifications: (certifications.length ? certifications : fallback.certifications).slice(0, 12),
    projects: (projects.length ? projects : fallback.projects).slice(0, 8),
    seniority,
    yearsExperience,
    targetRoles,
    bestRole,
    ats: emptyAts(),
    provider: null,
    extractedBy: 'model',
    isCv,
    documentKind: isCv ? 'cv' : 'other',
    rejectReason,
  };
}

function atsDraft(raw: Record<string, unknown>): CvAts | null {
  const ats = raw.ats;
  if (!ats || typeof ats !== 'object') return null;
  const row = ats as Record<string, unknown>;
  const score = typeof row.score === 'number' ? Math.max(0, Math.min(100, Math.round(row.score))) : null;
  return {
    score: score ?? 0,
    strengths: strList(row.strengths, 6, 200),
    issues: strList(row.issues, 6, 200),
    keywordTips: strList(row.keywordTips, 6, 200),
  };
}

function blendAts(profile: CvProfile, model: CvAts | null): CvAts {
  let local = 0;
  if (profile.email || profile.phone) local += 10;
  if (profile.links.length) local += 4;
  if (profile.summary && profile.summary.length > 40) local += 12;
  if (profile.experience.length) local += 22;
  const bullets = profile.experience.reduce((sum, item) => sum + item.bullets.length, 0);
  if (profile.experience.length && bullets >= profile.experience.length) local += 8;
  const datedRoles = profile.experience.filter((item) => item.start || item.end).length;
  if (profile.experience.length && datedRoles < Math.ceil(profile.experience.length / 2)) local = Math.max(0, local - 8);
  if (profile.education.length) local += 12;
  if (profile.skills.length >= 5) local += 18;
  else if (profile.skills.length) local += 10;
  if (profile.projects.length) local += 6;
  if (profile.languages.length) local += 4;
  if (profile.certifications.length) local += 4;
  local = Math.min(100, local);
  const score = model ? Math.round(local * 0.45 + model.score * 0.55) : local;
  const issues = [...(model?.issues ?? [])];
  const strengths = [...(model?.strengths ?? [])];
  if (profile.email || profile.phone) strengths.push('Contact details are readable.');
  if (profile.experience.length) strengths.push('Work experience is listed with role titles.');
  if (profile.skills.length >= 5) strengths.push('The CV names enough tools for keyword matching.');
  if (profile.education.length) strengths.push('Education is present.');
  const dated = profile.experience.filter((item) => item.start || item.end).length;
  if (profile.experience.length && dated < profile.experience.length) {
    issues.push('Some roles have no dates. An ATS uses dates to estimate experience.');
  }
  if (!profile.email && !profile.phone) issues.unshift('No email or phone was found, so an ATS cannot contact this person.');
  if (!profile.experience.length) issues.unshift('No work experience section was found.');
  if (!profile.skills.length) issues.push('No skills list was found. ATS matching depends on exact keywords.');
  else if (profile.skills.length < 5) issues.push('The skills list is short. Add the tools named in the experience bullets.');
  if (!profile.summary) issues.push('A short summary under the name helps an ATS classify the profile.');
  const skillText = profile.skills.join(' ').toLowerCase();
  const tips = profile.experience
    .flatMap((item) => item.bullets)
    .join(' ')
    .match(/\b(React|TypeScript|Node\.js|PostgreSQL|MongoDB|Docker|Git)\b/gi) ?? [];
  const keywordTips = unique([
    ...(model?.keywordTips ?? []).filter((tip) => mentioned(tip, skillText, compact(skillText)) || tip.length > 40),
    ...tips.filter((tip) => !skillText.includes(tip.toLowerCase())).map((tip) => `Add ${tip} to the skills list if you used it.`),
  ]);
  return {
    score,
    strengths: unique(strengths).slice(0, 6),
    issues: unique(issues).slice(0, 6),
    keywordTips: keywordTips.slice(0, 6),
  };
}

function fallbackProfile(source: string): CvProfile {
  const text = prepareCvText(source);
  const sections = splitSections(text);
  const email = findEmail(text);
  const phone = findPhone(text);
  const links = unique(text.match(/https?:\/\/[^\s)]+/gi) ?? []).slice(0, 8);
  const skills = unique([
    ...parseSkills(sections.skills || ''),
    ...harvestSkills(text),
  ]).slice(0, 40);
  const experience = parseExperience(sections.experience || '').length
    ? parseExperience(sections.experience || '')
    : parseExperience(text);
  const harvestedEducation = harvestEducation(text);
  const sectionEducation = parseEducation(sections.education || '').filter((item) =>
    /university|faculty|school|institute|college|fsegt/i.test(item.school),
  );
  const education = harvestedEducation.length >= sectionEducation.length ? harvestedEducation : sectionEducation;
  const languages = mergeBy(parseLanguages(sections.languages || ''), harvestLanguages(text), (item) => item.name).slice(0, 8);
  const certifications = unique([
    ...parseList(sections.certifications || '').filter((item) => /certificate|certification|completion/i.test(item)),
    ...harvestCertifications(text),
  ]).slice(0, 12);
  const projects = parseProjects(sections.projects || '');
  const summary = clip(cleanSummary(sections.summary || ''), 800) || harvestSummary(text);
  return {
    fullName: guessName(text),
    headline: harvestHeadline(text),
    email,
    phone,
    location: guessLocation(text),
    links,
    summary,
    experience,
    education,
    skills,
    languages,
    certifications,
    projects,
    seniority: null,
    yearsExperience: null,
    targetRoles: [],
    bestRole: null,
    ats: emptyAts(),
    provider: null,
    extractedBy: 'text',
    isCv: looksLikeCv(text),
    documentKind: looksLikeCv(text) ? 'cv' : text.trim() ? 'other' : null,
    rejectReason: looksLikeCv(text) || !text.trim() ? null : 'This file is not a CV.',
  };
}

function splitSections(source: string): Record<string, string> {
  const sections: Record<string, string> = {};
  let current = 'preamble';
  const buckets: Record<string, string[]> = { preamble: [] };
  for (const line of source.split('\n')) {
    const key = headingKey(line);
    if (key) {
      current = key;
      buckets[current] = buckets[current] ?? [];
      continue;
    }
    buckets[current] = buckets[current] ?? [];
    buckets[current].push(line);
  }
  for (const [key, lines] of Object.entries(buckets)) {
    sections[key] = lines.join('\n').trim();
  }
  return sections;
}

function headingKey(line: string): string | null {
  const clean = fold(line.replace(/^[^a-zA-ZÀ-ÿ]+/, '').trim());
  if (clean.length < 3 || clean.length > 48) return null;
  if (/^technologies\b/.test(clean)) return null;
  if (/[.:]$/.test(clean) && clean.split(/\s+/).length > 4) return null;
  const compact = clean.replace(/\s+/g, '');
  for (const heading of COMPACT_HEADINGS) {
    if (heading.re.test(compact)) return heading.key;
  }
  for (const heading of HEADINGS) {
    if (heading.re.test(clean)) return heading.key;
  }
  return null;
}

function prepareCvText(source: string): string {
  return source
    .split('\n')
    .map((line) => {
      let next = line.replace(/\b(\d)\s+s\s+t\b/gi, '$1st');
      next = next.replace(/\b(\d)\s+(\d(?:st|nd|rd|th))\b/gi, '$1$2');
      next = next.replace(/\b(?:\d\s+){1,3}\d\b/g, (chunk) => chunk.replace(/\s+/g, ''));
      next = next.replace(
        /(^|[^A-Za-zÀ-ÿ])((?:[A-Za-zÀ-ÿ]\s+){2,}[A-Za-zÀ-ÿ])(?=$|[^A-Za-zÀ-ÿ])/g,
        (_all, prefix: string, body: string) => `${prefix}${body.replace(/\s+/g, '')}`,
      );
      next = next.replace(
        /\b(French|English|Arabic|Spanish|German)(Basic|Fluent|Native|Intermediate|Professional|Bilingual)\b/gi,
        '$1 $2',
      );
      return next;
    })
    .join('\n');
}

export function looksLikeCv(source: string): boolean {
  const folded = fold(source);
  const words = ['experience', 'competence', 'skill', 'formation', 'education', 'curriculum', 'resume', 'projet', 'langue', 'certification'];
  const hits = words.filter((word) => folded.includes(word)).length;
  return hits >= 2 || (hits >= 1 && /@/.test(source));
}

function cleanExperience(items: CvExperience[]): CvExperience[] {
  return items.filter((item) => {
    const company = fold(item.company);
    if (!company) return Boolean(item.title);
    return !/^(present|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\b/.test(company);
  });
}

function cleanEducation(items: CvEducation[]): CvEducation[] {
  const kept = items.filter((item) => {
    const school = item.school.trim();
    if (school.length < 3 || /^[•\-–]/.test(school) || /cv\s*\d/i.test(school)) return false;
    if (/clubs|challenge|certificate|competition/i.test(school)) return false;
    return true;
  });
  return kept.filter((item) => {
    const school = fold(item.school);
    return !kept.some((other) => other !== item && other.degree && fold(other.degree).includes(school.replace(/[-–]$/, '').trim()));
  });
}

function cleanProjects(items: CvProject[]): CvProject[] {
  return items.filter((item) => {
    const name = item.name.trim();
    if (name.length < 3 || name.length > 90) return false;
    if (/challenge|competition|social experiences/i.test(name)) return false;
    return !/^(built|implemented|developed|created|designed|collaborated|conducted|analyzed|developpement|realisation|mise en|depot github|dépôt github)\b/i.test(name);
  });
}

function cleanCertifications(items: string[]): string[] {
  const sorted = items
    .map((item) => item.trim())
    .filter((item) => item.length >= 12 && !headingKey(item) && !/^(covering|completed an|html|css|javascript|tunisia)\b/i.test(item))
    .sort((a, b) => b.length - a.length);
  const kept: string[] = [];
  for (const item of sorted) {
    const folded = fold(item);
    if (kept.some((existing) => fold(existing).includes(folded) || folded.includes(fold(existing)))) continue;
    kept.push(item);
  }
  return kept;
}

function cleanLanguages(items: CvLanguage[]): CvLanguage[] {
  const filtered = items.filter((item) => {
    const name = fold(item.name);
    if (!name || name.split(' ').length > 3) return false;
    return !/membre|club|secretaire|associative|ieee|theatre/.test(name);
  });
  return filtered.filter((item) => {
    const name = fold(item.name);
    return !filtered.some((other) => {
      const otherName = fold(other.name);
      return otherName !== name && name.startsWith(otherName);
    });
  });
}

function rejectDocument(profile: CvProfile, reason: string): CvProfile {
  return {
    fullName: null,
    headline: null,
    email: null,
    phone: null,
    location: null,
    links: [],
    summary: null,
    experience: [],
    education: [],
    skills: [],
    languages: [],
    certifications: [],
    projects: [],
    seniority: null,
    yearsExperience: null,
    targetRoles: [],
    bestRole: null,
    ats: { score: 0, strengths: [], issues: [reason], keywordTips: [] },
    provider: profile.provider,
    extractedBy: profile.extractedBy,
    isCv: false,
    documentKind: 'other',
    rejectReason: reason,
  };
}

function fold(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseSkills(block: string): string[] {
  return unique(
    block
      .split(/[,;|•·\n/]|(?:\s+-\s+)/)
      .map((part) => part.replace(/^[-*]\s*/, '').replace(/^[^:]{2,28}:\s*/, '').trim())
      .filter((part) => part.length >= 2 && part.length <= 32 && !headingKey(part) && part.split(/\s+/).length <= 4 && !/[.!?]$/.test(part)),
  ).slice(0, 40);
}

const SKILL_LABELS: [RegExp, string][] = [
  [/\bjavascript\b|\breact\.?js\b/i, 'JavaScript'],
  [/\btypescript\b/i, 'TypeScript'],
  [/\breact(?:\.js)?\b/i, 'React'],
  [/\bnode(?:\.js)?\b/i, 'Node.js'],
  [/\bnext\.?js\b/i, 'Next.js'],
  [/\bexpress(?:\.js)?\b/i, 'Express'],
  [/\bnestjs\b/i, 'NestJS'],
  [/\bhtml5?\b/i, 'HTML'],
  [/\bcss3?\b/i, 'CSS'],
  [/\bphp\b/i, 'PHP'],
  [/\bpython\b/i, 'Python'],
  [/\bjava\b(?!script)/i, 'Java'],
  [/\bmysql\b/i, 'MySQL'],
  [/\bmongodb\b/i, 'MongoDB'],
  [/\bpostgres(?:ql)?\b|\bpostgressql\b/i, 'PostgreSQL'],
  [/\bgit(?:hub)?\b/i, 'Git'],
  [/\bfigma\b/i, 'Figma'],
  [/\blaravel\b/i, 'Laravel'],
  [/\bionic\b/i, 'Ionic'],
  [/\bswagger\b/i, 'Swagger'],
  [/\bstorybook\b/i, 'Storybook'],
  [/\bfastify\b/i, 'Fastify'],
  [/\bknex(?:\.js)?\b/i, 'Knex'],
  [/\bdocker\b/i, 'Docker'],
];

function harvestSkills(source: string): string[] {
  return SKILL_LABELS.filter(([pattern]) => pattern.test(source)).map(([, label]) => label);
}

function harvestEducation(source: string): CvEducation[] {
  const lines = source.split('\n').map((line) => line.trim()).filter(Boolean);
  const entries: CvEducation[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/clubs|challenge|certificate|competition|participat|managing /i.test(line)) continue;
    const schoolLike = /university|faculty|école|ecole|school|institute|college|fsegt|lycée|lycee/i.test(line);
    if (!schoolLike) continue;
    if (entries.some((item) => compact(item.school).includes(compact(line)) || compact(line).includes(compact(item.school)))) {
      continue;
    }
    const next = lines[i + 1] ?? '';
    const third = lines[i + 2] ?? '';
    const continued =
      next &&
      !/university|faculty|school|institute|college|licence|bachelor|master|baccalaureate/i.test(next) &&
      next.length < 48 &&
      !/clubs|challenge|certificate/i.test(next)
        ? `${line} ${next}`
        : line;
    const degreeLine = /licence|license|bachelor|master|baccalaureate|degree|diploma/i.test(next)
      ? next
      : /licence|license|bachelor|master|baccalaureate|degree|diploma/i.test(third)
        ? third
        : '';
    if (!degreeLine && !/\b(19|20)\d{2}\b/.test(`${next} ${third} ${lines[i + 3] ?? ''}`)) continue;
    const years = `${line} ${next} ${third} ${lines[i + 3] ?? ''}`.match(/\b(19|20)\d{2}\b/g);
    entries.push({
      school: continued.slice(0, 160),
      degree: degreeLine ? degreeLine.slice(0, 120) : null,
      field: null,
      start: years?.[0] ?? null,
      end: years?.[1] ?? null,
    });
    if (entries.length >= 6) break;
  }
  return entries;
}

function harvestLanguages(source: string): CvLanguage[] {
  const found: CvLanguage[] = [];
  for (const name of ['French', 'English', 'Arabic', 'Spanish', 'German']) {
    const match = source.match(new RegExp(`\\b${name}\\b(?:\\s*[-:]?\\s*(fluent|basic|native|professional|intermediate|bilingual))?`, 'i'));
    if (match) found.push({ name, level: match[1] ? match[1] : null });
  }
  return found;
}

function harvestCertifications(source: string): string[] {
  const lines = source.split('\n').map((line) => line.trim()).filter(Boolean);
  const found: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!/certificate|certification|gomycode|youaccel/i.test(line)) continue;
    const next = lines[i + 1] ?? '';
    const joined =
      next && /^(of|in|the)\b/i.test(next) ? `${line} ${next}` : /gomycode|youaccel/i.test(next) ? `${line} ${next}` : line;
    if (joined.length >= 12 && joined.length <= 160 && !/^certifications?$/i.test(joined)) found.push(joined);
  }
  return unique(found).slice(0, 8);
}

function stripLanguageLines(block: string): string {
  return block
    .split('\n')
    .filter((line) => !/^(french|english|arabic|spanish|german)(\s+(basic|fluent|native|intermediate|professional))?$/i.test(line.trim()))
    .join('\n');
}

function cleanSummary(block: string): string {
  const lines: string[] = [];
  for (const line of stripLanguageLines(block).split('\n')) {
    if (/^(coordinate|architect|implement|present and pitch|technologies)\b/i.test(line.trim())) break;
    lines.push(line);
  }
  return lines.join('\n');
}

function harvestSummary(source: string): string | null {
  const match = source.match(/about me\s+([\s\S]{40,500}?)(?:\n(?:coordinate|professional|experience|projects?)\b|$)/i);
  return match ? clip(match[1], 800) : null;
}

function harvestHeadline(source: string): string | null {
  const line = source
    .split('\n')
    .map((item) => item.trim())
    .find((item) => /^(junior|senior|full[- ]?stack|front[- ]?end|back[- ]?end).{0,40}(developer|engineer)$/i.test(item.replace(/\s+/g, '')) || /^(junior|senior|full[- ]?stack|front[- ]?end|back[- ]?end).{0,40}(developer|engineer)$/i.test(item));
  if (!line) return null;
  const compact = line.replace(/\s+/g, '');
  if (/^juniorwebdeveloper$/i.test(compact)) return 'Junior Web Developer';
  if (/^seniorwebdeveloper$/i.test(compact)) return 'Senior Web Developer';
  return line.slice(0, 80);
}

function stitchExperienceLines(block: string): string[] {
  const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
  const out: string[] = [];
  for (const line of lines) {
    const prev = out[out.length - 1];
    if (prev && /[-–—]\s*$/.test(prev) && /^(?:\d{1,2}(?:st|nd|rd|th)?\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d{4}|present)/i.test(line)) {
      out[out.length - 1] = `${prev} ${line}`.replace(/\s+/g, ' ');
      continue;
    }
    if (
      prev &&
      prev.length > 28 &&
      !/[.!?]$/.test(prev) &&
      /^[a-zà-ÿ]/.test(line) &&
      !looksLikeTitle(line) &&
      !dateRange(line)
    ) {
      out[out.length - 1] = `${prev} ${line}`.replace(/\s+/g, ' ');
      continue;
    }
    out.push(line);
  }
  return out;
}

function splitTitleDates(line: string): { title: string; start: string | null; end: string | null } | null {
  const match = line.match(/^(.*?\b(?:developer|engineer|intern|designer|analyst|manager|consultant)\b)\s+((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d).+)$/i);
  if (!match) return null;
  const dates = dateRange(match[2]);
  if (!dates) return null;
  return { title: match[1].trim(), start: dates.start, end: dates.end };
}

function parseExperience(block: string): CvExperience[] {
  const entries: CvExperience[] = [];
  let current: CvExperience | null = null;
  let pendingCompany = '';
  for (const line of stitchExperienceLines(block)) {
    if (!line || headingKey(line) || /^technologies\b/i.test(line)) continue;
    if (/^(summer internships|social experiences)$/i.test(line)) continue;
    if (/^(freelance|end of studies internship)$/i.test(line)) {
      if (current) entries.push(current);
      current = {
        title: line.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase()),
        company: pendingCompany,
        location: null,
        start: null,
        end: null,
        bullets: [],
      };
      pendingCompany = '';
      continue;
    }
    const titled = splitTitleDates(line);
    if (titled) {
      if (current) entries.push(current);
      current = {
        title: titled.title.slice(0, 120),
        company: pendingCompany,
        location: null,
        start: titled.start,
        end: titled.end,
        bullets: [],
      };
      pendingCompany = '';
      continue;
    }
    const dates = dateRange(line);
    if (dates && !looksLikeTitle(line)) {
      if (current && !current.start) {
        current.start = dates.start ? dates.start.replace(/^[a-z]/, (ch) => ch.toUpperCase()) : dates.start;
        current.end = dates.end;
      }
      continue;
    }
    const role = roleLine(line);
    if (role && !line.startsWith('-') && !line.startsWith('•') && (role.company || dates)) {
      if (current) entries.push(current);
      current = { ...role, company: role.company || pendingCompany };
      pendingCompany = '';
      continue;
    }
    if (looksLikeTitle(line)) {
      if (current) entries.push(current);
      current = {
        title: line.slice(0, 120),
        company: pendingCompany,
        location: null,
        start: dates?.start ?? null,
        end: dates?.end ?? null,
        bullets: [],
      };
      pendingCompany = '';
      continue;
    }
    if (looksLikeCompany(line)) {
      pendingCompany = line.slice(0, 120);
      continue;
    }
    if (
      current &&
      line.length > 24 &&
      !/certificate|challenge|selected among/i.test(line) &&
      !((line.match(/,/g) || []).length >= 2 && !/\b(developed|designed|worked|created|implemented|integrated)\b/i.test(line))
    ) {
      current.bullets.push(line.replace(/^[-•*]\s*/, '').slice(0, 300));
    }
  }
  if (current) entries.push(current);
  return entries.filter((item) => item.title || item.company).slice(0, 12);
}

function looksLikeTitle(line: string): boolean {
  return /\b(developer|engineer|intern|designer|analyst|manager|consultant)\b/i.test(line) && line.length < 80;
}

function looksLikeCompany(line: string): boolean {
  if (line.length < 2 || line.length > 48) return false;
  if (looksLikeTitle(line) || dateRange(line) || findEmail(line) || findPhone(line) || headingKey(line)) return false;
  if (/[.!?]$/.test(line)) return false;
  if (/^(i |we |the |a |an |fix |add |develop|design|create|implement|execute|take |integrat|coordinat|utiliz|document|present )/i.test(line)) {
    return false;
  }
  if (/,/.test(line) && !/\b(inc|ltd|llc|sarl|sa)\b/i.test(line)) return false;
  const words = line.split(/\s+/);
  if (words.length > 6) return false;
  const caps = words.filter((word) => /^[A-Z0-9]/.test(word)).length;
  return caps >= Math.ceil(words.length * 0.6);
}

function dateRange(line: string): { start: string | null; end: string | null } | null {
  const clean = line.replace(/\s+/g, ' ').trim();
  if (!/\b(19|20)\d{2}\b|\bpresent\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i.test(clean)) return null;
  if (clean.length > 42) return null;
  if (looksLikeTitle(clean) && !splitTitleDatesSafe(clean)) return null;
  const parts = clean.split(/\s*[-–—]\s*/).map((part) => part.trim()).filter(Boolean);
  if (parts.length >= 2) return { start: parts[0], end: parts.slice(1).join(' – ') };
  return { start: clean, end: /\bpresent\b/i.test(clean) ? 'Present' : null };
}

function splitTitleDatesSafe(line: string): boolean {
  return /\b(?:developer|engineer|intern|designer|analyst|manager|consultant)\b.+\b(?:19|20)\d{2}\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i.test(line);
}

function roleLine(line: string): CvExperience | null {
  const at = line.match(/^(.*?)\s+(?:at|chez|@)\s+(.*)$/i);
  const bar = line.match(/^(.*?)\s+[|–—]\s+(.*)$/);
  const dated = /\b(19|20)\d{2}\b|\bpresent\b|aujourd/i.test(line);
  if (!at && !bar && !dated) return null;
  const titleSource = at?.[1] || bar?.[1] || line;
  const companySource = at?.[2] || bar?.[2] || '';
  const years = line.match(/\b(19|20)\d{2}\b/g);
  const title = tidy(titleSource.replace(/\b(19|20)\d{2}\b.*$/, '').replace(/[|•].*/, ''));
  const company = tidy(companySource.replace(/\b(19|20)\d{2}\b.*$/, '').replace(/[|•].*/, ''));
  if (!title && !company) return null;
  return {
    title: title.slice(0, 120) || 'Role',
    company: company.slice(0, 120),
    location: null,
    start: years?.[0] ?? null,
    end: years?.[1] ?? (/\bpresent\b|aujourd|current/i.test(line) ? 'Present' : null),
    bullets: [],
  };
}

function parseEducation(block: string): CvEducation[] {
  const entries: CvEducation[] = [];
  let current: CvEducation | null = null;
  for (const rawLine of block.split('\n')) {
    const line = rawLine.trim();
    if (line.length < 3) continue;
    const years = line.match(/\b(19|20)\d{2}\b/g);
    const cleaned = tidy(line.replace(/\b(19|20)\d{2}\b/g, ''));
    const schoolLike = /university|école|ecole|school|institute|college|faculty|faculté|lycée|lycee|esprit/i.test(line);
    const degreeLike = /bachelor|master|phd|licence|license|engineering|science|studies|diplôme|diplome/i.test(cleaned);
    if (current && !current.degree && degreeLike && !schoolLike) {
      current.degree = cleaned.slice(0, 120) || null;
      if (!current.start && years) {
        current.start = years[0];
        current.end = years[1] ?? null;
      }
      continue;
    }
    if (current) entries.push(current);
    current = {
      school: cleaned.slice(0, 160),
      degree: null,
      field: null,
      start: years?.[0] ?? null,
      end: years?.[1] ?? null,
    };
  }
  if (current?.school) entries.push(current);
  return entries.filter((item) => item.school.length > 1).slice(0, 8);
}

function parseLanguages(block: string): CvLanguage[] {
  return parseList(block)
    .slice(0, 8)
    .map((line) => {
      const [name, level] = line.split(/\s+[-–—:]\s+/);
      return { name: name.slice(0, 40), level: level ? level.slice(0, 40) : null };
    });
}

function parseProjects(block: string): CvProject[] {
  return block
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => {
      if (line.length < 8 || line.length > 70 || dateRange(line) || /[.!?]$/.test(line) || /^technologies\b/i.test(line)) return false;
      if (/challenge|competition|collaborat|conducted|analyzed|examined|developing|coordinate|architect|implement|present /i.test(line)) {
        return false;
      }
      return /^[A-Z]/.test(line) && line.split(/\s+/).length <= 8;
    })
    .slice(0, 8)
    .map((line) => ({
      name: line.replace(/^[-•*]\s*/, '').slice(0, 120),
      description: null,
      technologies: [],
    }));
}

function parseList(block: string): string[] {
  return unique(
    block
      .split(/[,;\n•]/)
      .map((part) => part.replace(/^[-*]\s*/, '').trim())
      .filter((part) => part.length > 1 && part.length < 120),
  );
}

function experiences(value: unknown, sourceLower: string, sourceNorm: string): CvExperience[] {
  if (!Array.isArray(value)) return [];
  const out: CvExperience[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const title = str(row.title, 120) || '';
    const company = str(row.company, 120) || '';
    if (!title && !company) continue;
    if (![title, company].some((part) => part && mentioned(part, sourceLower, sourceNorm))) continue;
    const bullets = strList(row.bullets, 8, 300).filter((bullet) => mentioned(bullet, sourceLower, sourceNorm));
    out.push({
      title,
      company,
      location: optionalMention(str(row.location, 80), sourceLower, sourceNorm),
      start: optionalMention(str(row.start, 40), sourceLower, sourceNorm),
      end: optionalMention(str(row.end, 40), sourceLower, sourceNorm),
      bullets,
    });
    if (out.length >= 12) break;
  }
  return out;
}

function educations(value: unknown, sourceLower: string, sourceNorm: string): CvEducation[] {
  if (!Array.isArray(value)) return [];
  const out: CvEducation[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const school = str(row.school, 160);
    if (!school || !mentioned(school, sourceLower, sourceNorm)) continue;
    out.push({
      school,
      degree: optionalMention(str(row.degree, 120), sourceLower, sourceNorm),
      field: optionalMention(str(row.field, 120), sourceLower, sourceNorm),
      start: optionalMention(str(row.start, 40), sourceLower, sourceNorm),
      end: optionalMention(str(row.end, 40), sourceLower, sourceNorm),
    });
    if (out.length >= 8) break;
  }
  return out;
}

function projectsOf(value: unknown, sourceLower: string, sourceNorm: string): CvProject[] {
  if (!Array.isArray(value)) return [];
  const out: CvProject[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const name = str(row.name, 120);
    if (!name || !mentioned(name, sourceLower, sourceNorm)) continue;
    out.push({
      name,
      description: optionalMention(str(row.description, 300), sourceLower, sourceNorm),
      technologies: strList(row.technologies, 12, 40).filter((tech) => skillInText(tech, sourceLower, sourceNorm)),
    });
    if (out.length >= 8) break;
  }
  return out;
}

function languagesOf(value: unknown, sourceLower: string, sourceNorm: string): CvLanguage[] {
  if (!Array.isArray(value)) return [];
  const out: CvLanguage[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const name = str(row.name, 40);
    if (!name || !mentioned(name, sourceLower, sourceNorm)) continue;
    out.push({ name, level: optionalMention(str(row.level, 40), sourceLower, sourceNorm) });
    if (out.length >= 8) break;
  }
  return out;
}

function emptyAts(): CvAts {
  return { score: 0, strengths: [], issues: [], keywordTips: [] };
}

function nameOf(modelName: string | null, sourceLower: string, source: string): string | null {
  if (modelName && sourceLower.includes(modelName.toLowerCase())) return modelName;
  return guessName(source);
}

function guessLocation(source: string): string | null {
  const lines = source
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 40);
  for (const line of lines) {
    if (line.includes('@') || line.includes(':') || line.length > 60 || headingKey(line)) continue;
    if (/\b(19|20)\d{2}\b/.test(line) || findPhone(line)) continue;
    if (/^[A-ZÀ-ÖØ-Þ][\p{L}'.-]+(?:\s+[A-ZÀ-ÖØ-Þ][\p{L}'.-]+){1,3}$/u.test(line)) continue;
    if (/,/.test(line) && /[A-Za-zÀ-ÿ]/.test(line) && !/javascript|python|html|mysql/i.test(line)) return line.slice(0, 80);
  }
  const city = lines.find((line) => /^(tunis|sfax|sousse|paris|lyon|london|berlin|remote)$/i.test(line));
  return city ?? null;
}

function guessName(source: string): string | null {
  const lines = source
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 40);
  for (const line of lines) {
    if (line.length > 60 || line.includes('@') || /\d{3}/.test(line) || headingKey(line)) continue;
    const words = line.split(/\s+/);
    if (words.length < 2 || words.length > 4) continue;
    if (!words.every((word) => /^[A-ZÀ-ÖØ-Þ][\p{L}'.-]+$/u.test(word))) continue;
    if (/developer|engineer|experience|education|skills|languages|university|faculty|school|college|institute/i.test(line)) continue;
    return line;
  }
  return null;
}

function findEmail(source: string): string | null {
  return source.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] ?? null;
}

function findPhone(source: string): string | null {
  const matches = source.match(/\+?\d[\d\s().-]{7,}\d/g) ?? [];
  for (const raw of matches) {
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) continue;
    const withoutYears = raw.replace(/\b(19|20)\d{2}\b/g, '').replace(/\D/g, '');
    if (withoutYears.length < 8) continue;
    return raw.trim();
  }
  return null;
}

function groundedContact(modelValue: string | null, source: string, detected: string | null): string | null {
  if (modelValue && source.toLowerCase().includes(modelValue.toLowerCase())) return modelValue;
  return detected;
}

function groundedParagraph(value: string | null, sourceLower: string): string | null {
  if (!value) return null;
  const words = value.toLowerCase().split(/[^a-z0-9+#]+/).filter((word) => word.length >= 5);
  if (words.length < 3) return mentioned(value, sourceLower, compact(sourceLower)) ? value : null;
  const hits = words.filter((word) => sourceLower.includes(word)).length;
  return hits / words.length >= 0.45 ? value : null;
}

function mentioned(value: string, sourceLower: string, sourceNorm: string): boolean {
  const folded = fold(value);
  const source = fold(sourceLower);
  if (folded.length < 2) return false;
  if (source.includes(folded)) return true;
  const packed = compact(folded);
  if (packed.length >= 3 && (sourceNorm.includes(packed) || compact(source).includes(packed))) return true;
  const words = folded.split(/[^a-z0-9+#]+/).filter((word) => word.length >= 4);
  if (words.length < 2) return false;
  const hits = words.filter((word) => source.includes(word)).length;
  return hits / words.length >= 0.6;
}

function skillInText(skill: string, sourceLower: string, sourceNorm: string): boolean {
  return mentioned(skill, sourceLower, sourceNorm);
}

function optionalMention(value: string | null, sourceLower: string, sourceNorm: string): string | null {
  if (!value) return null;
  return mentioned(value, sourceLower, sourceNorm) ? value : null;
}

function yearsFromExperience(experience: CvExperience[]): number | null {
  let start = Infinity;
  let end = -Infinity;
  let open = false;
  for (const item of experience) {
    const from = yearOf(item.start);
    const to = yearOf(item.end);
    if (from) start = Math.min(start, from);
    if (to) end = Math.max(end, to);
    if ((item.end && /present|current|aujourd/i.test(item.end)) || (from && !to)) open = true;
  }
  if (!Number.isFinite(start)) return null;
  const close = open ? new Date().getFullYear() : Number.isFinite(end) ? end : start;
  const span = close - start;
  if (span < 0 || span > 50) return null;
  return span;
}

function yearOf(value: string | null): number | null {
  const match = value?.match(/\b(19|20)\d{2}\b/);
  return match ? Number(match[0]) : null;
}

function guessSeniority(source: string, years: number | null): string | null {
  const lower = source.toLowerCase();
  if (/\bintern(ship)?\b|\bstagiaire\b/.test(lower)) return 'intern';
  if (/\bjunior\b/.test(lower)) return 'junior';
  if (/\b(lead|principal|staff)\b/.test(lower)) return 'lead';
  if (/\bsenior\b/.test(lower)) return 'senior';
  if (years != null && years >= 6) return 'senior';
  if (years != null && years >= 3) return 'mid';
  if (years != null && years > 0) return 'junior';
  return null;
}

function locationOverlap(profileLocation: string | null, jobLocation: string): boolean {
  if (!profileLocation || !jobLocation) return false;
  const right = new Set(keywords(jobLocation));
  return keywords(profileLocation).some((term) => term.length > 2 && right.has(term) && !ROLE_NOISE.has(term));
}

function parseModelJson(raw: string): unknown | null {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  const body = start >= 0 && end > start ? trimmed.slice(start, end + 1) : trimmed;
  for (const candidate of [body, body.replace(/,\s*([}\]])/g, '$1')]) {
    try {
      return JSON.parse(candidate);
    } catch {
      // try the repaired copy next
    }
  }
  return null;
}

function str(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

function strList(value: unknown, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    const text = str(item, maxLen);
    if (!text) continue;
    if (out.some((existing) => existing.toLowerCase() === text.toLowerCase())) continue;
    out.push(text);
    if (out.length >= maxItems) break;
  }
  return out;
}

function mergeExperience(primary: CvExperience[], extra: CvExperience[]): CvExperience[] {
  const out = [...primary];
  for (const item of extra) {
    const duplicate = out.some((existing) => {
      if (compact(existing.title) !== compact(item.title)) return false;
      const left = compact(existing.company);
      const right = compact(item.company);
      return !left || !right || left.includes(right) || right.includes(left);
    });
    if (!duplicate) out.push(item);
  }
  return out;
}

function mergeEducation(primary: CvEducation[], extra: CvEducation[]): CvEducation[] {
  const out = [...primary];
  for (const item of extra) {
    const school = compact(item.school);
    if (!school) continue;
    const duplicate = out.some((existing) => {
      const other = compact(existing.school);
      return other.includes(school) || school.includes(other);
    });
    if (duplicate) continue;
    if (out.length && /bachelor|master|phd|licence|license|engineering|science/i.test(item.school)) continue;
    out.push(item);
  }
  return out;
}

function mergeProjects(primary: CvProject[], extra: CvProject[]): CvProject[] {
  const out = [...primary];
  for (const item of extra) {
    const duplicate = out.some((existing) => {
      const left = compact(existing.name);
      const right = compact(item.name);
      return Boolean(left && right && (left.includes(right) || right.includes(left)));
    });
    if (!duplicate) out.push(item);
  }
  return out;
}

function mergeBy<T>(primary: T[], extra: T[], key: (item: T) => string): T[] {
  const out = [...primary];
  const seen = new Set(primary.map((item) => key(item).toLowerCase()).filter(Boolean));
  for (const item of extra) {
    const id = key(item).toLowerCase();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(item);
  }
  return out;
}

function unique(values: (string | null | undefined)[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

function compact(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9+#]+/g, '');
}

function tidy(value: string): string {
  return value
    .replace(/[|•–—-]+\s*$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function clip(value: string, max: number): string | null {
  const trimmed = value.replace(/\s+/g, ' ').trim();
  return trimmed ? trimmed.slice(0, max) : null;
}
