export const PROFILE_UPDATED_EVENT = 'quitin:profile-updated';

export interface ProfileUpdatedEvent {
  username?: string;
  avatarUrl?: string | null;
  oldAvatarUrl?: string | null;
}

export function dispatchProfileUpdated(detail: ProfileUpdatedEvent) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ProfileUpdatedEvent>(PROFILE_UPDATED_EVENT, { detail }));
}
