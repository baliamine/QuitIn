/**
 * Small fetch wrapper around the QUITIN REST API.
 * All requests are same-origin (`/api/...`) thanks to the Next.js rewrite,
 * so the HTTP-only auth cookie is sent automatically.
 */

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  isFormData?: boolean;
  cache?: RequestCache;
}

const inflightGets = new Map<string, Promise<unknown>>();

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

const AUTH_PUBLIC_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/me',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/verify-email',
  '/auth/change-email/confirm',
];

function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method ?? 'GET';
  if (method !== 'GET') return perform<T>(path, options);

  const existing = inflightGets.get(path);
  if (existing) return existing as Promise<T>;

  const pending = perform<T>(path, options).finally(() => {
    if (inflightGets.get(path) === pending) inflightGets.delete(path);
  });
  inflightGets.set(path, pending);
  return pending;
}

async function perform<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, isFormData = false, cache = 'no-store' } = options;

  const headers: Record<string, string> = {};
  let payload: BodyInit | undefined;

  if (body !== undefined) {
    if (isFormData) {
      payload = body as FormData;
    } else {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
  }

  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: payload,
    credentials: 'include',
    cache,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json().catch(() => null) : await res.text();

  if (!res.ok) {
    const message =
      (data && typeof data === 'object' && 'message' in data
        ? Array.isArray((data as any).message)
          ? (data as any).message.join(', ')
          : String((data as any).message)
        : null) || `Request failed with status ${res.status}`;
    if (res.status === 401 && unauthorizedHandler && !AUTH_PUBLIC_PATHS.includes(pathOnly(path))) {
      unauthorizedHandler();
    }
    throw new ApiError(message, res.status, data);
  }

  return data as T;
}

function pathOnly(path: string) {
  return path.split('?')[0];
}

async function streamPost(
  path: string,
  body: unknown,
  onToken: (token: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await fetch(`/api${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    credentials: 'include',
    cache: 'no-store',
    signal,
  });

  if (!res.ok) {
    const data = await res.json().catch(() => null);
    const message =
      data && typeof data === 'object' && 'message' in data
        ? Array.isArray((data as any).message)
          ? (data as any).message.join(', ')
          : String((data as any).message)
        : `Request failed with status ${res.status}`;
    throw new ApiError(message, res.status, data);
  }
  if (!res.body) {
    throw new ApiError('Streaming is not supported by this browser', res.status);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() ?? '';

      for (const block of blocks) {
        let event = 'message';
        let data = '';
        for (const line of block.split('\n')) {
          if (line.startsWith('event:')) event = line.slice(6).trim();
          if (line.startsWith('data:')) data = line.slice(5).trim();
        }
        if (!data) continue;

        if (event === 'error') {
          let message = 'The assistant could not respond.';
          try {
            const parsed = JSON.parse(data) as { message?: string };
            message = parsed.message || message;
          } catch {
            // Keep the generic message for malformed error frames.
          }
          throw new ApiError(message, 504);
        }

        try {
          const parsed = JSON.parse(data) as { token?: string; done?: boolean };
          if (parsed.token) onToken(parsed.token);
        } catch {
          // Ignore malformed/keep-alive frames.
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export const api = {
  get: <T>(path: string, cache?: RequestCache) => request<T>(path, { method: 'GET', cache }),
  streamPost,
  post: <T>(path: string, body?: unknown, isFormData = false) =>
    request<T>(path, { method: 'POST', body, isFormData }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body }),
  delete: <T>(path: string, body?: unknown) => request<T>(path, { method: 'DELETE', body }),
};
