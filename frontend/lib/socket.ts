import { io, type Socket } from 'socket.io-client';

const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000';

let socket: Socket | null = null;

/**
 * Returns a shared Socket.IO connection.
 *
 * The session cookie lives on the frontend host. When the API is on another
 * host, that cookie is not sent with the WebSocket handshake, so each
 * connection asks the same-origin API proxy for a short-lived socket token.
 */
export function getSocket(): Socket {
  if (!socket) {
    socket = io(SOCKET_URL, {
      withCredentials: true,
      autoConnect: false,
      transports: ['websocket', 'polling'],
      auth: (cb) => {
        fetch('/api/auth/socket-token', { credentials: 'include', cache: 'no-store' })
          .then(async (res) => {
            if (!res.ok) {
              cb({ token: '' });
              return;
            }
            const data = (await res.json()) as { token?: string };
            cb({ token: data.token ?? '' });
          })
          .catch(() => cb({ token: '' }));
      },
    });
    socket.connect();
  }
  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

/**
 * Emits a Socket.IO event and waits for the server acknowledgement.
 * Rejects when the server reports an error or does not answer in time.
 */
export function emitWithAck<T>(event: string, payload: unknown, timeout = 10_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const client = getSocket();
    const timer = window.setTimeout(() => {
      reject(new Error('The server did not respond. Check your connection and try again.'));
    }, timeout);
    client.emit(event, payload, (response: T) => {
      window.clearTimeout(timer);
      resolve(response);
    });
  });
}
