/** Ids the person has passed on, kept on this device so the deck stays quiet. */
export function readMemory(key: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function writeMemory(key: string, ids: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(ids.slice(-200)));
  } catch {
    // The pass still applies for this visit when storage is blocked.
  }
}
