import { join } from 'path';

/**
 * Root for uploaded files. Hosts should set DATA_DIR to a persistent disk
 * so avatars, attachments, and CVs survive redeploys. Locally this is the
 * backend working directory, which keeps the existing uploads/ and storage/ layout.
 */
export function dataRoot(): string {
  const configured = process.env.DATA_DIR?.trim();
  return configured || process.cwd();
}

export function uploadsDir(...parts: string[]): string {
  return join(dataRoot(), 'uploads', ...parts);
}

export function privateStorageDir(): string {
  return join(dataRoot(), 'storage', 'private');
}
