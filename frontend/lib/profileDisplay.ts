/** Minimal shape shared by full users and post/comment authors. */
type DisplayableUser = {
  username: string;
  role?: 'COMPANY' | 'JOBSEEKER';
  profile?: {
    company?: string | null;
    fullName?: string | null;
    headline?: string | null;
  } | null;
};

function trimmed(value?: string | null): string | null {
  const next = value?.trim();
  return next ? next : null;
}

/**
 * The name shown as a person's/card's main heading.
 *
 * Job seekers use their real full name; companies use their company name.
 * Older accounts stored the signup name as the headline, so that value is
 * used only when no dedicated name exists yet.
 */
export function displayNameForUser(user: DisplayableUser | null | undefined): string {
  if (!user) return '';
  if (user.role === 'COMPANY') {
    return trimmed(user.profile?.company) ?? user.username;
  }
  return trimmed(user.profile?.fullName) ?? trimmed(user.profile?.headline) ?? user.username;
}

/** The professional headline, kept on its own line below the handle. */
export function headlineForUser(user: DisplayableUser | null | undefined): string | null {
  const headline = trimmed(user?.profile?.headline);
  if (!headline) return null;
  if (headline === displayNameForUser(user)) return null;
  return headline;
}
