import { createHash, randomBytes } from 'crypto';
import { hash, verify } from '@node-rs/bcrypt';

/** Same work factor as before. Native bcrypt keeps this cost without blocking the event loop. */
const BCRYPT_COST = 12;

export function hashPassword(password: string) {
  return hash(password, { cost: BCRYPT_COST });
}

/**
 * Accounts created through Google or Facebook never receive a usable password.
 * Storing a bcrypt hash of random bytes made that signup pay the full hashing
 * cost for a secret nobody can use.
 */
export function unusablePasswordHash() {
  return `oauth:${createHash('sha256').update(randomBytes(32)).digest('hex')}`;
}

export function isPasswordCredential(encoded: string | null | undefined) {
  return typeof encoded === 'string' && encoded.startsWith('$2');
}

export async function verifyPassword(password: string, encoded: string) {
  if (!isPasswordCredential(encoded)) return false;
  return verify(password, encoded);
}
