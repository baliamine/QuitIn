import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

interface CalendarEventInput {
  interviewId: string;
  summary: string;
  description: string;
  location?: string | null;
  meetingUrl?: string | null;
  start: Date;
  end: Date;
  timezone: string;
  attendees: string[];
  online: boolean;
  existingEventId?: string | null;
}

export interface CalendarSyncResult {
  created: boolean;
  provider: 'google' | 'ics';
  eventId?: string;
  error?: string;
}

@Injectable()
export class CalendarService {
  private readonly logger = new Logger(CalendarService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  configured() {
    return Boolean(this.clientId() && this.clientSecret());
  }

  async status(userId: string) {
    const connection = await this.prisma.calendarConnection.findUnique({
      where: { userId },
      select: { email: true, updatedAt: true },
    });
    return {
      configured: this.configured(),
      connected: Boolean(connection),
      email: connection?.email ?? null,
    };
  }

  startUrl(userId: string, nonce: string) {
    if (!this.configured()) {
      throw new BadRequestException(
        'Google Calendar is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and GOOGLE_REDIRECT_URI.',
      );
    }
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('client_id', this.clientId());
    url.searchParams.set('redirect_uri', this.redirectUri());
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('prompt', 'consent');
    url.searchParams.set(
      'scope',
      'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/userinfo.email',
    );
    url.searchParams.set('state', this.signState(userId, nonce));
    return url.toString();
  }

  async connect(state: string, code: string, nonce: string) {
    const userId = this.readState(state, nonce);
    const body = new URLSearchParams({
      code,
      client_id: this.clientId(),
      client_secret: this.clientSecret(),
      redirect_uri: this.redirectUri(),
      grant_type: 'authorization_code',
    });
    const token = await this.tokenRequest(body);
    if (!token.refresh_token) {
      throw new BadRequestException('Google did not return a refresh token. Disconnect the app in Google and try again.');
    }
    let email: string | null = null;
    if (token.access_token) {
      const profile = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${token.access_token}` },
      });
      if (profile.ok) {
        const data = (await profile.json()) as { email?: string };
        email = data.email ?? null;
      }
    }
    await this.prisma.calendarConnection.upsert({
      where: { userId },
      create: { userId, refreshToken: this.encryptToken(token.refresh_token), email },
      update: { refreshToken: this.encryptToken(token.refresh_token), email },
    });
    return userId;
  }

  /**
   * Creates or updates a Google event only after Google returns an id.
   * A failure leaves calendarEventId unset and returns the provider error.
   */
  async sync(userId: string, input: CalendarEventInput): Promise<CalendarSyncResult> {
    if (!this.configured()) {
      return {
        created: false,
        provider: 'ics',
        error: 'Google Calendar is not configured. Download the ICS invitation instead.',
      };
    }
    const connection = await this.prisma.calendarConnection.findUnique({ where: { userId } });
    if (!connection) {
      return {
        created: false,
        provider: 'ics',
        error: 'Google Calendar is not connected. Connect it in Settings, or download the ICS invitation.',
      };
    }

    try {
      const access = await this.accessToken(this.decryptToken(connection.refreshToken));
      const event = {
        summary: input.summary,
        description: [input.description, input.meetingUrl ? `Meeting link: ${input.meetingUrl}` : '']
          .filter(Boolean)
          .join('\n\n'),
        location: input.location || undefined,
        start: { dateTime: input.start.toISOString(), timeZone: input.timezone || 'UTC' },
        end: { dateTime: input.end.toISOString(), timeZone: input.timezone || 'UTC' },
        attendees: input.attendees.filter(Boolean).map((email) => ({ email })),
        ...(input.online
          ? {
              conferenceData: {
                createRequest: {
                  requestId: input.interviewId,
                  conferenceSolutionKey: { type: 'hangoutsMeet' },
                },
              },
            }
          : {}),
      };
      const query = input.online ? '?conferenceDataVersion=1' : '';
      const path = input.existingEventId
        ? `calendars/primary/events/${encodeURIComponent(input.existingEventId)}${query}`
        : `calendars/primary/events${query}`;
      const res = await fetch(`https://www.googleapis.com/calendar/v3/${path}`, {
        method: input.existingEventId ? 'PATCH' : 'POST',
        headers: {
          Authorization: `Bearer ${access}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(event),
      });
      const payload = (await res.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
      if (!res.ok || !payload.id) {
        const message = payload.error?.message || `Google Calendar returned ${res.status}`;
        this.logger.warn(`Calendar sync failed: ${message}`);
        return { created: false, provider: 'google', error: message };
      }
      return { created: true, provider: 'google', eventId: payload.id };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google Calendar request failed';
      this.logger.warn(`Calendar sync failed: ${message}`);
      return { created: false, provider: 'google', error: message };
    }
  }

  async cancel(userId: string, eventId: string | null) {
    if (!eventId || !this.configured()) return;
    const connection = await this.prisma.calendarConnection.findUnique({ where: { userId } });
    if (!connection) return;
    try {
      const access = await this.accessToken(this.decryptToken(connection.refreshToken));
      await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${access}` } },
      );
    } catch (err) {
      this.logger.warn(`Calendar cancel failed: ${(err as Error).message}`);
    }
  }

  private async accessToken(refreshToken: string) {
    const token = await this.tokenRequest(
      new URLSearchParams({
        client_id: this.clientId(),
        client_secret: this.clientSecret(),
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    );
    if (!token.access_token) throw new Error('Google did not return an access token');
    return token.access_token;
  }

  private async tokenRequest(body: URLSearchParams) {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const payload = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      error_description?: string;
      email?: string;
    };
    if (!res.ok) {
      throw new BadRequestException(payload.error_description || 'Google token exchange failed');
    }
    return payload;
  }

  private signState(userId: string, nonce: string) {
    const payload = Buffer.from(
      JSON.stringify({ userId, nonce, exp: Date.now() + 10 * 60 * 1000 }),
    ).toString('base64url');
    const sig = createHmac('sha256', this.secret()).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }

  private readState(state: string, nonce: string) {
    const [payload, sig] = state.split('.');
    if (!payload || !sig) throw new BadRequestException('Invalid calendar state');
    const expected = createHmac('sha256', this.secret()).update(payload).digest('base64url');
    const left = Buffer.from(sig);
    const right = Buffer.from(expected);
    if (left.length !== right.length || !timingSafeEqual(left, right)) {
      throw new BadRequestException('Invalid calendar state');
    }
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString()) as {
      userId?: string;
      nonce?: string;
      exp?: number;
    };
    if (!data.userId || !data.nonce || data.nonce !== nonce || !data.exp || data.exp < Date.now()) {
      throw new BadRequestException('Calendar connection expired. Start again from Settings.');
    }
    return data.userId;
  }

  private clientId() {
    return this.config.get<string>('GOOGLE_CLIENT_ID', '').trim();
  }

  private clientSecret() {
    return this.config.get<string>('GOOGLE_CLIENT_SECRET', '').trim();
  }

  private redirectUri() {
    const configured = this.config.get<string>('GOOGLE_REDIRECT_URI', '').trim();
    if (configured) return configured;
    if (this.config.get<string>('NODE_ENV') === 'production') {
      throw new BadRequestException('Set GOOGLE_REDIRECT_URI to the public calendar callback URL');
    }
    const frontend = (this.config.get<string>('FRONTEND_URL', 'http://localhost:3000').split(',')[0] || '')
      .trim()
      .replace(/\/$/, '');
    return `${frontend || 'http://localhost:3000'}/api/calendar/google/callback`;
  }

  private secret() {
    const value = this.config.get<string>('JWT_SECRET', '').trim();
    if (!value) throw new BadRequestException('JWT_SECRET is required to connect Google Calendar');
    return value;
  }

  private tokenKey() {
    return createHash('sha256').update(this.secret()).digest();
  }

  private encryptToken(plain: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.tokenKey(), iv);
    const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `enc:v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
  }

  private decryptToken(stored: string) {
    if (!stored.startsWith('enc:v1:')) return stored;
    const [, , ivPart, tagPart, dataPart] = stored.split(':');
    if (!ivPart || !tagPart || !dataPart) {
      throw new BadRequestException('Stored calendar credentials are invalid. Reconnect Google Calendar.');
    }
    const decipher = createDecipheriv('aes-256-gcm', this.tokenKey(), Buffer.from(ivPart, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(dataPart, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  }
}
