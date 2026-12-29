/** Allow only same-origin relative paths after login. */
export function safeRedirectPath(value?: string | null, fallback = '/feed') {
  if (!value) return fallback;
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return fallback;
  if (value.startsWith('/login') || value.startsWith('/register')) return fallback;
  return value;
}
