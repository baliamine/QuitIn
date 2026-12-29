import { UserRole } from '@prisma/client';

export interface CachedSession {
  id: string;
  email: string;
  username: string;
  role: UserRole;
  tokenVersion: number;
  at: number;
}

const TTL_MS = 8_000;
const cache = new Map<string, CachedSession>();

export function readSession(userId: string): CachedSession | null {
  const hit = cache.get(userId);
  if (!hit) return null;
  if (Date.now() - hit.at > TTL_MS) {
    cache.delete(userId);
    return null;
  }
  return hit;
}

export function writeSession(session: Omit<CachedSession, 'at'>) {
  cache.set(session.id, { ...session, at: Date.now() });
  if (cache.size > 500) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
}

export function forgetSession(userId: string) {
  cache.delete(userId);
}
