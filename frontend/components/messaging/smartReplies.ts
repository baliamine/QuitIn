import type { Dictionary } from '@/lib/i18n/dictionary';

export interface ReplySuggestion {
  label: string;
  text: string;
}

type Bank = Dictionary['replies'];

function includesAny(text: string, words: string[]) {
  return words.some((word) => text.includes(word));
}

/**
 * Short chips follow the last message. Longer notes stay editable in the composer
 * so nothing is sent until the person is happy with the wording.
 */
export function smartReplies(
  role: 'JOBSEEKER' | 'COMPANY' | undefined,
  lastText: string,
  bank: Bank,
): { chips: ReplySuggestion[]; notes: ReplySuggestion[] } {
  const company = role === 'COMPANY';
  const seeker = bank.seeker;
  const recruiter = bank.company;
  const notes = company
    ? [recruiter.warm, recruiter.call, recruiter.cv, recruiter.expect, recruiter.after]
    : [seeker.thank, seeker.times, seeker.next, seeker.fit, seeker.cv];
  const text = lastText.toLowerCase();

  let chips: ReplySuggestion[];
  if (includesAny(text, ['interview', 'call', 'meet', 'schedule', 'availability', 'calendar'])) {
    chips = company
      ? [recruiter.slots, recruiter.sendLink, recruiter.expect]
      : [seeker.free, seeker.askLink, seeker.thank];
  } else if (includesAny(text, ['cv', 'resume', 'résumé', 'portfolio', 'github'])) {
    chips = company ? [recruiter.cv, recruiter.project, recruiter.warm] : [seeker.cv, seeker.shareWork, seeker.thank];
  } else if (includesAny(text, ['salary', 'compensation', 'offer', 'package'])) {
    chips = company ? [recruiter.range, recruiter.call, recruiter.expect] : [seeker.askRange, seeker.stayOpen, seeker.next];
  } else if (includesAny(text, ['thank', 'thanks', 'appreciate'])) {
    chips = company ? [recruiter.glad, recruiter.call, recruiter.expect] : [seeker.welcome, seeker.times, seeker.next];
  } else {
    chips = notes.slice(0, 3);
  }

  const seen = new Set<string>();
  return {
    chips: chips.filter((chip) => {
      if (seen.has(chip.label)) return false;
      seen.add(chip.label);
      return true;
    }),
    notes,
  };
}
