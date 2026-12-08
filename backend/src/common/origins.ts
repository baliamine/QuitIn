/**
 * Browser origins allowed to call the API and open a Socket.IO connection.
 * FRONTEND_URL may be one origin or a comma-separated list. The first entry
 * is the canonical app URL used in emails. Localhost is added only outside
 * production so a deployed API does not accept local origins.
 */
export function browserOrigins(): string[] {
  const raw = process.env.FRONTEND_URL?.trim() || 'http://localhost:3000';
  const configured = raw
    .split(',')
    .map((item) => item.trim().replace(/\/$/, ''))
    .filter((item) => /^https?:\/\//i.test(item));
  if (process.env.NODE_ENV === 'production') return configured;
  return Array.from(new Set([...configured, 'http://localhost:3000', 'http://127.0.0.1:3000']));
}

export function primaryFrontendUrl(): string {
  return browserOrigins()[0] || 'http://localhost:3000';
}
